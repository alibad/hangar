import { NextRequest } from "next/server";
import { openaiSpeech } from "@/lib/openai-speech";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!process.env.OPENAI_API_KEY || req.headers.get("authorization") !== `Bearer ${process.env.OPENAI_API_KEY}`) {
    return Response.json({ error: "Speech adapter authorization required" }, { status: 401 });
  }
  try {
    return await openaiSpeech(await req.json(), req.signal);
  } catch {
    return Response.json({ error: "OpenAI narration failed" }, { status: 502 });
  }
}
