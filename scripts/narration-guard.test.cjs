const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

class FakeSocket extends EventEmitter {
  static OPEN = 1;
  static transcript = "";
  static response = null;
  constructor() {
    super(); this.readyState = 0;
    queueMicrotask(() => { this.readyState = 1; this.emit("open"); });
  }
  send(raw) {
    const event = JSON.parse(raw);
    if (event.type === "session.update") queueMicrotask(() => this.event({ type: "session.updated" }));
    if (event.type === "response.create") {
      FakeSocket.response = event.response;
      queueMicrotask(() => {
        this.event({ type: "response.output_audio.delta", delta: Buffer.alloc(480).toString("base64") });
        this.event({ type: "response.output_audio_transcript.delta", delta: FakeSocket.transcript });
        this.event({ type: "response.done", response: { status: "completed" } });
      });
    }
  }
  event(value) { this.emit("message", Buffer.from(JSON.stringify(value))); }
  terminate() { this.readyState = 3; }
  close() { this.readyState = 3; this.emit("close"); }
}

require("ws");
require.cache[require.resolve("ws")].exports = FakeSocket;
const { synthesizeNarration, closeNarrationSessions } = require("../src/lib/realtime-narration.cjs");

test("literal narration rejects a conversational reply before streaming any audio", async () => {
  FakeSocket.transcript = "Sure, please provide the text you want narrated.";
  let streamed = 0;
  await assert.rejects(synthesizeNarration({ apiKey: "test-key", text: "Streaming narration is ready.", encodeMp3: false, cache: false, onAudio: (pcm) => streamed += pcm.length }), /match the script/);
  assert.equal(streamed, 0);
  assert.ok(FakeSocket.response.instructions);
  assert.ok(FakeSocket.response.input[0].content[0].text.includes("SCRIPT START\nStreaming narration is ready.\nSCRIPT END"));
});

test("verified literal narration releases queued audio and returns WAV", async () => {
  FakeSocket.transcript = "Streaming narration is ready.";
  let streamed = 0;
  const audio = await synthesizeNarration({ apiKey: "test-key", text: FakeSocket.transcript, encodeMp3: false, cache: false, onAudio: (pcm) => streamed += pcm.length });
  assert.equal(streamed, 480);
  assert.equal(audio.wav.subarray(0, 4).toString(), "RIFF");
  assert.equal(audio.transcript, FakeSocket.transcript);
  closeNarrationSessions();
});
