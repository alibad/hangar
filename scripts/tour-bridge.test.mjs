import test from "node:test";
import assert from "node:assert/strict";
import { createServer, get, request } from "node:http";
import { connect, createServer as createTcp } from "node:net";
import { gateAllows } from "../src/lib/fleet-policy.ts";
import { createGate } from "../src/lib/tailnet-gate.ts";
import { TOUR_PORT, TourAway, carryTours, createTourBridge, dialGate, readTourPorts } from "../src/lib/tour-bridge.ts";

const listen = (server, port = 0) => new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", () => resolve(server.address().port)); });
const freePort = async () => { const s = createTcp(); const port = await listen(s); await new Promise(r => s.close(r)); return port; };
const until = async (check, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await check()) return true; await new Promise(r => setTimeout(r, 20)); } return false; };
/** fetch() cannot set Host or read a refused connection plainly, so ask by hand. */
const ask = (port, path, { method = "GET", headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: "127.0.0.1", port, path, method, headers, agent: false }, res => {
    const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  });
  req.on("error", reject); req.end(body);
});

const MOVIE = Buffer.alloc(300000, "film");
const APP = 4123, SECRET = 5432;

/**
 * Two computers in one process. The far one has a tour library and one app. Both use the same port numbers in life, which
 * one machine cannot do, so the far computer's real ports differ and `far` maps the numbers it is asked for.
 */
async function computers(t, { caller = async () => ({ name: "Desk-PC" }), idle, own } = {}) {
  const seen = [];
  const library = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, headers: req.headers });
    if (req.url === "/ports.json") return res.end(JSON.stringify({ stack: [near.app, near.api] }));
    if (req.url === "/catalog.json") return res.end("[]");
    if (req.url.startsWith("/boot/") || req.url.startsWith("/pulse/")) return res.writeHead(204, { "Access-Control-Allow-Origin": req.headers.origin || "" }).end();
    if (req.url.startsWith("/media/")) {
      const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || "");
      if (!m) return res.writeHead(200, { "Content-Length": MOVIE.length }).end(MOVIE);
      return res.writeHead(206, { "Content-Range": `bytes ${m[1]}-${m[2]}/${MOVIE.length}` }).end(MOVIE.subarray(+m[1], +m[2] + 1));
    }
    res.writeHead(404).end();
  });
  const app = createServer((req, res) => res.end(`app ${req.headers.host} ${req.url}`));
  // Next's dev server and Firestore's emulator hold sockets open and talk both ways.
  app.on("upgrade", (req, socket) => { socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: echo\r\n\r\n"); socket.pipe(socket); });
  const far = { [TOUR_PORT]: await listen(library), [APP]: await listen(app) };
  const near = { library: await freePort(), app: await freePort(), api: await freePort() };

  const carry = carryTours(async () => ({ stack: [far[APP]] }));
  const server = createGate({ caller, decide: gateAllows, pair: async () => ({}), upstream: { host: "127.0.0.1", port: 9 },
    // The library is on 3370 there. Here it is wherever the test put it, so only that one number is swapped.
    tours: (target, socket, head) => target === `127.0.0.1:${TOUR_PORT}` ? swap(socket, head, far[TOUR_PORT]) : carry(target, socket, head) });
  const swap = (socket, head, port) => carryTours(async () => ({ library: [port] }))(`127.0.0.1:${port}`, socket, head);
  const gate = { host: "127.0.0.1", port: await listen(server) };

  let source = { id: "travel-mac", name: "Travel Mac" };
  const bridge = createTourBridge({ port: near.library, idle, own: own ? near.app : undefined, source: async () => source,
    dial: (_, port) => dialGate(gate, port === near.app ? far[APP] : port) });
  t.after(() => { bridge.stop(); server.close(); server.closeAllConnections(); for (const s of [library, app]) { s.close(); s.closeAllConnections(); } });
  return { bridge, near, far, gate, server, seen, app, forget: () => { source = null; }, host: { host: `127.0.0.1:${near.library}` } };
}

test("the port list keeps only app keys with usable ports", () => {
  assert.deepEqual(readTourPorts({ stack: [4123, 4123, 80, "4124", 70000, TOUR_PORT, 8003], "Bad Key": [4125], none: "4126" }, [8003]), { stack: [4123] });
  for (const raw of [null, "text", 5, []]) assert.deepEqual(readTourPorts(raw), {});
});

test("the gate carries tours only for the owner's own computers", async t => {
  const why = async caller => { const { gate, seen } = await computers(t, { caller }); const reason = await dialGate(gate, TOUR_PORT).then(s => { s.destroy(); return "in"; }, e => e.reason); return [reason, seen.length]; };
  assert.deepEqual(await why(async () => null), ["refused", 0]);
  assert.deepEqual(await why(async () => { throw new Error("tailscale is not answering"); }), ["refused", 0]);
  assert.deepEqual(await why(async () => ({ name: "Phone", phone: true })), ["none", 0]);
  assert.equal((await why(async () => ({ name: "Desk-PC" })))[0], "in");
});

test("the gate reaches the library and the tours' ports, and nothing else", async t => {
  const { gate, far } = await computers(t);
  const other = createServer((req, res) => res.end("secret"));
  const port = await listen(other); t.after(() => other.close());
  const to = target => new Promise(resolve => {
    const req = request({ ...gate, method: "CONNECT", path: target, agent: false });
    req.on("connect", (res, socket) => { socket.destroy(); resolve(res.statusCode); }); req.on("error", e => resolve(e.code)); req.end();
  });
  assert.equal(await to(`127.0.0.1:${far[APP]}`), 200);
  for (const target of [`127.0.0.1:${port}`, `127.0.0.1:${SECRET}`, `localhost:${far[APP]}`, `192.168.1.1:${far[APP]}`, `127.0.0.1:${far[APP]}@evil.example:80`, `evil.example:443`]) assert.equal(await to(target), 404, target);
});

test("a tour's library, narration and film play here as they do there", async t => {
  const { bridge, near, seen, host } = await computers(t);
  assert.deepEqual(await bridge.ensure(), { from: { id: "travel-mac", name: "Travel Mac" }, listening: true, error: "" });
  const list = await ask(near.library, "/catalog.json", { headers: host });
  assert.equal(list.body.toString(), "[]");
  assert.equal(decodeURIComponent(list.headers["x-tours-from"]), "Travel Mac");
  assert.deepEqual((await ask(near.library, "/media/stack/tour-0-en.mp4", { headers: host })).body, MOVIE);
  const part = await ask(near.library, "/media/stack/tour-0-en.mp4", { headers: { ...host, range: "bytes=10-19" } });
  assert.equal(part.status, 206);
  assert.equal(part.body.length, 10);
  // What the library decides by (Host, Origin, where the request came from) reaches it unchanged.
  await ask(near.library, "/boot/stack?tour=0", { method: "POST", headers: { ...host, origin: `http://${host.host}`, "sec-fetch-site": "same-origin" } });
  const boot = seen.find(r => r.url === "/boot/stack?tour=0");
  assert.equal(boot.headers.host, host.host);
  assert.equal(boot.headers.origin, `http://${host.host}`);
  assert.equal(boot.headers["sec-fetch-site"], "same-origin");
});

test("starting a tour opens its app here, live connections included", async t => {
  const { bridge, near, host } = await computers(t);
  await bridge.ensure();
  await assert.rejects(ask(near.app, "/"), "closed until a tour starts");
  assert.equal((await ask(near.library, "/boot/stack", { method: "POST", headers: host })).status, 204);
  assert.equal((await ask(near.app, "/game?x=1")).body.toString(), `app 127.0.0.1:${near.app} /game?x=1`);
  const echoed = await new Promise((resolve, reject) => {
    const req = get({ host: "127.0.0.1", port: near.app, path: "/hmr", agent: false, headers: { Connection: "Upgrade", Upgrade: "echo" } });
    req.on("upgrade", (res, socket) => { socket.once("data", d => { socket.destroy(); resolve(d.toString()); }); socket.write("still here"); }); req.on("error", reject);
  });
  assert.equal(echoed, "still here");
});

test("a port another program uses is left to it, and the page says which", async t => {
  const { bridge, near, host } = await computers(t);
  await bridge.ensure();
  const mine = createServer((req, res) => res.end("my own work"));
  await listen(mine, near.app); t.after(() => { mine.close(); mine.closeAllConnections(); });
  const boot = await ask(near.library, "/boot/stack", { method: "POST", headers: host });
  assert.equal(boot.status, 409);
  assert.match(boot.body.toString(), new RegExp(`port ${near.app}, and another program on this computer`));
  assert.equal((await ask(near.app, "/")).body.toString(), "my own work");
  // Two calls at once get the same answer, and once the port is free the same tour opens.
  assert.deepEqual((await Promise.all([1, 2].map(() => ask(near.library, "/boot/stack", { method: "POST", headers: host })))).map(r => r.status), [409, 409]);
  mine.close(); mine.closeAllConnections();
  assert.equal((await ask(near.library, "/boot/stack", { method: "POST", headers: host })).status, 204);
});

test("Hangar's own tour plays in the Hangar here, not in the far one", async t => {
  const { bridge, near, host } = await computers(t, { own: true });
  await bridge.ensure();
  const hangar = createServer((req, res) => res.end("this Hangar"));
  await listen(hangar, near.app); t.after(() => { hangar.close(); hangar.closeAllConnections(); });
  assert.equal((await ask(near.library, "/boot/stack", { method: "POST", headers: host })).status, 204);
  assert.equal((await ask(near.app, "/")).body.toString(), "this Hangar");
});

test("an app's port closes when its tour has been quiet, and a sign of life opens it again", async t => {
  const { bridge, near, host } = await computers(t, { idle: 60 });
  await bridge.ensure();
  await ask(near.library, "/boot/stack", { method: "POST", headers: host });
  assert.equal((await ask(near.app, "/")).status, 200);
  await new Promise(r => setTimeout(r, 120));
  await bridge.ensure();
  await assert.rejects(ask(near.app, "/"));
  await ask(near.library, "/pulse/stack", { headers: host });
  assert.equal((await ask(near.app, "/")).status, 200);
});

test("only this computer's own browser may ask, and phone tours stay where they are", async t => {
  const { bridge, near, seen, host } = await computers(t);
  await bridge.ensure();
  assert.equal((await ask(near.library, "/", { headers: { host: "evil.example" } })).status, 403);
  assert.equal((await ask(near.library, "/device/stack", { method: "POST", headers: host })).status, 409);
  assert.deepEqual(seen, []);
});

test("a computer that is away is explained, by name, and never as an empty page", async t => {
  const { bridge, near, server, host } = await computers(t);
  await bridge.ensure();
  server.close(); server.closeAllConnections();
  const page = await ask(near.library, "/", { headers: { ...host, accept: "text/html" } });
  assert.equal(page.status, 503);
  assert.match(page.body.toString(), /Travel Mac is not answering/);
  // A Hangar from before this hangs up on the question.
  const old = createServer(); const port = await listen(old); t.after(() => old.close());
  await assert.rejects(dialGate({ host: "127.0.0.1", port }, TOUR_PORT), e => e instanceof TourAway && e.reason === "old");
});

test("closing the gate ends the tours going through it", async t => {
  const { gate, server } = await computers(t);
  const socket = await dialGate(gate, TOUR_PORT);
  let ended = false; socket.on("close", () => { ended = true; }); socket.on("error", () => {}); socket.resume();
  server.close(); server.closeAllConnections();
  assert.equal(await until(() => ended), true);
});

test("without a computer to play from, nothing listens", async t => {
  const { bridge, near, forget, host } = await computers(t);
  await bridge.ensure();
  await ask(near.library, "/boot/stack", { method: "POST", headers: host });
  forget();
  assert.deepEqual(await bridge.ensure(), { from: null, listening: false, error: "" });
  for (const port of [near.library, near.app]) await assert.rejects(new Promise((ok, no) => connect(port, "127.0.0.1").on("connect", ok).on("error", no)));
});
