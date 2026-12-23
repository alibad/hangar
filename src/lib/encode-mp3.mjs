import { Mp3Encoder } from "@breezystack/lamejs";

/** Samples in one MP3 frame. */
const FRAME = 1152;

/** 16-bit mono PCM to a 96 kbps MP3. */
export function encodeMp3(pcm, sampleRate) {
  const encoder = new Mp3Encoder(1, sampleRate, 96);
  const samples = new Int16Array(pcm.length / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2);
  const parts = [];
  for (let i = 0; i < samples.length; i += FRAME) {
    parts.push(Buffer.from(encoder.encodeBuffer(samples.subarray(i, i + FRAME))));
  }
  parts.push(Buffer.from(encoder.flush()));
  return Buffer.concat(parts);
}
