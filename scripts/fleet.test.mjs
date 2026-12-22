import test from "node:test";
import assert from "node:assert/strict";
import { localRequestAllowed, validatePeer, atlasPathAllowed, peerPageError } from "../src/lib/fleet-policy.ts";

const request = (host, headers = {}, method = "GET") => new Request(`http://${host}/api/fleet`, { method, headers: { host, ...headers } });
test("fleet rejects hosted, cross-origin, rebinding and mutations without intent", () => {
  assert.equal(localRequestAllowed(request("127.0.0.1:8003"), false), true);
  assert.equal(localRequestAllowed(request("127.0.0.1:8003"), true), false);
  assert.equal(localRequestAllowed(request("evil.example:8003"), false), false);
  assert.equal(localRequestAllowed(request("127.0.0.1:8003", { origin: "https://evil.example" }), false), false);
  assert.equal(localRequestAllowed(request("127.0.0.1:8003", { "sec-fetch-site": "cross-site" }), false), false);
  assert.equal(localRequestAllowed(request("127.0.0.1:8003", { "x-forwarded-host": "public.example" }), false), false);
  assert.equal(localRequestAllowed(request("localhost:8003", {}, "POST"), false), false);
  assert.equal(localRequestAllowed(request("localhost:8003", { origin: "http://localhost:8003", "x-hangar": "1" }, "POST"), false), true);
});
test("Atlas bridge is an allowlist, not an arbitrary filesystem or URL proxy", () => {
  assert.equal(atlasPathAllowed("proxy", ["islands"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["islands"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["islands", "delete"], "POST"), false);
  assert.equal(atlasPathAllowed("view", ["vendor", "three", "build", "three.module.min.js"], "GET"), true);
  for (const path of [["..", "config.json"], ["%2e%2e", "foo.js"], ["js", "..", "atlas.json"], ["atlas.json"], ["js\\other.js"]]) assert.equal(atlasPathAllowed("view", path, "GET"), false);
  assert.equal(atlasPathAllowed("proxy", ["work"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["sessions", "library"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["sessions", "library"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["sessions", "delete"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["stepback"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["stepback", "facts"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["stepback"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["stepback", "facts"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["architecture", "view"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["architecture", "graph"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["architecture", "graph"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["architecture", "graph", "other"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["activity"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["activity"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["activity", "all"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["commit"], "GET"), true);
  assert.equal(atlasPathAllowed("proxy", ["commit"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["architecture"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["architecture", "view"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["git"], "POST"), true);
  assert.equal(atlasPathAllowed("proxy", ["delete"], "POST"), false);
  assert.equal(atlasPathAllowed("proxy", ["git", "delete"], "POST"), false);
  assert.equal(atlasPathAllowed("view", ["js", "main.js"], "POST"), false);
});
test("peer configuration only accepts a loopback port and safe SSH display alias", () => {
  assert.deepEqual(validatePeer({ id: "laptop", name: "Laptop", port: 18003, sshAlias: "my-laptop" }), { id: "laptop", name: "Laptop", port: 18003, sshAlias: "my-laptop" });
  for (const patch of [{ id: "local" }, { port: -1 }, { port: 7788 }, { port: "http://host" }, { sshAlias: "host; rm" }, { id: "../foo" }]) assert.throws(() => validatePeer({ id: "laptop", name: "Laptop", port: 18003, ...patch }));
});

test("a web page from another Hangar is reported as its error page, never parsed as data", () => {
  assert.match(peerPageError("betenshi", 500, "text/html; charset=utf-8"), /^Hangar on betenshi answered with an error page instead of data \(HTTP 500\)/);
  assert.match(peerPageError("betenshi", 200, "TEXT/HTML"), /HTTP 200/);
  for (const type of ["application/json", "application/json; charset=utf-8", "image/svg+xml", "", null]) assert.equal(peerPageError("betenshi", 500, type), null, String(type));
});
