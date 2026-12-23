export async function playPcmSpeech(response: Response, context: AudioContext, signal: AbortSignal, onFirstAudio: () => void): Promise<Blob> {
  if (!response.body) throw new Error("Narration stream is unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0, carry = new Uint8Array(0), next = context.currentTime + 0.06, first = true;
  const cancel = () => { reader.cancel().catch(() => {}); context.close().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      if (signal.aborted) throw new DOMException("Narration cancelled", "AbortError");
      const result = await reader.read();
      if (result.done) break;
      chunks.push(result.value); length += result.value.length;
      const bytes = new Uint8Array(carry.length + result.value.length);
      bytes.set(carry); bytes.set(result.value, carry.length);
      const samples = Math.floor(bytes.length / 2);
      carry = bytes.slice(samples * 2);
      if (!samples) continue;
      const audio = context.createBuffer(1, samples, 24000);
      const channel = audio.getChannelData(0);
      const view = new DataView(bytes.buffer);
      for (let i = 0; i < samples; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
      const source = context.createBufferSource(); source.buffer = audio; source.connect(context.destination);
      next = Math.max(next, context.currentTime + 0.01); source.start(next); next += audio.duration;
      if (first) { first = false; onFirstAudio(); }
    }
    if (first || carry.length) throw new Error("Narration returned incomplete audio");
    const header = new ArrayBuffer(44), view = new DataView(header);
    const word = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    word(0, "RIFF"); view.setUint32(4, 36 + length, true); word(8, "WAVE"); word(12, "fmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 24000, true); view.setUint32(28, 48000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    word(36, "data"); view.setUint32(40, length, true);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, Math.max(0, next - context.currentTime) * 1000);
      signal.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Narration cancelled", "AbortError")); }, { once: true });
    });
    return new Blob([header, ...chunks.map((chunk) => new Uint8Array(chunk).buffer)], { type: "audio/wav" });
  } finally {
    signal.removeEventListener("abort", cancel);
    if (context.state !== "closed") await context.close();
  }
}
