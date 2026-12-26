"use client";

import MobileConsole, { type MobileRequest } from "./mobile-console";
import PairPhone from "./pair-phone";
import type { MobileCall } from "./ui";

const paths = { activity: "/api/mobile", portfolio: "/api/mobile/portfolio", handoff: "/api/mobile/handoff", reels: "/api/mobile/reels", reel: "/api/mobile/reels" };
const request: MobileRequest = (op, init) => fetch(paths[op], init);
const call: MobileCall = async (name, args = {}, { signal, onPart } = {}) => {
  const response = await fetch("/api/mobile/op", { method: "POST", cache: "no-store", signal, headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify({ name, args }) });
  if (response.body && response.headers.get("content-type")?.startsWith("application/x-ndjson")) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { done: true };
      const lines = (rest + value).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) if (line) onPart?.(JSON.parse(line) as never);
    }
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || "Your Mac could not finish this. Try again.");
  return data;
};

export default function LocalConsole() {
  return <MobileConsole request={request} call={call} pairing={<PairPhone />} />;
}
