import { encodeMp3 } from "./encode-mp3.mjs";
import {
  MAX_SCRIPT_CHARS,
  NARRATION_MODEL,
  SAMPLE_RATE,
  pcmToWav,
  synthesizeNarration,
  type NarrationOptions,
} from "./realtime-narration.cjs";

/** The router's name for OpenAI's voice. */
export const OPENAI_TTS_ALIAS = "openai-tts";

function refuse(error: string, status: number): Response {
  return Response.json({ error, model: OPENAI_TTS_ALIAS }, { status });
}

/**
 * A PCM stream that has already begun. Waiting for the first audio keeps a
 * refused key or an empty account a readable error: once a stream has started,
 * all a browser can say about a failure is "network error".
 */
async function startedStream(options: NarrationOptions, signal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const listenerLeft = new AbortController();
  let audio!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { audio = controller; },
    cancel() { listenerLeft.abort(); },
  });
  await new Promise<void>((started, failed) => {
    synthesizeNarration({
      ...options,
      signal: AbortSignal.any([signal, listenerLeft.signal]),
      onAudio: (chunk) => {
        audio.enqueue(chunk);
        started();
      },
    }).then(
      () => { if (!listenerLeft.signal.aborted) audio.close(); },
      (error) => {
        audio.error(error);
        failed(error);
      },
    );
  });
  return stream;
}

/**
 * Answers a request in the shape of OpenAI's own speech endpoint, using the
 * model that replaces it. `response_format` is mp3 when left out, as it was
 * there; "pcm" plays while the rest is still arriving.
 */
export async function openaiSpeech(body: Record<string, unknown>, signal: AbortSignal, apiKey: string): Promise<Response> {
  const text = typeof body.input === "string" ? body.input : "";
  if (!text.trim()) return refuse("There is no script to read.", 400);
  if (text.length > MAX_SCRIPT_CHARS) {
    return refuse(`This voice reads up to ${MAX_SCRIPT_CHARS.toLocaleString("en")} characters at a time. This script has ${text.length.toLocaleString("en")}.`, 400);
  }
  const format = body.response_format ?? "mp3";
  if (format !== "mp3" && format !== "wav" && format !== "pcm") {
    return refuse("This voice can answer with mp3, wav or pcm.", 400);
  }

  const options: NarrationOptions = {
    apiKey,
    text,
    voice: typeof body.voice === "string" ? body.voice : undefined,
    instructions: typeof body.instructions === "string" ? body.instructions : undefined,
    speed: typeof body.speed === "number" ? body.speed : undefined,
  };
  const headers = {
    "X-TTS-Model": OPENAI_TTS_ALIAS,
    "X-TTS-Engine": NARRATION_MODEL,
    "X-TTS-Via": "openai",
    "Cache-Control": "no-store",
  };

  try {
    if (format === "pcm") {
      const stream = await startedStream(options, signal);
      return new Response(stream, {
        headers: { ...headers, "Content-Type": "audio/pcm", "X-Audio-Sample-Rate": String(SAMPLE_RATE) },
      });
    }
    const start = Date.now();
    const { pcm } = await synthesizeNarration({ ...options, signal });
    const file = format === "mp3" ? encodeMp3(pcm, SAMPLE_RATE) : pcmToWav(pcm);
    return new Response(new Uint8Array(file), {
      headers: {
        ...headers,
        "Content-Type": format === "mp3" ? "audio/mpeg" : "audio/wav",
        "X-TTS-Latency": String(Date.now() - start),
      },
    });
  } catch (error) {
    return refuse(error instanceof Error ? error.message : "The reading failed.", 502);
  }
}
