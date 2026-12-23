import test from "node:test";
import assert from "node:assert/strict";
import { playPcmSpeech } from "../src/lib/stream-speech.ts";

function context() {
  return {
    currentTime: 10, state: "running", destination: {}, sources: [],
    createBuffer(_channels, samples, rate) {
      const data = new Float32Array(samples);
      return { duration: samples / rate, getChannelData: () => data };
    },
    createBufferSource() {
      const source = { buffer: null, connect() {}, start(at) { this.at = at; } };
      this.sources.push(source); return source;
    },
    async close() { this.state = "closed"; },
  };
}

test("speech starts with arriving PCM and preserves samples split across chunks", async () => {
  const ctx = context();
  let first = 0;
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([0, 64, 0]));
      controller.enqueue(new Uint8Array([128, 0, 32]));
      controller.close();
    },
  }));
  const wav = await playPcmSpeech(response, ctx, new AbortController().signal, () => first++);
  assert.equal(first, 1);
  assert.equal(ctx.sources.length, 2);
  assert.equal(ctx.sources[0].buffer.getChannelData(0)[0], 0.5);
  assert.equal(ctx.sources[1].buffer.getChannelData(0)[0], -1);
  assert.ok(ctx.sources[1].at >= ctx.sources[0].at + ctx.sources[0].buffer.duration);
  const audio = Buffer.from(await wav.arrayBuffer());
  assert.equal(audio.subarray(0, 4).toString(), "RIFF");
  assert.equal(audio.readUInt32LE(24), 24000);
  assert.deepEqual([...audio.subarray(44)], [0, 64, 0, 128, 0, 32]);
  assert.equal(ctx.state, "closed");
});

test("cancelled speech closes its audio context before scheduling audio", async () => {
  const ctx = context(), abort = new AbortController(); abort.abort();
  await assert.rejects(playPcmSpeech(new Response(new Uint8Array([0, 0])), ctx, abort.signal, () => {}), { name: "AbortError" });
  assert.equal(ctx.sources.length, 0);
  assert.equal(ctx.state, "closed");
});

test("stopping part way ends at once instead of waiting out the scheduled audio", async () => {
  const ctx = context(), abort = new AbortController();
  // Two seconds of audio, then nothing: the reader is still waiting when Stop is pressed.
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(96000)); } }));
  const began = Date.now();
  await assert.rejects(playPcmSpeech(response, ctx, abort.signal, () => setTimeout(() => abort.abort(), 5)), { name: "AbortError" });
  assert.ok(Date.now() - began < 1000);
  assert.equal(ctx.state, "closed");
});
