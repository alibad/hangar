import type { Activity } from "./mobile";

export const orcaNotice = `Adapted from Orca’s mobile agent-list-row-text.ts at 73c5580611ce406ffac0a48a19d087e474b62d03.

MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

function oneLine(text: string | null | undefined): string {
  return text?.replace(/\s+/g, " ").trim() ?? "";
}

export function agentListPreview(row: Activity, working: boolean): string {
  const tool = oneLine(row.events[0]?.tool);
  const lastMessage = oneLine(row.events.find(e => e.message)?.message);
  const preview = working ? tool || lastMessage : lastMessage || tool;
  if (preview) return preview;
  const summary = oneLine(row.summary);
  return summary === row.title ? "" : summary;
}
