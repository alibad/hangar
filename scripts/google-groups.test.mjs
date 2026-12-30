import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const source = stripTypeScriptTypes(await readFile(new URL("../src/lib/google-groups.ts", import.meta.url), "utf8"));
const { groupAddress, groupPage, normalizeGroups, setGroup } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

test("a group can be pasted as its name, its address or its page", () => {
  for (const text of ["my-app", " My-App@googlegroups.com ", "https://groups.google.com/g/my-app", "https://groups.google.com/u/1/g/my-app/c/x"]) assert.equal(groupAddress(text), "my-app@googlegroups.com");
  assert.equal(groupAddress("  "), "");
  assert.equal(groupPage("my-app@googlegroups.com"), "https://groups.google.com/g/my-app");
});

test("anything else is refused", () => {
  for (const text of ["me@example.com", "two words", "a@googlegroups.com, b@googlegroups.com", "<b>", null]) assert.throws(() => groupAddress(text));
  assert.throws(() => setGroup({}, { product: "../x", group: "my-app" }));
});

test("setting, clearing and reading back", () => {
  const set = setGroup({}, { product: "notes", group: "my-app" });
  assert.deepEqual({ ...set }, { notes: "my-app@googlegroups.com" });
  assert.deepEqual({ ...setGroup(set, { product: "notes", group: "" }) }, {});
  assert.deepEqual({ ...normalizeGroups({ notes: "my-app@googlegroups.com", bad: "me@example.com", "../x": "my-app" }) }, { notes: "my-app@googlegroups.com" });
});
