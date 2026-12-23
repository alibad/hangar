/** What /api/tts sends for `response_format: "pcm"`: 16-bit mono at this rate. */
export const PCM_SAMPLE_RATE = 24000;

function cancelled(): DOMException {
  return new DOMException("Narration cancelled", "AbortError");
}

function wavHeader(bytes: number): ArrayBuffer {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const word = (offset: number, value: string) =>
    [...value].forEach((letter, i) => view.setUint8(offset + i, letter.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  word(8, "WAVE");
  word(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, PCM_SAMPLE_RATE, true);
  view.setUint32(28, PCM_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, bytes, true);
  return header;
}

/**
 * Plays speech while it is still arriving. Resolves when the last of it has been
 * heard, with the whole reading as a WAV file. Closes the context either way.
 */
export async function playPcmSpeech(
  response: Response,
  context: AudioContext,
  signal: AbortSignal,
  onFirstAudio: () => void,
): Promise<Blob> {
  if (!response.body) throw new Error("The reading has no audio.");
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  /** A sample is two bytes, and a chunk can end between them. */
  let carry = new Uint8Array(0);
  // A short lead, so the second chunk is scheduled before the first one ends.
  let next = context.currentTime + 0.06;
  let started = false;
  const silence = () => {
    reader.cancel().catch(() => {});
    context.close().catch(() => {});
  };
  signal.addEventListener("abort", silence, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      // Cancelling the reader ends it as if the reading were complete.
      if (signal.aborted) throw cancelled();
      if (done) break;
      chunks.push(new Uint8Array(value));
      length += value.length;
      const bytes = new Uint8Array(carry.length + value.length);
      bytes.set(carry);
      bytes.set(value, carry.length);
      const samples = Math.floor(bytes.length / 2);
      carry = bytes.slice(samples * 2);
      if (!samples) continue;

      const buffer = context.createBuffer(1, samples, PCM_SAMPLE_RATE);
      const channel = buffer.getChannelData(0);
      const view = new DataView(bytes.buffer);
      for (let i = 0; i < samples; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      next = Math.max(next, context.currentTime + 0.01);
      source.start(next);
      next += buffer.duration;
      if (!started) {
        started = true;
        onFirstAudio();
      }
    }
    if (!started || carry.length) throw new Error("The reading arrived incomplete.");
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, Math.max(0, next - context.currentTime) * 1000);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(cancelled());
      }, { once: true });
    });
    return new Blob([wavHeader(length), ...chunks], { type: "audio/wav" });
  } finally {
    signal.removeEventListener("abort", silence);
    if (context.state !== "closed") await context.close();
  }
}
