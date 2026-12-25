import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import webpush from "web-push";
import { createAlerts, reelDay, events, changes, subscription, messages } from "../relay/alerts.mjs";
import { save } from "../relay/host.mjs";

const sub = { endpoint: "https://web.push.apple.com/fixture", keys: {
  auth: Buffer.alloc(16).toString("base64url"), p256dh: webpush.generateVAPIDKeys().publicKey,
} };
const job = { id:"job:private", source:"Hangar job", agent:"codex", state:"completed", title:"private task", summary:"sensitive", at:new Date().toISOString() };
const limited = { ...job, agent:"claude", state:"limit", origin:"private", transfer:{ session:"private" } };

test("push only accepts secure browser subscriptions and serializes canonical endpoints", () => {
  assert.deepEqual(subscription(sub),sub);
  for (const endpoint of ["http://web.push.apple.com/test", "https://example.com", "https://127.0.0.1/a",
    "https://fcm.googleapis.com:1234/a","https://web.push.apple.com@localhost/test","https://web.push.apple.com.fake.com/a",
    "https://attacker.example@web.push.apple.com/a","file:///test"])
    assert.equal(subscription({ ...sub, endpoint }), null);
  assert.equal(subscription({ ...sub, keys: { ...sub.keys, auth:"fake" } }), null);
});

test("one limit and approval share an alert until a blocked handoff becomes actionable", () => {
  const collect = (rows, old = []) => changes(events(rows),events(old).map(e => e.key),0).map(e => e.kind);
  const blocked = { ...limited, blocked:true };
  assert.deepEqual(collect([limited]),["both"]);
  assert.deepEqual(collect([blocked]),["limit"]);
  assert.deepEqual(collect([limited],[blocked]),["approval"]);
  assert.deepEqual(collect([limited],[limited]),[]);
  assert.deepEqual(collect([{ ...limited, state:"needs folder", transfer:null }]), ["folder"]);
  assert.deepEqual(collect([{ ...job, source:"Indexed session" }, { ...job, state:"stopped" }]), []);
  assert.deepEqual(collect([{ ...job, source:"Antigravity summary", state:"needs input" }]),["input"]);
});

test("a subscribed phone gets new events with encrypted requests, deduplication, retry, and expiry", async t => {
  const dir = mkdtempSync(join(tmpdir(),"hangar-alerts-"));
  let now = Date.now() - 10000, status = 201, rows = [job];
  const d = {id:"first"}, other = { id:"second" };
  const devices = new Map([[d.id,d],[other.id,other]]);
  const sent = [];
  const service = createAlerts({ dir, devices, persist:() => {}, save, read: async () => rows, now:()=>now,
    send: async (dest, payload, options) => {
      if (status !== 201) throw {statusCode:status};
      const wire = webpush.generateRequestDetails(dest,payload,options);
      sent.push({ wire, payload, message:JSON.parse(payload) });
    },
  });
  t.after(() => { service.stop(); rmSync(dir,{recursive:true,force:true}); });
  assert.equal((await service.handle(d,"push-on",sub))[0],200);
  assert.equal((await service.handle(other,"push-on",sub))[0],409);
  await service.poll();
  assert.equal(sent.length,0);
  rows = [limited, { ...job, id:"b", state:"needs input" }, { ...job, id:"c" }, { ...job, id:"d", state:"failed" }];
  await service.poll();
  await service.poll();
  assert.deepEqual(sent.map(s=>s.message.body), [messages.both,messages.input,messages.completed,messages.failed]);
  for (const {wire,payload} of sent) {
    assert.equal(wire.headers["Content-Encoding"], "aes128gcm");
    assert.equal(wire.body.includes(payload),false);
    assert.doesNotMatch(payload,/sensitive|private|job:/);
  }
  assert.equal((await service.handle(d,"push-test",{kind:"limit"}))[0],200);
  assert.equal(sent.at(-1).message.title,"Hangar · Test");
  assert.equal((await service.handle(d,"push-test"))[0],429);
  rows.push({...job,id:"e"});
  status = 503;
  await service.poll();
  assert.equal(d.push.issue,true);
  status = 201;
  await service.poll();
  assert.equal(sent.length,5);
  now += 61000;
  await service.poll();
  assert.equal(sent.length,6);
  rows.push({...job,id:"f"});
  status = 410;
  await service.poll();
  assert.equal(d.push,undefined);
  assert.equal((await service.handle(d,"push-test"))[0],400);
});

test("worker shows a visible alert, opens only Activity and never approves anything", async () => {
  let visible, opened, message, clients = [], closed = 0;
  const handlers = {};
  const self = {
    addEventListener: (event, fn) => { handlers[event] = fn; },
    registration:{ showNotification:(title, opts) => {visible = [title,opts.body];} },
    clients:{ matchAll:()=>clients, openWindow:url=>{opened=url;} },
  };
  runInNewContext(readFileSync("relay/sw.js","utf8"),{self, URL});
  const fire = (type,extra) => {
    let waiting;
    handlers[type]({waitUntil(p) { waiting=p; },...extra});
    return waiting;
  };
  await fire("push",{data:{json:()=>({title:"Hangar",body:messages.failed,url:"https://foreign.example"})}});
  assert.deepEqual(visible,["Hangar",messages.failed]);
  const notification = { close:()=>closed++ };
  await fire("notificationclick",{notification});
  assert.equal(opened,"/mobile");
  clients=[{url:"https://example.com/mobile#detail", focus:async()=>{}, postMessage:data=>{message=data;}}];
  await fire("notificationclick",{notification});
  assert.equal(message,"hangar-activity");
  assert.equal(closed,2);
  self.registration.scope = "https://hangar.humanquest.net/go";
  clients = [{url:"https://hangar.humanquest.net/guide"}];
  await fire("notificationclick",{notification});
  assert.equal(opened,"/go");
  message = null;
  clients.push({url:"https://hangar.humanquest.net/go", focus:async()=>{}, postMessage:data=>{message=data;}});
  await fire("notificationclick",{notification});
  assert.equal(message,"hangar-activity");
});

test("Reels remind once a day per device, only when an account is due, and open the Reels page", async t => {
  const dir = mkdtempSync(join(tmpdir(),"hangar-reels-"));
  let now = Date.parse("2026-12-25T04:00:00Z"), due = 2, asked = 0;
  const d = { id:"first" }, devices = new Map([[d.id,d]]), sent = [];
  const service = createAlerts({ dir, devices, persist:() => {}, save, read: async () => [], now:() => now,
    readReels: async () => { asked++; return due; }, send: async (_dest, payload) => { sent.push(JSON.parse(payload)); } });
  t.after(() => { service.stop(); rmSync(dir,{recursive:true,force:true}); });
  await service.handle(d,"push-on",sub);
  await service.poll();
  assert.equal(asked,0, "quiet before 9:00 in Dubai");
  now = Date.parse("2026-12-25T05:01:00Z"); due = 0;
  await service.poll(); await service.poll();
  assert.equal(asked,1, "asks at most every 15 minutes");
  now += 900001; due = 2;
  await service.poll(); now += 900001; await service.poll();
  assert.equal(sent.length,1);
  assert.equal(sent[0].body,messages.reels);
  assert.equal(sent[0].page,"reels");
  now += 86400000;
  await service.poll();
  assert.equal(sent.length,2);
  assert.equal(reelDay(Date.parse("2026-12-25T18:00:00Z")),null);
});
