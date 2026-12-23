export const NARRATION_MODEL: string;
export const MAX_SCRIPT_CHARS: number;
export const SAMPLE_RATE: number;

export interface NarrationOptions {
  apiKey: string;
  text: string;
  voice?: string;
  instructions?: string;
  speed?: number;
  signal?: AbortSignal;
  /** Audio that matched the script so far, as it arrives. */
  onAudio?: (pcm: Buffer) => void;
  /** How long OpenAI may stay silent. The whole reading may take longer. */
  timeoutMs?: number;
  cache?: boolean;
}

/** 16-bit mono PCM at SAMPLE_RATE, and what OpenAI says was spoken. */
export interface Narration {
  pcm: Buffer;
  transcript: string;
}

export function synthesizeNarration(options: NarrationOptions): Promise<Narration>;
export function matchesScript(transcript: string, script: string): boolean;
export function startsScript(transcript: string, script: string): boolean;
export function normalizeVoice(voice?: string): string;
export function pcmToWav(pcm: Buffer): Buffer;
export function closeNarrationSessions(): void;
