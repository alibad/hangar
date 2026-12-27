import { LABS, labDestinations, labTab, type ConsoleTab } from "./labs";

export type WorkstreamLink = { id: ConsoleTab; label: string; hint: string };
export type WorkstreamGroup = { id: string; label: string; links: WorkstreamLink[] };
export const PRIMARY_LINKS: WorkstreamLink[] = [
  { id: "world", label: "World", hint: "Atlas islands and live work" },
  { id: "products", label: "Products", hint: "Feedback, people and releases for every app" },
  { id: "library", label: "Library", hint: "Every video, AI-made file and dataset on this machine" },
  { id: "projects", label: "Projects", hint: "Repositories across your machines" },
  { id: "sessions", label: "Sessions", hint: "Live jobs and coding history" },
  { id: "models", label: "Models", hint: "Use models on a connected machine" },
  { id: "machines", label: "Machines", hint: "Connect and inspect your machines" },
];
const labLink = (id: string, label?: string): WorkstreamLink => {
  const lab = LABS.find(l => l.id === id)!;
  return { id: labTab(id), label: label ?? lab.label, hint: lab.hint };
};

/** Navigation groups organise tools without changing their routes or stores. */
export const WORKSTREAMS: WorkstreamGroup[] = [
  { id: "audio", label: "Audio", links: [
    labLink("audio", "Effects"),
    { id: "voices", label: "Voices & Speech", hint: "Synthesize speech and manage neural voices" },
    { id: "speech-recognition", label: "Speech Recognition", hint: "Microphone, files and dictation" },
    labLink("music", "Music"),
  ] },
  { id: "visual", label: "Visual", links: [
    { id: "qwen", label: "Image Studio", hint: "Generate, edit, compare and evaluate" },
    { id: "video", label: "Video Studio", hint: "Text and image to video" },
    labLink("video"), labLink("forge"),
    { id: "sam3", label: "Mask & Segment", hint: "Image segmentation and video tracking" },
    labLink("3d"),
  ] },
  { id: "text", label: "Chat & Code", links: [
    { id: "llm", label: "Chat & Code", hint: "Think, code and debug" },
    { id: "arena", label: "Model Arena", hint: "Compare models on one prompt" },
  ] },
  { id: "process", label: "Decisions & Processes", links: [labLink("decide"), labLink("process")] },
];

/** Hangar's local-AI home and the system pages it gathers, in the order of its tab strip. */
export const ENGINE_ROOM_LINKS: WorkstreamLink[] = [
  { id: "stack", label: "Overview", hint: "What is running, what fits this machine, and what to try" },
  { id: "services", label: "Services", hint: "Start, stop and inspect local services" },
  { id: "model-settings", label: "Model settings", hint: "Local model routing and downloads" },
  { id: "requests", label: "Requests", hint: "Live traffic and failures" },
  { id: "usage", label: "AI usage", hint: "Providers, tokens and cost" },
  { id: "storage", label: "Storage", hint: "Local files, drives and guarded moves" },
];

export const speechTab = (tab: string) => ["speech", "voices", "speech-recognition"].includes(tab);
export const workstreamFor = (tab: string) => WORKSTREAMS.find(g => g.links.some(l => l.id === tab) || (tab === "speech" && g.id === "audio"));

/** Other words people search a page by. A Lab brings its own from the registry. */
export const KEYWORDS: Record<string, string> = {
  world: "atlas world islands home",
  library: "gallery media videos images pictures sounds 3d models datasets generated history prompts",
  projects: "repos repositories code",
  sessions: "claude codex continue resume",
  machines: "ssh remote laptop desktop fleet",
  "model-settings": "providers routes downloads",
  stack: "status health gpu resources stack",
  services: "start stop restart logs ports health infrastructure",
  storage: "local machine disk drive files folders space duplicates cache watch move explorer",
  llm: "chat text vllm qwen",
  arena: "compare benchmark arabic ocr vision judge side by side",
  voices: "speech tts voice audio chatterbox kokoro",
  "speech-recognition": "whisper stt recognition transcription dictation microphone",
  qwen: "local machine qwen flux klein hidream z-image creative gallery compare eval suite image lab",
  video: "local machine wan draw things movie mp4",
  requests: "local machine logs activity api traffic errors",
  usage: "local machine claude codex chatgpt gpt openai tokens cost spend billing daily monthly",
  sam3: "sam mask boxes tracking",
  models: "local machine router providers configuration aliases",
  ...Object.fromEntries(labDestinations().map((l) => [l.id, l.keywords])),
};
