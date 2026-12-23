import { NextRequest } from "next/server";
import { openaiSpeech } from "@/lib/openai-speech";

export const runtime = "nodejs";

/** Errors in OpenAI's shape, because callers expect its endpoint here. */
function refuse(message: string, status: number): Response {
  return Response.json({ error: { message, type: "speech_error" } }, { status });
}

/**
 * OpenAI's speech endpoint, answered by the model that replaces it.
 *
 * The AI Router can only call a speech model in the old request-and-file shape,
 * and the replacement lives behind a WebSocket. `openai-tts` in
 * config/ai-router.yaml points here, so everything that asks the router for that
 * voice keeps working. The caller brings its own OpenAI key, which the router
 * already sends, so this never spends a key on someone who doesn't have one.
 */
export async function POST(req: NextRequest) {
  const apiKey = /^Bearer (sk-\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!apiKey) return refuse("Send an OpenAI key as the bearer token.", 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return refuse("Send the request as JSON.", 400);
  const answer = await openaiSpeech(body, req.signal, apiKey);
  return answer.ok ? answer : refuse((await answer.json()).error, answer.status);
}
