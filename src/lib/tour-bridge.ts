import { createServer as createHttp, request, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { connect, createServer as createTcp, type Server as TcpServer, type Socket } from "node:net";
import type { Duplex } from "node:stream";

/**
 * App tours, played from the owner's other computer.
 *
 * Tours run inside local builds of the apps, and those live on one computer. Every address in them is a loopback
 * address: the tour library is 127.0.0.1:3370, and each app has a port of its own. So a computer without tours opens the
 * same loopback addresses and carries what arrives there, unchanged, to the computer that has them. The library, the
 * player and the apps cannot tell the difference, and nothing listens beyond loopback on either side.
 *
 * In between is the gate (tailnet-gate.ts), which lets in only the owner's own computers. `carryTours` is its side: it
 * connects a caller to the library and to the ports the library names, and to no other port.
 *
 * Everything is handed in, so the same code runs under test with made-up computers.
 */

/** The tour library's port, on every computer. The player inside each app has it written in. */
export const TOUR_PORT = 3370;

/** Which local ports each app's tour uses: its own first, then any the page itself calls. */
export type TourPorts = Record<string, number[]>;

/** What the library's /ports.json says, without anything that is not an app key with usable ports. */
export function readTourPorts(raw: unknown, never: number[] = []): TourPorts {
  const ports: TourPorts = {};
  for (const [id, list] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    if (!/^[a-z0-9-]{1,40}$/.test(id) || !Array.isArray(list)) continue;
    ports[id] = [...new Set(list.filter(p => Number.isInteger(p) && p >= 1024 && p <= 65535 && p !== TOUR_PORT && !never.includes(p)))];
  }
  return ports;
}

/** Carry bytes both ways. A side that ends is ended on the other after its last byte; a side that breaks breaks both. */
function join(a: Duplex, b: Duplex) {
  for (const [from, to] of [[a, b], [b, a]]) {
    from.pipe(to);
    from.on("error", () => to.destroy());
    from.on("close", () => { if (!from.readableEnded) to.destroy(); });
  }
}

/**
 * Listen on a loopback port, and only if nothing answers there yet. Asking first matters on Windows: it lets a program
 * take 127.0.0.1 on a port that another one holds on all addresses, and that program's own callers would then reach the
 * tour instead. Fails with EADDRINUSE either way.
 */
async function listenLocally(server: TcpServer, port: number): Promise<void> {
  const taken = await new Promise<boolean>(resolve => {
    const socket = connect({ host: "127.0.0.1", port, timeout: 1500 });
    const done = (answer: boolean) => { socket.destroy(); resolve(answer); };
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
  if (taken) throw Object.assign(new Error("Something already answers on this port."), { code: "EADDRINUSE" });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", () => { server.off("error", reject); resolve(); }); });
}

// ── On the computer that has the tours ────────────────────────────────────────────────────────────────────────────────

/** Answer a CONNECT the gate has already checked the caller of: 127.0.0.1 and a tour's port, or nothing. */
export function carryTours(ports: () => Promise<TourPorts>) {
  return async (target: string, socket: Duplex, head: Buffer) => {
    const refuse = (status: string) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    const port = Number(/^127\.0\.0\.1:(\d{4,5})$/.exec(target)?.[1]);
    const known = port ? await ports().catch(() => null) : null;
    if (!known || (port !== TOUR_PORT && !Object.values(known).some(list => list.includes(port)))) return refuse("404 Not Found");
    const app = connect({ host: "127.0.0.1", port });
    const failed = () => refuse("502 Bad Gateway");
    app.once("error", failed);
    app.once("connect", () => {
      app.off("error", failed);
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) app.write(head);
      join(socket, app);
    });
    socket.once("close", () => { if (app.connecting) app.destroy(); });
  };
}

// ── On the computer that plays them ───────────────────────────────────────────────────────────────────────────────────

/** Why the other computer could not be reached, as something the owner can act on. */
export type AwayReason = "asleep" | "old" | "refused" | "none" | "closed";
export class TourAway extends Error {
  readonly reason: AwayReason;
  constructor(reason: AwayReason) { super(reason); this.reason = reason; }
}

/** A connection to a loopback port of the computer behind that gate. */
export function dialGate(gate: { host: string; port: number }, port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const ask = request({ host: gate.host, port: gate.port, method: "CONNECT", path: `127.0.0.1:${port}`, agent: false, timeout: 8000 });
    ask.on("timeout", () => ask.destroy(new TourAway("asleep")));
    ask.on("error", (error: NodeJS.ErrnoException) => reject(error instanceof TourAway ? error
      // A Hangar from before tours were carried hangs up on CONNECT without a word.
      : new TourAway(error.code === "ECONNRESET" ? "old" : "asleep")));
    ask.on("connect", (answer, socket, head) => {
      socket.setTimeout(0);
      // A computer that falls asleep says nothing: notice, so the page fails instead of waiting for ever.
      socket.setKeepAlive(true, 20000);
      if (answer.statusCode !== 200) {
        socket.destroy();
        reject(new TourAway(answer.statusCode === 403 ? "refused" : answer.statusCode === 404 ? "none" : "closed"));
        return;
      }
      if (head.length) socket.unshift(head);
      resolve(socket);
    });
    ask.end();
  });
}

export type TourSource = { id: string; name: string };
export type BridgeStatus = { from: TourSource | null; listening: boolean; error: string };
export type BridgeDeps = {
  /** The paired computer that has tours, or null when there is none or this computer has its own. */
  source(): Promise<TourSource | null>;
  /** A connection to a loopback port on that computer. Fails with TourAway. */
  dial(source: TourSource, port: number): Promise<Socket>;
  /** Close an app's port after this long without a connection or a sign of life from its tour. */
  idle?: number;
  /** Hangar's own port. The tour of Hangar itself plays in the Hangar on this computer, which has it built in. */
  own?: number;
  /** The library's port here. Replaceable under test. */
  port?: number;
};

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function explain(reason: AwayReason, name: string): string {
  switch (reason) {
    case "old": return `Hangar on ${name} is too old to share its tours. Update and restart it there.`;
    case "refused": return `${name} does not let this computer in. Open Machines there and turn on “Let my other computers see this one”.`;
    case "none": return `The tour library is not running on ${name}. Restart Hangar there.`;
    case "closed": return `The app is not running on ${name}. Reload to try again.`;
    default: return `${name} is not answering. Wake it, check that Tailscale is connected on both computers, then reload.`;
  }
}

export function createTourBridge(deps: BridgeDeps) {
  const idle = deps.idle ?? 30 * 60 * 1000;
  const port = deps.port ?? TOUR_PORT;
  let library: Server | null = null;
  let from: TourSource | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let checking: Promise<BridgeStatus> | null = null;
  const apps = new Map<number, { server: TcpServer; clients: Set<Socket>; used: number; ready: Promise<string> }>();
  let known: { at: number; ports: TourPorts } | null = null;

  /** Read a small file of the library, as this computer. */
  async function read(source: TourSource, path: string): Promise<unknown> {
    const socket = await deps.dial(source, TOUR_PORT);
    return new Promise((resolve, reject) => {
      const ask = request({ createConnection: () => socket, path, headers: { host: `127.0.0.1:${TOUR_PORT}`, connection: "close" }, timeout: 8000 }, answer => {
        let text = "";
        answer.setEncoding("utf8");
        answer.on("data", chunk => { text += chunk; });
        answer.on("error", reject);
        answer.on("end", () => {
          if (answer.statusCode !== 200) { reject(new TourAway("old")); return; }
          try { resolve(JSON.parse(text)); } catch (error) { reject(error); }
        });
      });
      ask.on("timeout", () => ask.destroy(new TourAway("asleep")));
      ask.on("error", reject);
      ask.end();
    });
  }

  function closeApp(appPort: number) {
    const app = apps.get(appPort);
    if (!app) return;
    apps.delete(appPort);
    app.server.close();
    for (const client of app.clients) client.destroy();
  }

  /** Listen on one app's port here. Never takes a port another program holds: says so instead. */
  function openApp(source: TourSource, appPort: number): Promise<string> {
    const open = apps.get(appPort);
    if (open) { open.used = Date.now(); return open.ready; }
    const clients = new Set<Socket>();
    const server = createTcp(client => {
      clients.add(client);
      client.on("error", () => client.destroy());
      client.on("close", () => { clients.delete(client); const app = apps.get(appPort); if (app) app.used = Date.now(); });
      deps.dial(source, appPort).then(app => { if (client.destroyed) app.destroy(); else join(client, app); }, () => client.destroy());
    });
    const ready = listenLocally(server, appPort).then(() => {
      server.on("error", () => { /* A dropped connection must not stop Hangar. */ });
      if (apps.get(appPort)?.server !== server) server.close(); // The tours went away meanwhile.
      return "";
    }, (error: NodeJS.ErrnoException) => {
      if (apps.get(appPort)?.server === server) apps.delete(appPort);
      return error.code === "EADDRINUSE"
        ? `This tour needs port ${appPort}, and another program on this computer is using it. Close that program, then reload.`
        : `This computer does not allow port ${appPort}, which this tour needs.`;
    });
    apps.set(appPort, { server, clients, used: Date.now(), ready });
    return ready;
  }

  /** Open every port that app's tour uses. Returns why not, or "". */
  async function openTour(source: TourSource, id: string): Promise<string> {
    if (!known?.ports[id] || Date.now() - known.at > 60000) known = { at: Date.now(), ports: readTourPorts(await read(source, "/ports.json")) };
    for (const appPort of known.ports[id] || []) {
      if (appPort === deps.own) continue;
      const problem = await openApp(source, appPort);
      if (problem) return problem;
    }
    return "";
  }

  function away(req: IncomingMessage, res: ServerResponse, status: number, text: string) {
    res.setHeader("Cache-Control", "no-store");
    if (req.headers["sec-fetch-dest"] !== "document" && !/text\/html/.test(req.headers.accept || "")) {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }).end(text);
      return;
    }
    res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY" }).end(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tours · Hangar</title><style>body{background:#0f1117;color:#f2f4fa;font:16px/1.5 system-ui;display:grid;min-height:94dvh;place-items:center}main{width:min(460px,85vw)}h1{letter-spacing:-1px}p{color:#c1c6d1}small,a{color:#a9f1d2}</style><main><small>HANGAR &nbsp; / &nbsp; TOURS</small><h1>Tours are not available</h1><p>${escape(text)}</p><a href="">Reload</a></main></html>`);
  }

  async function serve(req: IncomingMessage, res: ServerResponse) {
    // The library checks this too, and also who may start what. This only keeps strangers from causing traffic.
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host || "")) { res.writeHead(403).end(); return; }
    const source = from;
    if (!source) { away(req, res, 503, "No paired computer has tours."); return; }
    const path = new URL(req.url || "/", "http://tours").pathname;
    const [, mode, id = ""] = path.split("/");
    if (mode === "device") { away(req, res, 409, `Phone tours play on ${source.name}.`); return; }
    let socket: Socket;
    try { socket = await deps.dial(source, TOUR_PORT); }
    catch (error) { away(req, res, 503, explain(error instanceof TourAway ? error.reason : "asleep", source.name)); return; }
    const up = request({ createConnection: () => socket, method: req.method, path: req.url, headers: { ...req.headers, connection: "close" } }, async answer => {
      try {
        if (answer.statusCode === 204 && (mode === "boot" || mode === "pulse")) {
          const problem = await openTour(source, id);
          if (problem && mode === "boot") { answer.resume(); away(req, res, 409, problem); return; }
        }
      } catch (error) {
        if (mode === "boot") { answer.resume(); away(req, res, 503, explain(error instanceof TourAway ? error.reason : "asleep", source.name)); return; }
      }
      const headers = { ...answer.headers };
      delete headers.connection;
      delete headers["keep-alive"];
      // The library page says where it plays from, and leaves out what only works in front of that computer.
      if (path === "/catalog.json") headers["x-tours-from"] = encodeURIComponent(source.name);
      res.writeHead(answer.statusCode || 502, headers);
      answer.on("error", () => res.destroy());
      answer.pipe(res);
    });
    up.on("error", () => { if (res.headersSent) res.destroy(); else away(req, res, 503, explain("asleep", source.name)); });
    res.on("close", () => up.destroy());
    req.pipe(up);
  }

  function close() {
    library?.close();
    library?.closeAllConnections();
    library = null;
    known = null;
    for (const appPort of [...apps.keys()]) closeApp(appPort);
  }

  async function check(): Promise<BridgeStatus> {
    const source = await deps.source();
    if (source?.id !== from?.id) close();
    from = source;
    if (!source) return { from, listening: false, error: "" };
    const now = Date.now();
    for (const [appPort, app] of apps) if (!app.clients.size && now - app.used > idle) closeApp(appPort);
    if (library?.listening) return { from, listening: true, error: "" };
    const server = createHttp((req, res) => { serve(req, res).catch(() => { if (res.headersSent) res.destroy(); else res.writeHead(502).end(); }); });
    try {
      await listenLocally(server, port);
    } catch (error) {
      return { from, listening: false, error: (error as NodeJS.ErrnoException).code === "EADDRINUSE"
        ? `Port ${port} is already in use on this computer.` : `This computer does not allow port ${port}.` };
    }
    server.on("error", () => { /* A dropped connection must not stop Hangar. */ });
    library = server;
    return { from, listening: true, error: "" };
  }

  /** Start, keep or stop the bridge so it matches which computer has tours now. */
  function ensure(): Promise<BridgeStatus> {
    checking ||= check().finally(() => { checking = null; });
    return checking;
  }

  return {
    ensure,
    /** Check now and then every `every` milliseconds, without keeping the process alive on its own. */
    keep(every: number) {
      if (timer) return;
      const tick = () => { ensure().catch(() => { /* Tried again on the next tick. */ }); };
      timer = setInterval(tick, every);
      timer.unref?.();
      tick();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      close();
      from = null;
    },
  };
}
export type TourBridge = ReturnType<typeof createTourBridge>;
