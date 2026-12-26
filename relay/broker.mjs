import { createServer } from "node:http";
import { timingSafeEqual, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { WebSocketServer } from "ws";
import { frameOver, maxFrame, keyPattern, trustedFrame } from "./wire.mjs";

const assets = new Map([
  ["/mobile", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
  ["/app.css", ["app.css", "text/css"]],
  ["/mobile.webmanifest", ["mobile.webmanifest", "application/manifest+json"]],
  ["/licenses.txt", ["licenses.txt", "text/plain; charset=utf-8"]],
  ...[32,64,192,512].map(n => ["/icons/icon-" + n + ".png", ["icon-" + n + ".png", "image/png"]]),
]);

export function broker({ token, dir, origin, phoneOrigin = "" }) {
  const address = typeof origin === "function" ? origin : () => origin;
  if (!keyPattern.test(token || "") || !origin || (typeof origin !== "function" &&
      (new URL(origin).origin !== origin || !(origin.startsWith("https://") || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)))))
    throw Error("Invalid relay settings");
  const files = new Map([...assets].map(([url, [name, mime]]) => [url, { bytes: readFileSync(join(dir, name)), mime }]));
  const server = createServer((req, res) => {
    const origin = address();
    if (!origin) return res.writeHead(503).end();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src blob:; manifest-src 'self'; connect-src 'self' " + origin.replace(/^http/, "ws") + "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (!["HEAD","GET"].includes(req.method)) return res.writeHead(405).end();
    if (req.url === "/health") return res.writeHead(200, {"Content-Type":"text/plain"}).end("ok");
    const asset = files.get(req.url === "/" ? "/mobile" : req.url);
    if (!asset) return res.writeHead(404).end();
    res.writeHead(200, {"Content-Type":asset.mime}).end(asset.bytes);
  });
  let host = null;
  const phones = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: maxFrame, perMessageDeflate: false });
  server.on("upgrade", (req, socket, head) => {
    const origin = address();
    if (!origin) return socket.destroy();
    const isHost = req.url === "/v1/host";
    const reject = () => socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    if (isHost) {
      const actual = Buffer.from(req.headers.authorization || "");
      const expected = Buffer.from("Bearer " + token);
      if (req.headers.origin || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return reject();
    } else if (req.url !== "/v1/phone" || phones.size >= 32 ||
        (req.headers.origin !== origin && (!phoneOrigin || req.headers.origin !== phoneOrigin))) return reject();
    sockets.handleUpgrade(req, socket, head, ws => {
      ws.on("error", () => ws.terminate());
      ws.alive = true;
      ws.on("pong", () => { ws.alive = true; });
      if (isHost) {
        host?.terminate();
        host = ws;
        for (const p of phones.values()) p.close(4010);
        ws.send("ready");
        ws.on("close", () => {
          if (host !== ws) return;
          host = null;
          for (const p of phones.values()) p.close(4010);
        });
        ws.on("message", (msg, binary) => {
          if (binary || host !== ws) return ws.terminate();
          const dest = phones.get(msg.toString("utf8", 0, 36));
          // The host says this once it has opened a sealed message from a phone it knows. Everyone else stays on small frames.
          if (msg.length === 43 && msg.toString("utf8", 36) === "trusted") { if (dest) dest.trusted = true; return; }
          if (dest?.readyState === 1 && dest.bufferedAmount < maxFrame * 2) dest.send(msg.subarray(36), { binary: false });
        });
      } else {
        if (host?.readyState !== 1) return ws.close(4010);
        const id = randomUUID();
        phones.set(id, ws);
        const connected = host;
        connected.send(id + "join");
        const idle = setTimeout(() => ws.terminate(), 70000);
        idle.unref();
        ws.on("close", () => {
          clearTimeout(idle);
          phones.delete(id);
          if (connected.readyState === 1) connected.send(id + "leave");
        });
        let budget = 24, last = Date.now();
        ws.on("message", (msg, binary) => {
          const now = Date.now();
          budget = Math.min(ws.trusted ? 60 : 24, budget + (now-last) / (ws.trusted ? 100 : 500)) - 1;
          last = now;
          if (binary || frameOver(msg, ws.trusted ? trustedFrame : 8192) || budget < 0 || host !== connected ||
            connected.readyState !== 1 || connected.bufferedAmount > maxFrame || msg[0] !== 123) return ws.close(1008);
          idle.refresh();
          connected.send(id + msg.toString());
        });
      }
    });
  });
  const ping = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive = false; ws.ping(); }
    }
  }, 20000);
  ping.unref();
  server.shutdown = () => { for (const ws of sockets.clients) ws.terminate(); };
  server.on("close", () => { clearInterval(ping); sockets.close(); });
  return server;
}
