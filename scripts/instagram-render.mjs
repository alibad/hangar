import { createHash } from "node:crypto";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { makeMesh } from "./instagram-mesh.mjs";
const run = promisify(execFile);
const colors = [
  ["#101e32", "#b3f4d7"],
  ["#322151", "#ffd39f"],
  ["#003d40", "#e0fba6"],
  ["#3b2031", "#ffb39e"],
  ["#132753", "#b3d8ff"],
  ["#302516", "#f9da80"],
];
const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function typeset(str, width = 16) {
  const words = str.trim().split(/\s+/u),
    lines = [];
  for (const word of words) {
    if (lines.length && lines.at(-1).length + word.length < width) lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return lines;
}
export function poster(brand, phrase, scene, index, mesh = false, logo = "") {
  const [bg, accent] = colors[index % colors.length];
  const lines = typeset(phrase, phrase.length > 80 ? 24 : phrase.length > 48 ? 20 : 15);
  const size = Math.min(
    87,
    Math.floor(485 / lines.length),
    Math.floor(835 / (Math.max(...lines.map((x) => x.length)) * 0.6)),
  );
  if (size < 26) throw Error("Text too long for vertical frame. Shorten the script.");
  // The app’s own logo sits before its name, centred on the capitals.
  const titleSize = Math.min(35, Math.floor((logo ? 741 : 810) / (brand.length * 0.68))),
    tile = 54;
  const motif = Array.from({ length: 15 }, (_, i) => {
    const a = i * 1.7 + scene * 30 + index * 9,
      y = i * 19;
    const path =
      index % 3 === 0
        ? '<rect x="-233" y="-145" width="466" height="290" rx="68"/>'
        : index % 3 === 1
          ? '<ellipse rx="233" ry="142"/>'
          : '<path d="M0 -176L250 92L-225 125Z"/>';
    return (
      '<g transform="translate(0 ' +
      y +
      ") rotate(" +
      a +
      ')" stroke="' +
      accent +
      '" stroke-width="5" fill="' +
      bg +
      '">' +
      path +
      "</g>"
    );
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="${bg}"/>
  <g font-family="Arial, sans-serif" font-weight="bold">
  ${logo ? `<image x="104" y="${Math.round(225 - titleSize * 0.36 - tile / 2)}" width="${tile}" height="${tile}" href="data:image/png;base64,${logo}"/>` : ""}
  <text x="${logo ? 104 + tile + 16 : 106}" y="225" font-size="${titleSize}" fill="${accent}">${esc(brand.toUpperCase())}</text>
  <path d="M107 263 H939" stroke="${accent}" stroke-width="3" opacity=".33"/><path d="M107 263 h${(scene + 1) * 277}" stroke="${accent}" stroke-width="5"/>
  ${
    mesh
      ? ""
      : `<g transform="translate(516,510) scale(1,.89)">${motif}</g>
  <circle cx="734" cy="581" r="54" fill="${accent}"/><text x="734" y="596" text-anchor="middle" fill="${bg}" font-size="40">0${scene + 1}</text>`
  }
  ${lines.map((line, i) => `<text text-anchor="middle" x="515" y="${1230 + (i - (lines.length - 1) / 2) * size * 1.13}" fill="${scene === 2 ? accent : "#fffdf7"}" font-size="${size}">${esc(line)}</text>`).join("")}
  </g></svg>`;
}
export async function render({ name, hook, tip, cta, voice = false, mesh = false, logo }, dest) {
  const tmp = await mkdtemp(join(tmpdir(), "ig-cut-"));
  try {
    const frames = [hook, tip, cta],
      index = createHash("sha256")
        .update(name + hook)
        .digest()[0],
      args = [],
      filters = [];
    for (const [i, text] of frames.entries()) {
      const file = join(tmp, i + ".png");
      await sharp(Buffer.from(poster(name, text, i, index, mesh, logo)))
        .png()
        .toFile(file);
      args.push("-i", file);
    }
    const audio = [];
    for (const [i, text] of frames.entries()) {
      let duration = Math.max(3, text.split(/\s+/).length / 2.65 + 0.65);
      if (voice) {
        const file = join(tmp, i + ".txt"),
          out = join(tmp, i + ".wav");
        await writeFile(file, text, { mode: 0o600 });
        await run(
          join(homedir(), "LocalAI/runtimes/audio/bin/python"),
          [join(homedir(), ".codex/skills/narrate-video/scripts/studio_speech.py"), file, out, "--language", "en"],
          { timeout: 240000 },
        );
        const identity = JSON.parse(await readFile(join(tmp, i + ".identity.json"), "utf8"));
        if (identity.voice !== "saved-user-recording" || identity.fallback) throw Error("Saved voice unavailable");
        duration =
          Number(
            (
              await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out])
            ).stdout.trim(),
          ) + 0.45;
        args.push("-i", out);
        audio.push(`[${i + 3}:a]apad,atrim=duration=${Math.ceil(duration * 24) / 24},asetpts=PTS-STARTPTS[a${i}]`);
      }
      const framesCount = Math.ceil(duration * 24);
      filters.push(
        `[${i}:v]zoompan=z='1+0.04*on/${framesCount}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${framesCount}:s=720x1280:fps=24,setsar=1,fade=t=in:d=0.14[v${i}]`,
      );
    }
    if (mesh) {
      args.push("-stream_loop", "-1", "-i", await makeMesh(tmp, colors[index % colors.length][1]));
      filters.push(
        "[v0][v1][v2]concat=n=3:v=1:a=0[background]",
        `[background][${voice ? 6 : 3}:v]overlay=104:182:shortest=1[v]`,
      );
    } else filters.push("[v0][v1][v2]concat=n=3:v=1:a=0[v]");
    if (voice) filters.push(...audio, "[a0][a1][a2]concat=n=3:v=0:a=1,loudnorm=I=-18:TP=-1.6:LRA=8[a]");
    await run(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        ...args,
        "-filter_complex",
        filters.join(";"),
        "-map",
        "[v]",
        ...(voice ? ["-map", "[a]", "-c:a", "aac", "-ar", "48000"] : []),
        "-c:v",
        "libx264",
        "-threads",
        "4",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        dest,
      ],
      { timeout: 120000 },
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
