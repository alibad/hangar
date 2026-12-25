import nacl from "tweetnacl";
import WebSocket from "ws";
import { createAlerts } from "./alerts.mjs";
import { goPage, pairingUrl } from "./go.mjs";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { b64url, fromB64, randomId, seal, openBox, keyPattern, frameOver, maxFrame } from "./wire.mjs";

export function readSettings(dir) {
  try {
    const { origin, token } = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
    if (!keyPattern.test(token || "") || new URL(origin).origin !== origin ||
        !(origin.startsWith("https://") || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))) return null;
    return { origin, token, temporary: false };
  } catch { return null; }
}

export function save(dir, name, data) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = join(dir, "." + name + "." + randomId());
  writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  renameSync(temp, join(dir, name));
}

export function createHost({ dir, port, validate, settings, now = Date.now }) {
  const { origin, token, temporary } = settings;
  const storage = "phones.json";
  let saved;
  try { if (!temporary) saved = JSON.parse(readFileSync(join(dir, storage), "utf8")); }
  catch (e) { if (e.code !== "ENOENT") throw e; }
  const previous = saved?.devices || [];
  const others = previous.filter(d => d.origin !== origin);
  const devices = new Map(previous.filter(d => d.origin === origin).map(d => [d.id, d]));
  const links = new Map();
  let offer, pending, socket, timer, heartbeat, alive, ready = false, stopped = false, delay = 1000;
  const persist = next => { if (!temporary) save(dir, storage, { devices: [...others, ...next.values()] }); };
  const local = async path => {
    const response = await fetch("http://127.0.0.1:" + port + "/api/mobile" + path, {
      headers: { "X-Hangar": "1", "X-Source": "hangar-relay" }, cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(31000),
    });
    if (!response.ok) throw Error("Hangar report unavailable");
    return response.json();
  };
  const alerts = createAlerts({ dir, devices, persist, save, now, read: async () => {
    const { rows } = await local("");
    if (!Array.isArray(rows)) throw Error("Activity unavailable");
    return rows;
  }, readReels: async () => (await local("/reels")).due });
  const checkExpiry = () => { if (offer && offer.until <= now()) offer = pending = undefined; };
  function manage(action, id) {
    checkExpiry();
    if (action === "offer") {
      if (!ready || devices.size >= 8) throw Error("Relay offline or device limit reached.");
      const host = nacl.box.keyPair();
      offer = { id: randomId(), host, until: now() + 300000 };
      pending = undefined;
    } else if (action === "cancel") {
      if (!offer || id !== offer.id) throw Error("Offer changed.");
      offer = pending = undefined;
    } else if (action === "approve") {
      if (!ready || !pending || id !== pending.ref || devices.size >= 8) throw Error("Request expired.");
      const { code, key, phone } = pending;
      const next = new Map(devices).set(phone, { id: phone, key, code, origin, created: now() });
      persist(next);
      devices.set(phone, next.get(phone));
      offer = pending = undefined;
    } else if (action === "revoke") {
      if (!devices.has(id)) throw Error("Unknown device.");
      const next = new Map(devices);
      next.delete(id);
      persist(next);
      devices.delete(id);
      for (const link of links.values()) {
        if (link.phone === id) { link.send("revoked"); links.delete(link.id); }
      }
    } else if (action !== "status") throw Error("Unknown action.");
    return {
      ready, origin, temporary, phoneUrl: settings.branded ? goPage : origin + "/mobile",
      devices: [...devices.values()].map(({ id, code, created, push }) =>
        ({ id, code, created, notifications: !!push, accepted: push?.accepted, issue: !!push?.issue })),
      request: pending && { ref: pending.ref, code: pending.code },
      offer: offer && { id: offer.id, until: offer.until,
        url: pending ? undefined : pairingUrl(origin, settings.branded, offer.id, offer.host.publicKey) },
    };
  }
  async function handle(link, raw) {
    if (frameOver(raw, 8192) || link.inflight >= 4 || link.seen.size >= 4096) return link.send("retry");
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    const phone = message?.id;
    if (typeof phone !== "string" || !keyPattern.test(phone) || (link.phone && link.phone !== phone)) return;
    checkExpiry();
    const device = devices.get(phone);
    if (!device && (message.pair !== true || !offer || pending && pending.phone !== phone)) return link.send("denied");
    const key = device ? fromB64(device.key) : nacl.box.before(fromB64(phone), offer.host.secretKey);
    const req = openBox(message.data, key);
    if (req?.v !== 1 || req.dir !== "request" || req.challenge !== link.challenge || req.id !== phone ||
        typeof req.request !== "string" || !keyPattern.test(req.request) || link.seen.has(req.request) ||
        !Number.isSafeInteger(req.at) || Math.abs(now() - req.at) > 60000) return link.send("denied");
    link.phone = phone;
    link.seen.add(req.request);
    function reply(status, data) {
      if (links.get(link.id) !== link || (device && devices.get(phone) !== device)) return;
      const envelope = { v: 1, dir: "response", id: phone, request: req.request, challenge: link.challenge, status, data };
      const sealed = seal(envelope, key);
      if (frameOver(sealed, maxFrame - 36)) {
        link.send(seal({ ...envelope, status: 413, data: { error: "Mobile report too large." } }, key));
      } else link.send(sealed);
    }
    if (!device) {
      if (req.op !== "pair" || req.body?.offer !== offer.id || !/^\d{6}$/.test(req.body?.code) ||
        typeof req.body.code !== "string" || pending && pending.code !== req.body.code) return link.send("denied");
      pending ||= { ref: randomId(), phone, key: b64url(key), code: req.body.code };
      return reply(202, { waiting: true });
    }
    if (req.op === "pair" || req.op === "hello") return reply(200, { paired: true });
    if (["push-status", "push-on", "push-off", "push-test"].includes(req.op)) {
      link.inflight++;
      try {
        const [status, data] = await alerts.handle(device, req.op, req.body);
        return reply(status, data);
      } catch { return reply(503, { error: "Could not update notifications. Check Hangar on your Mac and retry." }); }
      finally { link.inflight--; }
    }
    const isPost = req.op === "handoff" || req.op === "reel";
    const input = isPost && validate(req.body, req.op);
    if (!(["activity", "portfolio", "reels"].includes(req.op) || (isPost && input))) return reply(400, { error: "Unknown mobile operation." });
    const source = input && (input.session ? "session:" + input.session : "job:" + input.job);
    if (input && input.action === "start-handoff") {
      const review = link.review;
      if (!review || review.until <= now() || review.source !== source || review.fingerprint !== input.fingerprint)
        return reply(409, { error: "Review the handoff again before continuing." });
      link.review = undefined;
    }
    const suffix = { handoff: "/handoff", reel: "/reels", reels: "/reels", portfolio: "/portfolio" }[req.op] || "";
    link.inflight++;
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/api/mobile" + suffix, {
        method: isPost ? "POST" : "GET", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Hangar": "1", "X-Source": "hangar-relay" },
        signal: AbortSignal.timeout(isPost ? 48000 : 31000), body: isPost ? JSON.stringify(input) : undefined,
      });
      const data = await response.json();
      if (req.op === "portfolio" && data.connection) data.connection = { status: "Paired with Hangar", phones: 1, url: null };
      if (input && input.action === "preview-handoff" && response.ok && data.fingerprint) {
        link.review = { source, fingerprint: data.fingerprint, until: now() + 300000 };
      }
      reply(response.status, data);
    } catch { reply(502, { error: "Check Activity on the Mac before retrying." }); }
    finally { link.inflight--; }
  }
  function connect() {
    const ws = new WebSocket((settings.local || origin).replace(/^http/, "ws") + "/v1/host", {
      headers: { Authorization: "Bearer " + token }, handshakeTimeout: 10000, maxPayload: 16384, perMessageDeflate: false,
    });
    socket = ws;
    alive = true;
    ws.on("error", () => ws.terminate());
    ws.on("pong", () => { alive = true; });
    ws.on("open", () => {
      heartbeat = setInterval(() => {
        if (!alive) return ws.terminate();
        alive = false;
        ws.ping();
      }, 20000);
      heartbeat.unref();
    });
    ws.on("close", () => {
      clearInterval(heartbeat);
      links.clear();
      ready = false;
      if (stopped) return;
      timer = setTimeout(connect, delay);
      timer.unref();
      delay = Math.min(delay * 2, 20000);
    });
    ws.on("message", raw => {
      const text = raw.toString();
      if (text === "ready") { ready = true; delay = 1000; return; }
      const id = text.slice(0,36), content = text.slice(36);
      if (!ready || !/^[0-9a-f-]{36}$/.test(id)) return;
      if (content === "join" && links.size < 32) {
        const challenge = randomId();
        const send = body => { if (ws.readyState === 1 && ws.bufferedAmount < 2 * maxFrame) ws.send(id + body); };
        links.set(id, { id, challenge, send, seen: new Set(), inflight: 0 });
        send("challenge:" + challenge);
      } else if (content === "leave") links.delete(id);
      else if (links.has(id)) handle(links.get(id), content).catch(() => links.get(id)?.send("denied"));
    });
  }
  connect();
  return { manage, stop() { stopped = true; alerts.stop(); clearTimeout(timer); clearInterval(heartbeat); socket?.terminate(); links.clear(); } };
}
