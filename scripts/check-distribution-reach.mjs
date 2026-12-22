// Read-only runtime verification. No credential, draft, publishing or messaging writes.
import assert from "node:assert/strict";
const base = new URL(process.argv[2] || "http://127.0.0.1:8003");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "Use local Hangar.");
const endpoint = new URL("/api/products/reach?host=scribe-quest.com", base);
const read = await fetch(endpoint);
assert.equal(read.status, 200);
const state = await read.json();
assert.ok(state.opportunities.some(x => x.url.includes("/1vhbfj2/")));
assert.ok(!JSON.stringify(state).includes('"token"'));
for (const action of ["publish", "send", "schedule", "upload", "register"]) {
  const blocked = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "x-hangar": "1" }, body: JSON.stringify({ action, revision: state.revision }) });
  assert.equal(blocked.status, 403, `${action} must remain disabled`);
}
const after = await (await fetch(endpoint)).json();
assert.equal(after.revision, state.revision, "Verification must not change the workspace.");
console.log(`Verified ${state.opportunities.length} sourced discussions and ${state.drafts.length} saved drafts. Outbound commands rejected; credentials absent from responses.`);
