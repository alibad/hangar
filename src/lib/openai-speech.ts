import { synthesizeNarration, NARRATION_MODEL, NARRATION_PROTOCOL } from "./realtime-narration.cjs";

export async function openaiSpeech(body: Record<string, unknown>, signal: AbortSignal): Promise<Response> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OpenAI speech credentials are not configured" }, { status: 503 });
  const text = typeof body.input === "string" ? body.input : "";
  if (!text.trim() || text.length > 12000) return Response.json({ error: "Supply 1–12000 characters to narrate" }, { status: 400 });
  const options = {
    apiKey, text, signal, encodeMp3: body.response_format === "mp3",
    voice: typeof body.voice === "string" ? body.voice : "marin",
    instructions: typeof body.instructions === "string" ? body.instructions : "",
    speed: typeof body.speed === "number" ? body.speed : 1,
  };
  if (body.response_format === "pcm") {
    const abort = new AbortController();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        synthesizeNarration({ ...options, signal: AbortSignal.any([signal, abort.signal]), onAudio: (chunk) => controller.enqueue(chunk) })
          .then(() => controller.close(), (error) => controller.error(error));
      },
      cancel() { abort.abort(); },
    });
    return new Response(stream, { headers: { "Content-Type": "audio/pcm", "X-Audio-Sample-Rate": "24000", "X-TTS-Model": NARRATION_MODEL, "X-Narration-Protocol": NARRATION_PROTOCOL, "Cache-Control": "no-store" } });
  }
  const audio = await synthesizeNarration(options);
  const mp3 = body.response_format === "mp3";
  return new Response(new Uint8Array(mp3 ? audio.mp3 : audio.wav), { headers: {
    "Content-Type": mp3 ? "audio/mpeg" : "audio/wav", "X-TTS-Model": NARRATION_MODEL,
    "X-Narration-Protocol": NARRATION_PROTOCOL,
    "X-TTS-First-Audio-Ms": String(audio.firstAudioMs), "Cache-Control": "no-store",
  } });
}
