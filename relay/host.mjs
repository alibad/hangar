import nacl from "tweetnacl";
import WebSocket from "ws";
import { createAlerts } from "./alerts.mjs";
import { goPage, pairingUrl } from "./go.mjs";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { b64url, fromB64, randomId, seal, openBox, keyPattern, frameOver, linkVersion, maxFrame, trustedFrame } from "./wire.mjs";
import { ownerSettings, verifyOwner } from "./owner.mjs";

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

/** Reads a file, or its copy when the original is missing or damaged. Pairings must survive a cleaned checkout. */
function recover(dir, vault, name) {
  for (const place of [dir, vault]) {
    if (!place) continue;
    try {
      const data = JSON.parse(readFileSync(join(place, name), "utf8"));
      if (place === vault) { mkdirSync(dir, { recursive: true, mode: 0o700 }); copyFileSync(join(vault, name), join(dir, name)); }
      else if (vault && !existsSync(join(vault, name))) save(vault, name, data);
      return data;
    } catch (e) { if (e.code !== "ENOENT" && !(e instanceof SyntaxError)) throw e; }
  }
}

/** This computer's lasting key. A phone that signs in checks it is talking to this computer and no other. */
export function hostIdentity(dir, vault) {
  const saved = recover(dir, vault, "identity.json");
  if (keyPattern.test(saved?.secret || "")) return nacl.box.keyPair.fromSecretKey(fromB64(saved.secret));
  const pair = nacl.box.keyPair();
  for (const place of [dir, vault]) if (place) save(place, "identity.json", { secret: b64url(pair.secretKey) });
  return pair;
}

export function createHost({ dir, vault, port, validate, settings, now = Date.now, verify = verifyOwner }) {
  const { origin, token, temporary } = settings;
  const storage = "phones.json";
  const saved = temporary ? undefined : recover(dir, vault, storage);
  if (!temporary) recover(dir, vault, "push-keys.json");
  const previous = saved?.devices || [];
  const others = previous.filter(d => d.origin !== origin);
  const devices = new Map(previous.filter(d => d.origin === origin).map(d => [d.id, d]));
  const links = new Map();
  let offer, pending, socket, timer, heartbeat, alive, ready = false, stopped = false, delay = 1000, tries = [], owner = null, identity;
  const keep = (place, name, data) => {
    save(place, name, data);
    // Failing to write the copy must not undo a pairing, and an outdated copy must never bring back a revoked phone.
    if (vault && !temporary && place === dir) try { save(vault, name, data); } catch { try { rmSync(join(vault, name), { force: true }); } catch {} }
  };
  const persist = next => { if (!temporary) keep(dir, storage, { devices: [...others, ...next.values()] }); };
  if (!temporary) {
    owner = ownerSettings(recover(dir, vault, "owner.json"));
    if (owner) identity = hostIdentity(dir, vault);
    if (saved && vault) persist(devices);
  }
  const local = async path => {
    const response = await fetch("http://127.0.0.1:" + port + "/api/mobile" + path, {
      headers: { "X-Hangar": "1", "X-Source": "hangar-relay" }, cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(31000),
    });
    if (!response.ok) throw Error("Hangar report unavailable");
    return response.json();
  };
  const alerts = createAlerts({ dir, devices, persist, save: keep, now, read: async () => {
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
      signIn: owner && { emails: owner.emails },
      devices: [...devices.values()].map(({ id, code, name, email, created, push }) =>
        ({ id, code, name, email, created, notifications: !!push, accepted: push?.accepted, issue: !!push?.issue })),
      request: pending && { ref: pending.ref, code: pending.code },
      offer: offer && { id: offer.id, until: offer.until,
        url: pending ? undefined : pairingUrl(origin, settings.branded, offer.id, offer.host.publicKey) },
    };
  }
  /** One tap on the phone, no code: the owner's Google account vouches for a phone this computer has not met. */
  async function signIn(link, message, phone) {
    if (!owner || !identity || temporary) return link.send("denied");
    const key = nacl.box.before(fromB64(phone), identity.secretKey);
    const req = openBox(message.data, key);
    if (req?.v !== 1 || req.dir !== "request" || req.op !== "signin" || req.id !== phone || !keyPattern.test(req.request || "")) return link.send("denied");
    if (req.challenge !== link.challenge || Math.abs(now() - req.at) > 60000) return link.send("retry");
    const reply = (status, data) => link.send(seal({ v: 1, dir: "response", id: phone, request: req.request, challenge: link.challenge, status, data }, key));
    tries = tries.filter(t => now() - t < 600000);
    if (tries.length >= 12) return reply(429, { error: "Too many sign-ins. Wait ten minutes and try again." });
    tries.push(now());
    const email = await verify(req.body?.token, owner, { phone, now });
    if (!email) return reply(403, { error: "This Google account can’t open this Hangar. Use the account allowed on your Mac." });
    if (links.get(link.id) !== link) return;
    if (devices.size >= 8 && !devices.has(phone)) return reply(409, { error: "Eight devices are already linked. Remove one on your Mac first." });
    const name = typeof req.body.name === "string" && /^[\w ,.'’()-]{1,40}$/.test(req.body.name) ? req.body.name : "Phone";
    const device = { id: phone, key: b64url(key), code: "", name, email, origin, created: now() };
    persist(new Map(devices).set(phone, device));
    devices.set(phone, device);
    link.phone = phone;
    link.send("trusted");
    reply(200, { paired: true, v: linkVersion });
  }
  async function handle(link, raw) {
    if (frameOver(raw, trustedFrame) || link.inflight >= 8 || link.seen.size >= 4096) return link.send("retry");
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    const phone = message?.id;
    if (typeof phone !== "string" || !keyPattern.test(phone) || (link.phone && link.phone !== phone)) return;
    checkExpiry();
    const device = devices.get(phone);
    if (!device && message.signin === true) return signIn(link, message, phone);
    if (!device && frameOver(raw, 8192)) return link.send("denied");
    if (!device && (message.pair !== true || !offer || pending && pending.phone !== phone)) return link.send("denied");
    const key = device ? fromB64(device.key) : nacl.box.before(fromB64(phone), offer.host.secretKey);
    const req = openBox(message.data, key);
    if (req?.v !== 1 || req.dir !== "request" || req.id !== phone ||
        typeof req.request !== "string" || !keyPattern.test(req.request) ||
        !Number.isSafeInteger(req.at)) return link.send("denied");
    // A phone that slept mid-send, or whose clock drifted, is still a known phone. It reconnects; it is never told to forget this computer.
    if (req.challenge !== link.challenge || link.seen.has(req.request) || Math.abs(now() - req.at) > 60000) return link.send(device ? "retry" : "denied");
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
    if (!link.trusted) { link.trusted = true; link.send("trusted"); }
    if (["pair", "hello", "signin"].includes(req.op)) return reply(200, { paired: true, v: linkVersion });
    if (req.op === "call") {
      link.inflight++;
      const gone = new AbortController();
      link.running.add(gone);
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/api/mobile/op", {
          method: "POST", redirect: "error", cache: "no-store", body: JSON.stringify(req.body),
          headers: { "Content-Type": "application/json", "X-Hangar": "1", "X-Source": "hangar-relay" },
          signal: AbortSignal.any([gone.signal, AbortSignal.timeout(300000)]),
        });
        if (!response.headers.get("content-type")?.startsWith("application/x-ndjson")) return reply(response.status, await response.json());
        let rest = "";
        const decoder = new TextDecoder();
        for await (const chunk of response.body) {
          rest += decoder.decode(chunk, { stream: true });
          const lines = rest.split("\n");
          rest = lines.pop();
          for (const line of lines) if (line) reply(206, JSON.parse(line));
        }
        return reply(200, { done: true });
      } catch { return reply(502, { error: "The connection to your Mac was interrupted. Check Activity before trying again." }); }
      finally { link.inflight--; link.running.delete(gone); }
    }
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
      headers: { Authorization: "Bearer " + token }, handshakeTimeout: 10000, maxPayload: trustedFrame + 64, perMessageDeflate: false,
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
        links.set(id, { id, challenge, send, seen: new Set(), inflight: 0, running: new Set() });
        send("challenge:" + challenge);
      } else if (content === "leave") { links.get(id)?.running.forEach(r => r.abort()); links.delete(id); }
      else if (links.has(id)) handle(links.get(id), content).catch(() => links.get(id)?.send("denied"));
    });
  }
  connect();
  return { manage, publicKey: () => identity && b64url(identity.publicKey), stop() { stopped = true; alerts.stop(); clearTimeout(timer); clearInterval(heartbeat); socket?.terminate(); links.clear(); } };
}
