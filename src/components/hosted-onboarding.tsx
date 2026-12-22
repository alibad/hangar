"use client";

import { ArrowUpRight, Check, Clipboard } from "lucide-react";
import { useState } from "react";

const repository = "https://github.com/alibad/hangar";
const agents = [
  { label: "Codex", skill: `${repository}/blob/main/.agents/skills/hangar-setup/SKILL.md` },
  { label: "Claude Code", skill: `${repository}/blob/main/.claude/skills/hangar-setup/SKILL.md` },
];

export default function HostedOnboarding() {
  const [selection, setSelection] = useState(0);
  const [copy, setCopy] = useState<"ready" | "copied" | "error">("ready");
  const agent = agents[selection];
  const prompt = `Use the Hangar setup skill at:\n${agent.skill}\n\nSet up Hangar on this machine. Measure the machine first, choose a local model that fits, configure only services you verify, and prove the console works locally before you finish.`;

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopy("copied");
    } catch { setCopy("error"); }
  }

  return <section className="hg-prompt" aria-label="Hangar setup prompt">
    <div className="hg-prompt-head">
      <strong>Choose your coding agent</strong>
      <div role="group" aria-label="Coding agent">
        {agents.map(({ label }, index) => <button key={label} type="button" aria-pressed={selection === index}
          onClick={() => { setSelection(index); setCopy("ready"); }}>{label}</button>)}
      </div>
    </div>
    <pre><code>{prompt}</code></pre>
    <div className="hg-actions">
      <button className="hg-primary" type="button" onClick={() => void copyPrompt()} aria-live="polite">
        {copy === "copied" ? <Check size={16} /> : <Clipboard size={16} />}
        {copy === "copied" ? "Copied" : `Copy for ${agent.label}`}
      </button>
      <a href={agent.skill} target="_blank" rel="noreferrer">Open the skill <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
    {copy === "error" && <p role="status">Copy is unavailable. You can select the prompt above and copy it.</p>}
    <details>
      <summary>Prefer a manual install?</summary>
      <p>Install Git, Node.js 22 or newer, Python 3.10 or newer, and Ollama.</p>
      <pre><code>{"git clone https://github.com/alibad/hangar.git\ncd hangar\nnpm install\nollama pull qwen3:8b\nnode scripts/detect-host.mjs\nnpm run dev"}</code></pre>
    </details>
  </section>;
}
