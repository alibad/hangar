export const NARRATION_MODEL: string;
export const NARRATION_PROTOCOL: string;
export function matchesScript(actual: string, expected: string): boolean;
export interface NarrationOptions { apiKey: string; text: string; voice?: string; instructions?: string; speed?: number; signal?: AbortSignal; timeoutMs?: number; encodeMp3?: boolean; cache?: boolean; transcriptValidator?: (actual: string, expected: string) => boolean; onAudio?: (pcm: Buffer) => void; }
export interface NarrationResult { pcm: Buffer; wav: Buffer; mp3: Buffer; transcript: string; model: string; firstAudioMs: number | null; }
export function synthesizeNarration(options: NarrationOptions): Promise<NarrationResult>;
export function normalizeVoice(voice?: string): string;
export function pcmToWav(pcm: Buffer): Buffer;
export function pcmToMp3(pcm: Buffer): Promise<Buffer>;
export function closeNarrationSessions(): void;
