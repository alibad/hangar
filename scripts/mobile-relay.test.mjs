import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, readFileSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";
import { broker } from "../relay/broker.mjs";
import { createHost, readSettings, save } from "../relay/host.mjs";
import { funnelLink, readFunnel } from "../relay/funnel.mjs";
import { identity, pace, remember, setupPhone } from "../relay/phone.mjs";
import { goOrigin, goPage, pairingUrl } from "../relay/go.mjs";
import webpush from "web-push";
import { answer, newPhone, packet, randomId, frameOver } from "../relay/wire.mjs";
import { handoffBody } from "../src/lib/mobile.ts";
import { mobilePath } from "../src/lib/tailnet-gate.ts";

async function waitFor(check) {
  for (let attempt = 0; attempt < 160; attempt++) {
    if (check()) return;
    await sleep(20);
  }
  assert.fail("Expected state was not reached");
}

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "hangar-link-"));
  const web = join(dir,"web");
  mkdirSync(web);
  for (const f of ["app.js","sw.js","app.css","index.html","licenses.txt","mobile.webmanifest", ...[32,64,192,512].map(n => "icon-"+n+".png")])
    writeFileSync(join(web,f), "static");
  const requests = [];
  const fingerprint = "a".repeat(64);
  const upstream = createServer(async (req,res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : null;
    requests.push({ url: req.url, body });
    res.setHeader("content-type","application/json");
    res.end(JSON.stringify(body?.action === "preview-handoff" ? { fingerprint, prompt:"private test prompt" } :
      body ? {id:"job-id"} : { rows:[{title:"private project"}], connection: {url:"private address"} }));
  });
  upstream.listen(0,"127.0.0.1");
  await once(upstream,"listening");
  let origin;
  const token = randomId();
  const server = broker({token,dir:web,origin:()=>origin});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  origin = "http://127.0.0.1:" + server.address().port;
  const settings = {origin,token};
  let at = Date.now();
  const launch = () => createHost({ settings, dir, port:upstream.address().port, validate:handoffBody, now:()=>at });
  let host = launch();
  const status = () => host.manage("status");
  const ready = () => waitFor(() => status().ready);
  const connect = async () => {
    const ws = new WebSocket(origin.replace("http","ws") + "/v1/phone", {origin});
    const [hello] = await once(ws,"message");
    assert.match(String(hello),/^challenge:/);
    const challenge = String(hello).slice(10);
    const send = async frame => {
      const result = once(ws,"message");
      ws.send(frame);
      const [raw] = await result;
      assert.doesNotMatch(String(raw), /private project|private test prompt/);
      return String(raw);
    };
    return { ws, challenge, send, async call(phone,op,body) {
      const {frame,request} = packet(phone,challenge,op,body,at);
      assert.ok(!frame.includes("preview-handoff") && !frame.includes("start-handoff"));
      const result = await send(frame);
      const view = answer(phone,challenge,result);
      if (!view) return result;
      assert.equal(view.request,request);
      return view;
    }};
  };
  t.after(() => {
    host.stop();
    server.shutdown();
    server.close();
    upstream.close();
    rmSync(dir,{recursive:true,force:true});
  });
  await ready();
  return { origin, requests, connect, dir, settings, fingerprint, status,
    manage:(action,id)=>host.manage(action,id), tick:n=>{ at+=n; },
    restart:async()=>{ host.stop(); host=launch(); await ready(); },
    offer:()=>newPhone(new URL(host.manage("offer").offer.url).hash) };
}

test("Home Screen setup validates the Mac, keeps push credentials private and survives restart", async t => {
  const f = await fixture(t);
  const invite = f.manage("offer").offer.url;
  assert.throws(() => setupPhone(invite, "https://wrong.example"));
  assert.throws(() => setupPhone(invite.replace("/mobile", "/other"), f.origin));
  const phone = setupPhone(invite, f.origin);
  let socket = await f.connect();
  await socket.call(phone, "pair", { offer: phone.offer, code: phone.code });
  assert.equal(await socket.call(phone, "push-status"), "denied");
  f.manage("approve", f.status().request.ref);
  const ask = (op, body) => socket.call(phone, "push-" + op, body);
  const first = (await ask("status")).data;
  assert.equal(first.enabled, false);
  assert.equal(statSync(join(f.dir, "push-keys.json")).mode & 0o777, 0o600);
  const sub = { endpoint:"https://web.push.apple.com/simulated", keys: {
    p256dh:webpush.generateVAPIDKeys().publicKey, auth:Buffer.alloc(16).toString("base64url") } };
  assert.equal((await ask("on", { ...sub, endpoint:"https://localhost:8443/demo" })).status,400);
  assert.equal((await ask("on", sub)).data.enabled,true);
  assert.equal(f.status().devices[0].notifications, true);
  assert.doesNotMatch(JSON.stringify(f.status()), /simulated|p256dh|privateKey/);
  assert.equal((await fetch(f.origin + "/push-keys.json")).status,404);
  assert.match((await fetch(f.origin + "/sw.js")).headers.get("content-type"), /javascript/);
  await f.restart();
  socket = await f.connect();
  const restored = (await ask("status", { endpoint: sub.endpoint })).data;
  assert.equal(restored.publicKey,first.publicKey);
  assert.equal(restored.matches,true);
  assert.equal((await ask("off")).data.enabled,false);
  assert.equal(f.status().devices[0].notifications,false);
  assert.ok(!readFileSync(join(f.dir,"phones.json"),"utf8").includes("simulated"));
  await ask("on", sub);
  f.manage("revoke",phone.id);
  assert.ok(!readFileSync(join(f.dir,"phones.json"),"utf8").includes("simulated"));
});

test("relay offers are short lived and a second phone cannot reuse a scanned code", {timeout:10000}, async t => {
  const f = await fixture(t);
  const first = await f.connect();
  const stale = f.offer();
  f.tick(300001);
  assert.equal(await first.call(stale,"pair",stale),"denied");
  const invite = f.manage("offer").offer;
  const hash = new URL(invite.url).hash;
  assert.ok(!invite.url.split("#")[0].includes(invite.id));
  const phone = newPhone(hash);
  const other = newPhone(hash);
  const pair = {offer:phone.offer,code:phone.code};
  assert.equal((await first.call(phone,"pair",pair)).status,202);
  assert.equal(f.status().request.code,phone.code);
  assert.equal(f.status().offer.url,undefined);
  const second = await f.connect();
  assert.equal(await second.call(other,"pair",{offer:other.offer,code:other.code}),"denied");
  assert.equal(await first.call(phone,"activity"),"denied");
  assert.throws(()=>f.manage("approve","wrong"));
  f.manage("approve",f.status().request.ref);
  assert.equal((await first.call(phone,"pair",pair)).status,200);
  assert.equal(await second.call(other,"pair",pair),"denied");
  assert.equal(f.requests.length,0);
  assert.equal(statSync(join(f.dir,"phones.json")).mode & 0o777,0o600);
  assert.ok(!readFileSync(join(f.dir,"phones.json"),"utf8").includes(phone.offer));
  assert.ok(!JSON.stringify(f.status()).includes(phone.key));
  await f.restart();
  const reconnect = await f.connect();
  assert.equal((await reconnect.call(phone,"hello")).status,200);
  assert.equal((await reconnect.call(phone,"activity")).data.rows[0].title,"private project");
  assert.equal((await reconnect.call(phone,"portfolio")).data.connection.url,null);
  const revoked = once(reconnect.ws,"message");
  f.manage("revoke",phone.id);
  assert.equal(String((await revoked)[0]),"revoked");
  await f.restart();
  assert.equal(await (await f.connect()).call(phone,"hello"),"denied");
});

test("approval requires a fresh preview on this encrypted connection, never replayed on reconnect", {timeout:10000}, async t => {
  const f = await fixture(t);
  const link = await f.connect();
  const p = f.offer();
  await link.call(p,"pair",{offer:p.offer,code:p.code});
  f.manage("approve",f.status().request.ref);
  const preview = {action:"preview-handoff",session:"claude-demo"};
  const start = {...preview,action:"start-handoff",fingerprint:f.fingerprint};
  assert.equal((await link.call(p,"handoff",start)).status,409);
  assert.equal((await link.call(p,"handoff",{...start,command:"run"})).status,400);
  assert.equal((await link.call(p,"/api/work",start)).status,400);
  assert.equal(f.requests.length,0);
  assert.equal((await link.call(p,"handoff",preview)).data.fingerprint,f.fingerprint);
  const next = await f.connect();
  assert.equal((await next.call(p,"handoff",start)).status,409);
  const {frame}=packet(p,link.challenge,"handoff",start);
  assert.equal(answer(p,link.challenge,await link.send(frame)).data.id,"job-id");
  // A repeated message is refused, but a known phone is asked to reconnect rather than told to forget this computer.
  assert.equal(await link.send(frame),"retry");
  assert.equal(await next.send(frame),"retry");
  assert.equal((await link.call(p,"handoff",start)).status,409);
  assert.equal((await next.call(p,"handoff",preview)).status,200);
  f.tick(300001);
  assert.equal((await next.call(p,"handoff",start)).status,409);
  assert.equal(f.requests.filter(r=>r.body?.action==="start-handoff").length,1);
  assert.ok(f.requests.every(r=>r.url==="/api/mobile/handoff"));
});

test("relay publishes a fixed shell only, refuses foreign origins and requires a host credential", {timeout:10000}, async t => {
  const f = await fixture(t);
  for (const path of ["/api/mobile","/api/mobile/pair","/api/work","/.env.local","/phones.json","/v1/host","/app.js.map"]) {
    assert.equal((await fetch(f.origin + path)).status,404);
  }
  assert.equal(mobilePath("POST","/api/mobile/pair"),false);
  assert.equal((await fetch(f.origin + "/mobile")).headers.get("referrer-policy"),"no-referrer");
  for (const path of ["host","phone"]) {
    const bad = new WebSocket(f.origin.replace("http","ws") + "/v1/" + path, {origin:"https://unrelated.example"});
    const [err] = await once(bad,"error");
    assert.match(err.message,/403/);
  }
  assert.equal(f.status().ready,true);
  assert.equal(frameOver("☎".repeat(31),90),true);
  assert.equal(frameOver("☎".repeat(30),90),false);
  for (const origin of ["http://example.org","https://example.org/path","file:///tmp"]) {
    save(f.dir,"config.json",{...f.settings,origin});
    assert.equal(readSettings(f.dir),null);
  }
  save(f.dir,"config.json",f.settings);
  assert.equal(readSettings(f.dir).origin,f.origin);
});

test("a saved browser can reconnect after a day and a restart without retaining the invitation", async t => {
  const f = await fixture(t);
  const first = await f.connect();
  const phone = f.offer();
  const store = new Map();
  globalThis.location = { hash: "", hostname: "demo.trycloudflare.com" };
  const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = { setItem: (k,v) => store.set(k,v), getItem: k => store.get(k) };
  Object.defineProperty(globalThis,"localStorage",{ value:storage, configurable:true });
  t.after(() => {
    delete globalThis.location;
    if (was) Object.defineProperty(globalThis,"localStorage",was);
    else delete globalThis.localStorage;
  });
  await first.call(phone, "pair", { offer: phone.offer, code: phone.code });
  f.manage("approve", f.status().request.ref);
  assert.equal(remember(phone), true);
  assert.deepEqual(identity(), { id: phone.id, key: phone.key });
  f.tick(86400000);
  assert.equal((await first.call(identity(), "activity")).status, 200);
  await f.restart();
  const second = await f.connect();
  assert.equal((await second.call(identity(),"hello")).status, 200);
  storage.setItem = () => { throw Error("storage disabled"); };
  assert.equal(remember(phone), false);
});

// A made-up tailnet name, joined here so the public-source check does not read it as a real computer.
const funnelHost = ["mac", "example", "ts", "net"].join(".");

async function stableFixture(t, mode = "") {
  const root = mkdtempSync(join(tmpdir(), "hangar-funnel-"));
  const dir = join(root, "var", "relay");
  const web = join(root,"var","relay-dist","web");
  mkdirSync(web,{recursive:true});
  for (const f of ["app.js","sw.js","app.css","index.html","licenses.txt","mobile.webmanifest", ...[32,64,192,512].map(n => "icon-"+n+".png")])
    writeFileSync(join(web,f), "static");
  const command = join(root,"tailscale");
  const modeFile = join(root,"mode");
  writeFileSync(modeFile, mode);
  writeFileSync(command,`#!/usr/bin/env node
const mode = require("fs").readFileSync(__dirname+"/mode","utf8");
const [op, flag, target] = process.argv.slice(2);
if (op === "status") console.log(JSON.stringify({BackendState:"Running", CurrentTailnet:{MagicDNSEnabled:true},
  Self:{ID:mode==="switched"?"node-B":"node-A", DNSName:"${funnelHost}."}}));
else if (op === "serve") console.log(mode==="busy" ? '{"TCP":{"8443":{}}}' : '{}');
else if (op === "funnel" && flag === "--https=8443" && target.startsWith("http://127.0.0.1:")) {
  if (mode==="setup") console.log("https://login.tailscale.com/f/funnel-demo");
  else console.log("Available on the internet:\\nhttps://${funnelHost}:8443/\\n|-- proxy "+target);
  setInterval(()=>{},60000);
} else process.exit(1);
`, {mode:0o700});
  let link;
  function start() {
    link?.stop();
    link = funnelLink({root,dir,port:1,command,validate:handoffBody,profile:readFunnel(dir)});
    return link;
  }
  t.after(() => {
    link?.stop();
    rmSync(root, {recursive:true,force:true});
  });
  const status = () => link.manage("status");
  const ready = () => waitFor(() => status().ready);
  const connect = async (origin = status().origin) => {
    const ws = new WebSocket(link.settings.local.replace(/^http/, "ws") + "/v1/phone", {origin});
    const challenge = String((await once(ws,"message"))[0]).slice(10);
    return async (phone,op,body) => {
      const wait = once(ws,"message");
      ws.send(packet(phone,challenge,op,body).frame);
      const raw = String((await wait)[0]);
      return answer(phone,challenge,raw) || raw;
    };
  };
  return {start, ready, connect, status, dir, mode: m => writeFileSync(modeFile,m)};
}

test("the branded URL uses an invitation fragment and reconnects to only the paired relay", {timeout:15000}, async t => {
  const f = await stableFixture(t);
  mkdirSync(f.dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(f.dir,"phone-origin"),goOrigin);
  const host = f.start();
  await f.ready();
  const {url} = host.manage("offer").offer;
  assert.equal(url.split("#")[0],goPage);
  assert.equal(host.manage("status").phoneUrl,goPage);
  assert.ok(!url.includes("ts.net"));
  assert.throws(() => pairingUrl("https://wrong.com",true,randomId(),new Uint8Array(32)));
  for (const bad of [url.replace("/go","/mobile"), url.replace("/go","/go?leak=true"), url + ".empty",
    url.slice(0,url.lastIndexOf(".")+1) + Buffer.from("https://localhost:8443").toString("base64url")])
    assert.throws(() => setupPhone(bad, goOrigin));
  const phone = setupPhone(url, goOrigin);
  assert.equal(phone.relay, f.status().origin);
  await assert.rejects(f.connect(goOrigin + ".example"), /403/);
  const send = await f.connect(goOrigin);
  assert.equal((await send(phone,"pair",{offer:phone.offer,code:phone.code})).status,202);
  assert.equal((await send(phone,"activity")),"denied");
  host.manage("approve",f.status().request.ref);
  assert.equal((await send(phone,"hello")).status,200);
  let saved;
  const prior = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  globalThis.location = {origin:goOrigin,pathname:"/go",hash:new URL(url).hash,href:url};
  let cleaned;
  globalThis.history = { replaceState(_state,_unused,path) { cleaned = path; } };
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    setItem(_k,v) { saved=v; }, getItem() { return saved; },
  }});
  t.after(() => {
    delete globalThis.location; delete globalThis.history;
    if (prior) Object.defineProperty(globalThis,"localStorage",prior);
    else delete globalThis.localStorage;
  });
  assert.equal(identity().relay,phone.relay);
  assert.equal(cleaned,"/go");
  globalThis.location.hash = "";
  assert.equal(remember(phone),true);
  assert.ok(!saved.includes(phone.offer));
  assert.deepEqual(identity(),{id:phone.id,key:phone.key,relay:phone.relay});
  f.start();
  await f.ready();
  assert.equal((await (await f.connect(goOrigin))(identity(),"hello")).status,200);
  saved = JSON.stringify({ ...phone, relay:"https://invalid.example" });
  assert.equal(identity(),null);
});

test("Funnel restores the same browser on a new local broker, respects revoke and disables auto-start on stop",
  { skip:process.platform === "win32", timeout:15000 }, async t => {
  const f = await stableFixture(t);
  const original = f.start();
  await f.ready();
  const profile = readFunnel(f.dir);
  assert.deepEqual(profile,{node:"node-A",origin:`https://${funnelHost}:8443`});
  assert.equal(statSync(join(f.dir,"funnel.json")).mode & 0o777,0o600);
  const offer = original.manage("offer").offer;
  assert.equal(new URL(offer.url).origin,profile.origin);
  const phone = newPhone(new URL(offer.url).hash);
  const first = await f.connect();
  assert.equal((await first(phone,"pair",{offer:phone.offer,code:phone.code})).status,202);
  original.manage("approve", f.status().request.ref);
  assert.equal((await first(phone,"hello")).status,200);
  const after = f.start();
  await f.ready();
  assert.notEqual(original.settings.token, after.settings.token);
  assert.equal(f.status().origin,profile.origin);
  assert.equal(f.status().offer,undefined);
  assert.equal((await (await f.connect())(phone,"hello")).status,200);
  after.manage("revoke",phone.id);
  const final = f.start();
  await f.ready();
  assert.equal(await (await f.connect())(phone,"hello"),"denied");
  final.stop(true);
  assert.equal(readFunnel(f.dir),null);
});

test("Funnel never persists pending authorization, takes over an occupied port or follows a changed node",
  { skip:process.platform === "win32", timeout:15000 }, async t => {
  const f = await stableFixture(t,"setup");
  const pending = f.start();
  await waitFor(()=>f.status().auth);
  assert.equal(f.status().ready,false);
  assert.throws(()=>pending.manage("offer"));
  assert.equal(readFunnel(f.dir),null);
  f.mode("busy"); f.start();
  await waitFor(()=>f.status().issue.includes("8443"));
  assert.equal(f.status().ready,false);
  assert.equal(readFunnel(f.dir),null);
  f.mode("ok"); f.start();
  await f.ready();
  f.mode("switched"); f.start();
  await waitFor(()=>f.status().issue.includes("changed"));
  assert.equal(f.status().ready,false);
  assert.equal(readFunnel(f.dir).node,"node-A");
});

test("loading several videos in a row stays inside the relay's message budget", () => {
  let at = 0, budget = 24, last = 0;
  const rate = pace(() => at);
  for (let i = 0; i < 300; i++) {
    if (i % 4) at += rate.delay(); // Three in four are video parts. Reports are sent at once.
    at += 20;
    rate.spend();
    budget = Math.min(24, budget + (at - last) / 500) - 1;
    last = at;
    assert.ok(budget >= 0, "message " + i);
  }
});
