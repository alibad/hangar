import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { mkdtemp, writeFile, readFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import type { Clip, Story, Brand } from "./store";

const run = promisify(execFile);
export const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export async function readClip(root: string, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error("Unknown video");
  const bytes = await readFile(join(root, hash + ".mp4"));
  if (digest(bytes) !== hash) throw Error("Video changed");
  return bytes;
}
export async function ingest(root: string, bytes: Uint8Array, kind: string, title?: string): Promise<Clip> {
  if (bytes.length > 64 * 1024 * 1024 || Buffer.from(bytes.subarray(4, 8)).toString() !== "ftyp")
    throw Error("Invalid MP4");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const tmp = await mkdtemp(join(tmpdir(), "ig-check-"));
  try {
    const path = join(tmp, "input.mp4");
    await writeFile(path, bytes, { mode: 0o600 });
    const info = JSON.parse(
      (
        await run(
          "ffprobe",
          [
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-f",
            "mov",
            "-show_entries",
            "format=duration:stream=codec_name,codec_type,width,height,avg_frame_rate,pix_fmt:stream_side_data=rotation",
            "-of",
            "json",
            path,
          ],
          { timeout: 12000 },
        )
      ).stdout,
    );
    const videos = info.streams.filter((s: { codec_type: string }) => s.codec_type === "video");
    const v = videos[0],
      seconds = Number(info.format.duration);
    const [top, bot] = String(v?.avg_frame_rate).split("/").map(Number);
    if (
      title &&
      videos.length === 1 &&
      v.width > v.height &&
      v.width <= 4096 &&
      seconds >= 3 &&
      seconds <= 180 &&
      v.codec_name === "h264"
    ) {
      const dest = join(tmp, "portrait.mp4");
      // Keep the entire original frame. Render user text with Sharp, never as an FFmpeg filter.
      const sharp = (await import("sharp")).default;
      const lines = title.match(/.{1,20}(?:\s|$)|.{1,20}/g) ?? [];
      const text = lines
        .slice(0, 6)
        .map(
          (line: string, i: number) =>
            '<text x="343" y="' +
            (310 + (i - (lines.length - 1) / 2) * 54) +
            '" fill="white" font-size="42" font-weight="bold" font-family="Arial" text-anchor="middle">' +
            line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") +
            "</text>",
        )
        .join("");
      await sharp(
        Buffer.from(
          '<svg width="720" height="1280" xmlns="http://www.w3.org/2000/svg"><rect width="720" height="1280" fill="#0f1d32"/>' +
            text +
            "</svg>",
        ),
      )
        .png()
        .toFile(join(tmp, "mat.png"));
      await run(
        "ffmpeg",
        [
          "-loglevel",
          "error",
          "-protocol_whitelist",
          "file",
          "-f",
          "mov",
          "-i",
          path,
          "-loop",
          "1",
          "-framerate",
          "30",
          "-i",
          join(tmp, "mat.png"),
          "-filter_complex",
          "[0:v]scale=720:530:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1[clip];[1:v][clip]overlay=(W-w)/2:740-h/2:shortest=0:eof_action=endall[out]",
          "-map",
          "[out]",
          "-map",
          "0:a:0?",
          "-t",
          String(seconds),
          "-r",
          "30",
          "-c:v",
          "libx264",
          "-threads",
          "4",
          "-preset",
          "veryfast",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-movflags",
          "+faststart",
          dest,
        ],
        { timeout: 120000 },
      );
      return ingest(root, await readFile(dest), "Walkthrough · portrait edit");
    }
    if (
      videos.length !== 1 ||
      v.codec_name !== "h264" ||
      v.pix_fmt !== "yuv420p" ||
      v.width < 540 ||
      v.width > 1920 ||
      Math.abs(v.width / v.height - 9 / 16) > 0.008 ||
      !(seconds >= 3 && seconds <= 180) ||
      !(top / bot >= 23 && top / bot <= 60) ||
      v.side_data_list?.some((x: { rotation: number }) => x.rotation) ||
      info.streams.some(
        (s: { codec_type: string; codec_name: string }) => s.codec_type !== "video" && s.codec_name !== "aac",
      )
    )
      throw Error("Invalid video");
    const hash = digest(bytes);
    await writeFile(join(root, hash + ".mp4"), bytes, { flag: "wx", mode: 0o600 }).catch((e) => {
      if (e.code !== "EEXIST") throw e;
    });
    return { hash, seconds: Math.round(seconds * 10) / 10, kind };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
export async function produce(root: string, b: Brand, p: Story, voice: boolean, mesh = p.format === "3D concept", logo?: Uint8Array) {
  const fragments =
    p.caption
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
      ?.map((x) => x.trim())
      .filter(Boolean) ?? [];
  if (fragments[0] === p.hook) fragments.shift();
  const cta = fragments.length > 1 ? fragments.pop()! : "Try it with " + b.name + ".";
  const tip = fragments.join(" ") || b.bio;
  if (!tip || tip.length > 230 || cta.length > 185 || p.hook.length > 110) throw Error("Shorten the script.");
  return job({ mode: "render", name: b.name, hook: p.hook, tip, cta, voice, mesh, logo: logo && Buffer.from(logo).toString("base64") }, async (path) =>
    ingest(
      root,
      await readFile(path),
      (mesh ? "3D graphic · " : "") +
        (voice ? "Narrate · saved voice" : mesh ? "silent" : "Motion graphic · silent"),
    ),
  );
}
export async function ideas(b: Brand, previous: string[], count: number): Promise<string[][]> {
  return job({ mode: "write", name: b.name, bio: b.bio, previous, count }, async (_, stdout) =>
    JSON.parse(stdout),
  );
}
async function job<T>(request: object, finish: (path: string, stdout: string) => Promise<T>) {
  const tmp = await mkdtemp(join(tmpdir(), "ig-production-"));
  try {
    const input = join(tmp, "job.json"),
      file = join(tmp, "reel.mp4");
    await writeFile(input, JSON.stringify(request), { mode: 0o600 });
    const { stdout } = await run(
      process.execPath,
      [join(process.cwd(), "scripts", "instagram-produce.mjs"), input, file],
      { timeout: 850000 },
    );
    return await finish(file, stdout);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
