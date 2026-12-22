# Hosted mode

Hangar has one codebase with two honest runtime modes.

## Local mode

Run Hangar on the machine whose services and files it operates. Local mode can
read mounted disks, local access logs, Codex and Claude task history, installed
model files, persistent generated-image output, and the stdio MCP server path.

## Hosted mode

Vercel builds publish `NEXT_PUBLIC_HANGAR_RUNTIME=hosted`. The hosted console can
use services that have an explicitly configured authenticated public route.
Machine-owned experiences do not attempt to inspect Vercel's ephemeral Linux
filesystem and do not present zero-filled results as if they were the user's
machine.

The hosted UI replaces these experiences with a **Local machine required**
surface:

- Storage Manager
- Image Studio's persistent queue and gallery
- Requests and local access-log history
- Codex, Claude, and durable router usage
- model installation and router configuration
- stdio MCP agent access

The placeholder names what becomes available locally and includes the three
commands needed to run the same checkout on port 8003.

`hangar.humanquest.net` is the canonical public site.
`console.humanquest.net` is an additional entry point to the same guide.
Both show the product walkthrough and setup instructions. The walkthrough
screens use demonstration records and sample hardware. The public domains
serve the guide and its public assets, and deny the console's API routes.

Preview the guide at `http://127.0.0.1:8003/guide`. The player appears after
the MP4, WebVTT, and chapter timing JSON are staged in the ignored
`public/walkthroughs/` directory as `hangar-overview.mp4`,
`hangar-overview.vtt`, and `hangar-overview.json`. The JSON has
`duration` and `chapterSeconds` in seconds. For an approved public film,
stage those assets and set `HANGAR_PUBLISH_WALKTHROUGH=1` at build and runtime.
The guide uses the screenshot walkthrough when no public film is available.
