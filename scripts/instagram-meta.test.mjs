import assert from "node:assert/strict";
import test from "node:test";
import { metaFor } from "../src/lib/instagram/meta.ts";

const pageAccessToken = "synthetic-test-token";
const account = { pageAccessToken, pageId: "11", instagramId: "22" };
const handle = "trial.ig";
const env = {
  HANGAR_META_INSTAGRAM_ACCOUNTS: JSON.stringify({ [handle]: account }),
  HANGAR_META_GRAPH_VERSION: "v27.0",
};
const page = { id: "11", instagram_business_account: { id: "22", username: "Trial.IG" } };
const uploadUrl = "https://rupload.facebook.com/ig-api-upload/v27.0/33";
const created = { id: "33", uri: uploadUrl };
const published = {
  id: "44",
  username: handle,
  owner: { id: "22" },
  media_product_type: "REELS",
  permalink: "https://www.instagram.com/reel/Ab_12-3/",
};
const bytes = new Uint8Array([9, 2, 6]);

function fixture(...responses) {
  const calls = [];
  const client = metaFor(handle, async (url, options) => {
    calls.push({ url, ...options });
    const reply = responses.shift();
    if (reply instanceof Error) throw reply;
    if (reply instanceof Response) return reply;
    return Response.json(reply);
  }, env);
  return { client, calls };
}

test("missing destinations never use another account or leak configuration errors", () => {
  assert.equal(metaFor(handle, fetch, {}), undefined);
  assert.equal(metaFor("unknown", fetch, env), undefined);
  assert.equal(metaFor("constructor", fetch, env), undefined);
  assert.equal(metaFor("@trial.ig", fetch, env), undefined);
  assert.ok(metaFor("TRIAL.ig", fetch, env));
  for (const invalid of [
    "invalid " + pageAccessToken,
    "null",
    JSON.stringify({ [handle]: account, "TRIAL.IG": account }),
    JSON.stringify({ [handle]: { ...account, pageId: 11 } }),
    JSON.stringify({ [handle]: { ...account, instagramId: "../me" } }),
    JSON.stringify({ [handle]: { ...account, pageAccessToken: "token\nnext" } }),
  ]) {
    assert.throws(() => metaFor(handle, fetch, { HANGAR_META_INSTAGRAM_ACCOUNTS: invalid }), (error) => {
      assert.doesNotMatch(error.message, /synthetic-test-token/);
      return true;
    });
  }
  assert.throws(() => metaFor(handle, fetch, { ...env, HANGAR_META_GRAPH_VERSION: "../evil" }), /version/);
});

test("authorized Page creates a Reel, uploads exact bytes, reads status and verifies the published media", async () => {
  const { client, calls } = fixture(
    page, page, created, { success: true },
    { id: "33", status_code: "IN_PROGRESS" },
    { id: "33", status_code: "FINISHED" },
    page, { id: "44" }, published,
  );
  await client.verify();
  const caption = "A&B + 1?\nمثال";
  const upload = await client.create(caption);
  assert.deepEqual(upload, { id: "33", uploadUrl });
  await client.upload(upload.uploadUrl, bytes);
  assert.equal(await client.status(upload.id), "pending");
  assert.equal(await client.status(upload.id), "ready");
  const id = await client.publish(upload.id);
  assert.equal(id, "44");
  assert.equal(await client.permalink(id), published.permalink);
  assert.deepEqual(calls.map((call) => call.method + " " + new URL(call.url).pathname), [
    "GET /v27.0/me",
    "GET /v27.0/me",
    "POST /v27.0/22/media",
    "POST /ig-api-upload/v27.0/33",
    "GET /v27.0/33",
    "GET /v27.0/33",
    "GET /v27.0/me",
    "POST /v27.0/22/media_publish",
    "GET /v27.0/44",
  ]);
  for (const call of calls) {
    assert.doesNotMatch(call.url, /synthetic-test-token|access_token/);
    assert.equal(call.redirect, "error");
    assert.equal(call.cache, "no-store");
    assert.ok(call.signal instanceof AbortSignal);
    if (call.url !== uploadUrl) {
      assert.equal(new URL(call.url).origin, "https://graph.facebook.com");
      assert.equal(call.headers.Authorization, "Bearer " + pageAccessToken);
    }
  }
  assert.deepEqual(Object.fromEntries(calls[2].body), {
    media_type: "REELS", upload_type: "resumable", share_to_feed: "false", is_ai_generated: "true", caption,
  });
  assert.deepEqual(calls[3].body, bytes);
  assert.deepEqual(calls[3].headers, {
    Authorization: "OAuth " + pageAccessToken,
    "Content-Type": "application/octet-stream",
    offset: "0",
    file_size: "3",
  });
  assert.deepEqual(Object.fromEntries(calls[7].body), { creation_id: "33" });
});

test("account drift blocks creation and late changes block publishing", async () => {
  for (const wrong of [
    { ...page, id: "12" },
    { id: "11" },
    { id: "11", instagram_business_account: { id: "23", username: handle } },
    { id: "11", instagram_business_account: { id: "22", username: "different" } },
  ]) {
    const create = fixture(wrong);
    await assert.rejects(create.client.create("Hello"), /do not match/);
    assert.equal(create.calls.length, 1);
    const publish = fixture({ id: "33", status_code: "FINISHED" }, wrong);
    await publish.client.status("33");
    await assert.rejects(publish.client.publish("33"), /do not match/);
    assert.ok(publish.calls.every((call) => call.method === "GET"));
  }
});

test("tampered upload instructions and duplicate attempts cannot forward bytes", async () => {
  for (const uri of [
    null,
    uploadUrl + "?token=extra",
    uploadUrl.replace("facebook.com", "facebook.com.example.com"),
    uploadUrl.replace("https:", "http:"),
    uploadUrl.replace("v27.0", "v1.0"),
    uploadUrl.replace("/33", "/34"),
  ]) {
    const { client, calls } = fixture(page, { ...created, uri });
    await assert.rejects(client.create("Sample"), /upload destination/);
    await assert.rejects(client.upload(uploadUrl, bytes), /Unknown/);
    assert.equal(calls.length, 2);
  }
  const { client, calls } = fixture(page, created, { success: false });
  const creating = client.create("Sample");
  await assert.rejects(client.create("Sample"), /already/);
  await creating;
  await assert.rejects(client.upload(uploadUrl + "1", bytes), /Unknown/);
  await assert.rejects(client.upload(uploadUrl, bytes), /did not confirm/);
  await assert.rejects(client.upload(uploadUrl, bytes), /already/);
  assert.equal(calls.length, 3);
});

test("terminal states, unknown statuses and mismatched IDs fail closed", async () => {
  const { client, calls } = fixture(
    { id: "33", status_code: "PUBLISHED" }, { id: "33", status_code: "EXPIRED" },
    { id: "33", status_code: "ERROR" }, { id: "33", status_code: "OTHER" },
    { id: "98", status_code: "FINISHED" },
  );
  assert.equal(await client.status("33"), "published");
  assert.equal(await client.status("33"), "failed");
  assert.equal(await client.status("33"), "failed");
  await assert.rejects(client.status("33"), /Unknown/);
  await assert.rejects(client.status("33"), /different container/);
  await assert.rejects(client.status("33/anything"), /Invalid/);
  await assert.rejects(client.permalink("../me"), /Invalid/);
  assert.equal(calls.length, 5);
});

test("ambiguous writes are never retried and upstream errors are kept private", async () => {
  for (const outcome of [
    new Error(pageAccessToken),
    new Response(pageAccessToken, { status: 403 }),
    new Response(pageAccessToken),
    { error: { message: pageAccessToken } },
    { debug_info: { message: pageAccessToken } },
    {},
  ]) {
    const { client, calls } = fixture({ id: "33", status_code: "FINISHED" }, page, outcome);
    assert.equal(await client.status("33"), "ready");
    const attempt = client.publish("33");
    await assert.rejects(client.publish("33"), /already/);
    await assert.rejects(attempt, (error) => {
      assert.doesNotMatch(error.stack, /synthetic-test-token/);
      return true;
    });
    assert.equal(calls.filter((call) => call.method === "POST").length, 1);
  }
});

test("a permalink must identify this account's Reel on Instagram", async () => {
  for (const override of [
    { owner: { id: "99" } },
    { id: "45" },
    { username: "someone_else" },
    { media_product_type: "FEED" },
    { permalink: "https://instagram.com.example.org/reel/Ab_12-3/" },
    { permalink: "https://instagram.com/another/reel/Ab_12-3/" },
  ]) {
    const { client } = fixture({ ...published, ...override });
    await assert.rejects(client.permalink("44"), /Reel/);
  }
  const { client } = fixture({ ...published, permalink: "https://instagram.com/trial.ig/p/Ab_12-3/" });
  assert.equal(await client.permalink("44"), published.permalink);
});

test("publication requires a current finished result for the same container", async () => {
  const { client, calls } = fixture(
    { id: "33", status_code: "IN_PROGRESS" },
    { id: "33", status_code: "FINISHED" },
    { id: "33", status_code: "PUBLISHED" },
  );
  await assert.rejects(client.publish("33"), /ready/);
  await client.status("33");
  await assert.rejects(client.publish("33"), /ready/);
  await client.status("33");
  await assert.rejects(client.publish("99"), /ready/);
  await client.status("33");
  await assert.rejects(client.publish("33"), /ready/);
  assert.ok(calls.every((call) => call.method === "GET"));
});
