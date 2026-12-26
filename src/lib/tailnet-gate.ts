import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";

/**
 * The gate: the one door into this Hangar from the owner's other computers.
 *
 * Hangar listens on loopback only, and that does not change. The gate is a second, small listener that Hangar binds to
 * this machine's Tailscale address. For every request it asks who is calling (Tailscale knows which device and account
 * an address belongs to), refuses anyone who is not the owner's own computer, and passes on only the few operations a
 * paired Hangar needs. It forwards none of the caller's headers, so no cookie or origin reaches Hangar through it.
 *
 * Everything it depends on is handed in, so the same code runs under test with a made-up caller.
 */
export type GateCaller = { name: string; phone?: boolean };
export type GateDeps = {
  /** Who owns this address. Null when it is not one of the owner's own computers. */
  caller(ip: string, fresh?: boolean): Promise<GateCaller | null>;
  /** Pass on, pair, or refuse (null). */
  decide(method: string, pathname: string): "forward" | "pair" | null;
  /** Another of the owner's computers asks to be added here, so both see each other. */
  pair(ip: string, body: unknown, caller: GateCaller): Promise<unknown>;
  /** This machine's own Hangar, on loopback. */
  upstream: { host: string; port: number };
  /** Connect one of the owner's computers to an app tour on this one (tour-bridge.ts). Decides which ports itself. */
  tours?(target: string, socket: Duplex, head: Buffer): Promise<void>;
};

const LIMIT = 65536;
const PASS = ["content-type", "cache-control", "content-security-policy", "x-content-type-options"];

function send(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}
const remote = (req: IncomingMessage) => (req.socket.remoteAddress || "").replace(/^::ffff:/, "");

/** The request body, or null when it is larger than anything a paired Hangar sends. */
function read(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []; let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > LIMIT) { resolve(null); req.resume(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(size > LIMIT ? null : Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export function mobilePath(method: string, path: string) {
  if (method === "POST") return path === "/api/mobile/handoff" || path === "/api/mobile/reels" || path === "/api/mobile/op";
  return method === "GET" && (["/mobile", "/mobile.webmanifest", "/api/mobile", "/api/mobile/portfolio", "/api/mobile/reels"].includes(path)
    || /^\/icons\/icon-(32|64|192|512)\.png$/.test(path)
    || /^\/_next\/static\/(chunks|css|media)\/[a-zA-Z0-9_./-]+\.(js|css|woff2)$/.test(path) && !path.includes(".."));
}

async function handle(deps: GateDeps, req: IncomingMessage, res: ServerResponse) {
  const method = req.method || "GET";
  let url: URL;
  try { url = new URL(req.url || "/", "http://gate"); } catch { return send(res, 400, { error: "Bad request" }); }
  const from = remote(req);
  const mobile = mobilePath(method, url.pathname);
  const caller = await deps.caller(from, mobile && method === "POST").catch(() => null);
  if (!caller) return send(res, 403, { error: "This Hangar answers only its owner's own computers on Tailscale." });
  if (caller.phone && !mobile) return send(res, 403, { error: "Use /mobile on this device." });
  if (mobile) {
    const host = req.socket.localAddress + ":" + req.socket.localPort;
    const origin = req.headers.origin;
    const opening = method === "GET" && url.pathname === "/mobile" && req.headers["sec-fetch-mode"] === "navigate";
    if (req.headers.host !== host || url.search || req.url !== url.pathname ||
        (origin && origin !== "http://" + host) || (!opening && req.headers["sec-fetch-site"] === "cross-site") ||
        (method === "POST" && (!origin || req.headers["x-hangar"] !== "1" ||
          req.headers["content-type"] !== "application/json"))) {
      return send(res, 403, { error: "Open the private mobile address directly." });
    }
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  }
  const verdict = mobile ? "forward" : deps.decide(method, url.pathname);
  if (!verdict) return send(res, 404, { error: "Unknown operation" });
  const body = method === "POST" ? await read(req) : Buffer.alloc(0);
  if (!body) return send(res, 413, { error: "Request is too large" });
  if (verdict === "pair") {
    let value: unknown;
    try { value = JSON.parse(body.toString("utf8") || "{}"); } catch { return send(res, 400, { error: "Send a JSON body." }); }
    try { return send(res, 200, await deps.pair(from, value, caller)); }
    catch (error) { return send(res, 400, { error: (error as Error).message }); }
  }
  await new Promise<void>((resolve, reject) => {
    const out = request({
      host: deps.upstream.host, port: deps.upstream.port, method, path: url.pathname + url.search, timeout: 185000,
      headers: { host: `${deps.upstream.host}:${deps.upstream.port}`, "content-type": "application/json", "content-length": body.length,
        "x-hangar": "1", "x-atlas": "1", "x-source": "hangar-fleet" },
    }, up => {
      const headers: Record<string, string> = {};
      for (const name of PASS) { const value = up.headers[name]; if (typeof value === "string") headers[name] = value; }
      if (mobile && !url.pathname.startsWith("/_next/static/")) headers["cache-control"] = "private, no-store";
      res.writeHead(up.statusCode || 502, headers);
      up.pipe(res);
      up.on("end", resolve);
      up.on("error", reject);
    });
    out.on("timeout", () => out.destroy(new Error("This Hangar took too long to answer.")));
    out.on("error", reject);
    out.end(body);
  });
}

export function createGate(deps: GateDeps): Server {
  const server = createServer((req, res) => {
    handle(deps, req, res).catch(() => {
      if (res.headersSent) res.destroy();
      else send(res, 502, { error: "This Hangar is not answering." });
    });
  });
  // Tours. The same question comes first: is this the owner's own computer? A phone cannot play them.
  const tours = new Set<Duplex>();
  server.on("connect", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    tours.add(socket);
    socket.on("close", () => tours.delete(socket));
    socket.on("error", () => socket.destroy());
    req.socket.setKeepAlive(true, 20000);
    deps.caller(remote(req)).catch(() => null).then(caller => {
      if (caller && !caller.phone && deps.tours) return deps.tours(req.url || "", socket, head);
      socket.end(`HTTP/1.1 ${caller ? "404 Not Found" : "403 Forbidden"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    }).catch(() => socket.destroy());
  });
  // Node hands these connections over and forgets them, so closing the gate has to end them too.
  const closeAll = server.closeAllConnections.bind(server);
  server.closeAllConnections = () => { closeAll(); for (const socket of tours) socket.destroy(); };
  return server;
}

// ── Keeping the gate open ─────────────────────────────────────────────────────────────────────────────────────────────
export type GateStatus = { on: boolean; listening: boolean; error: string };
export type KeeperDeps = {
  /** Whether the owner let their other computers in. */
  wanted(): Promise<boolean>;
  /** This machine's Tailscale address while Tailscale is connected, otherwise null. */
  address(): Promise<string | null>;
  /** A new gate, not yet listening. */
  create(): Server;
  port: number;
  /** Does something take connections on that address and port? Replaceable under test. */
  answers?(ip: string, port: number): Promise<boolean>;
};

function takesConnections(ip: string, port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect({ host: ip, port, timeout: 1500 });
    const done = (ok: boolean) => { socket.destroy(); resolve(ok); };
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/**
 * Opens the gate whenever the owner wants it and Tailscale is up, and keeps it that way for as long as Hangar runs.
 *
 * Looking once, when Hangar starts, is not enough. After a restart Hangar usually starts before Tailscale has
 * connected: there is no Tailscale address yet, the gate stays shut, and the owner's other computers see this one as
 * disconnected until someone happens to open Machines here. Tailscale also drops and comes back after sleep or a network
 * change. So `keep` checks again every few seconds. A check costs one `tailscale status` while the gate is wanted, and
 * nothing while it is not.
 */
export function createGateKeeper(deps: KeeperDeps) {
  const answers = deps.answers || takesConnections;
  // proven: the gate has answered this computer at least once. Some computers cannot reach their own Tailscale address,
  // and on those a failed check says nothing about the gate, so it is reopened only when it answered before.
  let gate: { server: Server; ip: string; proven: boolean; misses: number } | null = null;
  let checking: Promise<GateStatus> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  function close() {
    if (!gate) return;
    const { server } = gate;
    gate = null;
    server.close();
    server.closeAllConnections();
  }

  async function check(): Promise<GateStatus> {
    const on = await deps.wanted();
    if (!on) { close(); return { on, listening: false, error: "" }; }
    const ip = await deps.address();
    if (!ip) { close(); return { on, listening: false, error: "Tailscale is not connected on this computer." }; }
    if (gate && gate.ip === ip && gate.server.listening) {
      if (await answers(ip, deps.port)) { gate.proven = true; gate.misses = 0; return { on, listening: true, error: "" }; }
      // Twice in a row, so one slow moment does not drop the calls going through it.
      if (!gate.proven || ++gate.misses < 2) return { on, listening: true, error: "" };
    }
    close();
    const server = deps.create();
    try {
      await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(deps.port, ip, () => { server.off("error", reject); resolve(); }); });
    } catch (error) {
      const busy = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
      return { on, listening: false, error: busy ? `Port ${deps.port} is already in use on this computer.` : "Hangar could not start listening on the Tailscale address." };
    }
    server.on("error", () => { /* A dropped connection must not stop Hangar. */ });
    gate = { server, ip, proven: false, misses: 0 };
    return { on, listening: true, error: "" };
  }

  /** Start, keep or stop the gate so it matches what the owner chose and where Tailscale is now. */
  function ensure(): Promise<GateStatus> {
    checking ||= check().finally(() => { checking = null; });
    return checking;
  }

  return {
    ensure,
    /** Check now and then every `every` milliseconds, without keeping the process alive on its own. */
    keep(every: number) {
      if (timer) return;
      const tick = () => { ensure().catch(() => { /* Tried again on the next tick; Machines shows why. */ }); };
      timer = setInterval(tick, every);
      timer.unref?.();
      tick();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      close();
    },
  };
}
export type GateKeeper = ReturnType<typeof createGateKeeper>;
