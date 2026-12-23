import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** Stands in for OpenAI: reads out `FakeSocket.script` once asked. */
class FakeSocket extends EventEmitter {
  static OPEN = 1;
  static script = [];
  constructor() {
    super();
    this.readyState = 0;
    queueMicrotask(() => { this.readyState = 1; this.emit("open"); });
  }
  send(raw) {
    const event = JSON.parse(raw);
    if (event.type === "session.update") queueMicrotask(() => this.event({ type: "session.updated" }));
    if (event.type === "response.create") queueMicrotask(() => FakeSocket.script.forEach((next) => this.event(next)));
  }
  event(value) { this.emit("message", Buffer.from(JSON.stringify(value))); }
  terminate() { this.readyState = 3; }
  close() { this.readyState = 3; this.emit("close"); }
}
require("ws");
require.cache[require.resolve("ws")].exports = FakeSocket;
const { openaiSpeech } = await import("../src/lib/openai-speech.ts");
const { closeNarrationSessions } = require("../src/lib/realtime-narration.cjs");
test.after(closeNarrationSessions);

/** A tenth of a second of a 440 Hz tone. */
const tone = Buffer.alloc(4800);
for (let i = 0; i < 2400; i++) tone.writeInt16LE(Math.round(8000 * Math.sin((i * 2 * Math.PI * 440) / 24000)), i * 2);
const audio = { type: "response.output_audio.delta", delta: tone.toString("base64") };
const words = (delta) => ({ type: "response.output_audio_transcript.delta", delta });
const done = { type: "response.done", response: { status: "completed" } };
const speak = (body, signal = new AbortController().signal) => openaiSpeech(body, signal, "sk-test");

test("without a format it answers with an MP3, as OpenAI's own endpoint did", async () => {
  FakeSocket.script = [audio, words("Hello there"), done];
  const response = await speak({ input: "Hello there", voice: "marin" });
  assert.equal(response.headers.get("content-type"), "audio/mpeg");
  assert.equal(response.headers.get("x-tts-model"), "openai-tts");
  const file = Buffer.from(await response.arrayBuffer());
  assert.equal(file[0], 0xff);
  assert.equal(file[1] & 0xe0, 0xe0);
});

test("wav comes back as a WAV and unknown formats are refused", async () => {
  FakeSocket.script = [audio, words("Hello wave"), done];
  const response = await speak({ input: "Hello wave", response_format: "wav" });
  assert.equal(response.headers.get("content-type"), "audio/wav");
  assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 4).toString(), "RIFF");
  assert.equal((await speak({ input: "Hello", response_format: "opus" })).status, 400);
});

test("pcm answers before the reading is complete", async () => {
  FakeSocket.script = [audio, words("Hello")];
  const response = await speak({ input: "Hello stream", response_format: "pcm" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "audio/pcm");
  const reader = response.body.getReader();
  assert.equal((await reader.read()).value.length, tone.length);
  await reader.cancel();
});

test("a failure before any audio is a readable error, not a broken stream", async () => {
  FakeSocket.script = [{ type: "error", error: { code: "invalid_api_key", message: "Incorrect API key provided: sk-secret" } }];
  const response = await speak({ input: "Hello key", response_format: "pcm" });
  assert.equal(response.status, 502);
  const { error } = await response.json();
  assert.match(error, /OPENAI_API_KEY/);
  assert.doesNotMatch(error, /sk-secret/);
});

test("a failure after audio has started breaks the stream", async () => {
  FakeSocket.script = [audio, words("Hello"), words(" and welcome to something else")];
  const response = await speak({ input: "Hello end", response_format: "pcm" });
  assert.equal(response.status, 200);
  await assert.rejects(response.arrayBuffer(), /strayed/);
});

test("an empty or oversized script never reaches OpenAI", async () => {
  FakeSocket.script = [];
  assert.equal((await speak({ input: "  " })).status, 400);
  assert.equal((await speak({ input: "a".repeat(12001) })).status, 400);
});
