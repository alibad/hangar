// Small pictures of a finished Reel: a still for lists, and a short silent loop for email, where video cannot play.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
// The top and bottom of these Reels are empty, so previews keep the 3:4 middle.
const crop = "crop=iw:iw*4/3:0:ih*0.08";
const shapes = {
  still: { type: "jpg", before: ["-ss", "1.5"], after: ["-frames:v", "1", "-vf", crop + ",scale=300:-2:flags=lanczos", "-q:v", "5"] },
  loop: {
    type: "gif", before: ["-t", "7"],
    after: ["-vf", crop + ",fps=5,scale=228:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0"],
  },
} as const;
const making = new Map<string, Promise<Buffer>>();
let free = 4;
const queue: (() => void)[] = [];

async function make(root: string, hash: string, shape: keyof typeof shapes) {
  const { type, before, after } = shapes[shape];
  const dir = join(root, "previews");
  const file = join(dir, hash + "." + type);
  const saved = await readFile(file).catch(() => null);
  if (saved?.length) return saved;
  if (free > 0) free--;
  else await new Promise<void>((go) => queue.push(go));
  const temp = join(dir, "." + randomUUID() + "." + type);
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await run("ffmpeg", ["-loglevel", "error", "-protocol_whitelist", "file", ...before, "-f", "mov", "-i", join(root, hash + ".mp4"), ...after, temp], { timeout: 60000 });
    await rename(temp, file);
    return await readFile(file);
  } finally {
    await rm(temp, { force: true });
    const next = queue.shift();
    if (next) next();
    else free++;
  }
}

/** Made once per video, then kept beside it. The name is the video's own fingerprint, so a new cut gets a new picture. */
export function preview(root: string, hash: string, shape: keyof typeof shapes) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error("Unknown video");
  const key = root + hash + shape;
  const job = making.get(key) ?? make(root, hash, shape).finally(() => making.delete(key));
  making.set(key, job);
  return job;
}
