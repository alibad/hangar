const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

/** Stands in for OpenAI: answers a session update, then plays back `script`. */
class FakeSocket extends EventEmitter {
  static OPEN = 1;
  static opened = 0;
  static updates = [];
  static response = null;
  static script = [];
  static handshakeError = null;
  constructor() {
    super();
    FakeSocket.opened++;
    this.readyState = 0;
    queueMicrotask(() => {
      if (FakeSocket.handshakeError) return this.emit("error", new Error(FakeSocket.handshakeError));
      this.readyState = 1;
      this.emit("open");
    });
  }
  send(raw) {
    const event = JSON.parse(raw);
    if (event.type === "session.update") {
      FakeSocket.updates.push(event.session);
      queueMicrotask(() => this.event({ type: "session.updated" }));
    }
    if (event.type === "response.create") {
      FakeSocket.response = event.response;
      queueMicrotask(() => FakeSocket.script.forEach((next) => this.event(next)));
    }
  }
  event(value) { this.emit("message", Buffer.from(JSON.stringify(value))); }
  terminate() { this.readyState = 3; }
  close() { this.readyState = 3; this.emit("close"); }
}

require("ws");
require.cache[require.resolve("ws")].exports = FakeSocket;
const { synthesizeNarration, closeNarrationSessions, matchesScript, startsScript, pcmToWav } = require("../src/lib/realtime-narration.cjs");

const audio = (bytes = 480) => ({ type: "response.output_audio.delta", delta: Buffer.alloc(bytes).toString("base64") });
const words = (delta) => ({ type: "response.output_audio_transcript.delta", delta });
const done = { type: "response.done", response: { status: "completed" } };

function read(text, options = {}) {
  return synthesizeNarration({ apiKey: "test-key", text, cache: false, ...options });
}

test.beforeEach(() => {
  closeNarrationSessions();
  Object.assign(FakeSocket, { opened: 0, updates: [], response: null, script: [], handshakeError: null });
});
test.after(closeNarrationSessions);

test("a conversational reply is stopped before any of it is heard", async () => {
  FakeSocket.script = [audio(), words("Sure, please provide the text you want narrated."), done];
  let streamed = 0;
  await assert.rejects(read("Streaming narration is ready.", { onAudio: (pcm) => { streamed += pcm.length; } }), /strayed from the script/);
  assert.equal(streamed, 0);
  assert.ok(FakeSocket.response.instructions);
  assert.ok(FakeSocket.response.input[0].content[0].text.includes("SCRIPT START\nStreaming narration is ready.\nSCRIPT END"));
});

test("audio is handed over as soon as its words match, before the reading ends", async () => {
  FakeSocket.script = [audio(), words("Streaming narration"), audio(960)];
  const heard = [];
  const abort = new AbortController();
  const reading = read("Streaming narration is ready.", { signal: abort.signal, onAudio: (pcm) => heard.push(pcm.length) });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(heard, [480, 960]);
  abort.abort();
  await assert.rejects(reading, { name: "AbortError" });
});

test("a reading that ends early or adds words is refused", async () => {
  FakeSocket.script = [audio(), words("Streaming narration"), done];
  await assert.rejects(read("Streaming narration is ready."), /strayed/);
  FakeSocket.script = [audio(), words("Streaming narration is ready. Anything else?"), done];
  await assert.rejects(read("Streaming narration is ready."), /strayed/);
});

test("a checked reading comes back whole, and becomes a WAV", async () => {
  FakeSocket.script = [audio(), words("Streaming narration is ready."), audio(20), done];
  const reading = await read("Streaming narration is ready.");
  assert.equal(reading.pcm.length, 500);
  assert.equal(reading.transcript, "Streaming narration is ready.");
  const wav = pcmToWav(reading.pcm);
  assert.equal(wav.subarray(0, 4).toString(), "RIFF");
  assert.equal(wav.readUInt32LE(40), 500);
});

test("the next script reuses the connection without setting its voice again", async () => {
  FakeSocket.script = [audio(), words("One"), done];
  await read("One", { voice: "cedar" });
  FakeSocket.script = [audio(), words("Two"), done];
  await read("Two", { voice: "cedar" });
  assert.equal(FakeSocket.opened, 1);
  assert.equal(FakeSocket.updates[0].audio.output.voice, "cedar");
  assert.equal("voice" in FakeSocket.updates[1].audio.output, false);
  FakeSocket.script = [audio(), words("Three"), done];
  await read("Three", { voice: "nova" });
  assert.equal(FakeSocket.opened, 2);
  assert.equal(FakeSocket.updates[2].audio.output.voice, "marin");
});

test("the same script is read once", async () => {
  FakeSocket.script = [audio(), words("Once"), done];
  await read("Once", { cache: true });
  let streamed = 0;
  await read("Once", { cache: true, onAudio: (pcm) => { streamed += pcm.length; } });
  assert.equal(FakeSocket.updates.length, 1);
  assert.equal(streamed, 480);
});

test("a refused key and an empty account say so", async () => {
  FakeSocket.handshakeError = "Unexpected server response: 401";
  await assert.rejects(read("Hello"), /did not accept the key in OPENAI_API_KEY/);
  FakeSocket.handshakeError = null;
  FakeSocket.script = [{ type: "response.done", response: { status: "failed", status_details: { error: { code: "insufficient_quota" } } } }];
  await assert.rejects(read("Hello"), /no credit left/);
});

test("only silence times out, so a long reading can take its time", async () => {
  FakeSocket.script = [audio()];
  await assert.rejects(read("Hello", { timeoutMs: 20 }), /too long to answer/);
});

test("numbers and signs match whether they are written or spelled out", () => {
  assert.ok(matchesScript("We sold one thousand two hundred fifty for twenty five dollars", "We sold 1,250 for $25."));
  assert.ok(matchesScript("Up 12% & rising", "Up twelve percent and rising"));
  assert.ok(matchesScript("مرحبا بكم", "مَرحَبًا بِكُم"));
  assert.equal(matchesScript("We sold 1,251 for $25", "We sold 1,250 for $25."), false);
});

test("a number still arriving is not judged yet", () => {
  assert.ok(startsScript("Thirty guests, 2", "30 guests, 25 chairs"));
  assert.ok(startsScript("Thirty guests, 25 ch", "30 guests, 25 chairs"));
  assert.equal(startsScript("Thirty guests, 26 ch", "30 guests, 25 chairs"), false);
});
