// Project a three-dimensional exploded cube into the upper third of the vertical edit.
// Each layer has independent spacing and rotation. Camera-facing quads are depth sorted.
import { Vector3, Euler, Color } from "three";
import sharp from "sharp";
import { spawn } from "node:child_process";
import { once } from "node:events";
const corners = Array.from(
  { length: 8 },
  (_, i) => new Vector3(...[1, 2, 4].map((bit) => (i & bit ? 0.45 : -0.45))),
);
const faces = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
];
const light = new Vector3(-0.45, 0.75, 0.7).normalize();
function mesh(t, accent) {
  const polygons = [];
  const gap = 1.04 + 0.24 * (1 - Math.cos(t * 2)),
    rot = new Euler(0.51 + 0.27 * Math.sin(t), t, 0.2 * Math.sin(t * 2));
  for (let x = -1; x < 2; x++)
    for (let y = -1; y < 2; y++)
      for (let z = -1; z < 2; z++) {
        const pts = corners.map((c) =>
          c
            .clone()
            .add(new Vector3(x * gap, y * gap, z * gap))
            .applyEuler(rot),
        );
        for (const face of faces) {
          const quad = face.map((i) => pts[i]),
            [a, b, c] = quad;
          const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
          if (normal.z <= 0) continue;
          const base = new Color(x + y + z === 0 ? "#fff5c8" : accent).multiplyScalar(
            0.23 + 0.77 * Math.max(0, normal.dot(light)),
          );
          const points = quad
            .map((p) => [240 + p.x * 59, 220 - p.y * 59].map((q) => q.toFixed(2)).join(","))
            .join(" ");
          polygons.push([
            quad.reduce((sum, p) => sum + p.z, 0),
            '<polygon points="' + points + '" fill="#' + base.getHexString() + '"/>',
          ]);
        }
      }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="440">' +
    polygons
      .sort((a, b) => a[0] - b[0])
      .map((p) => p[1])
      .join("") +
    "</svg>"
  );
}
export async function makeMesh(tmp, accent) {
  const file = tmp + "/mesh.mov";
  const ff = spawn(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      "480x440",
      "-r",
      "24",
      "-i",
      "pipe:0",
      "-c:v",
      "qtrle",
      file,
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const done = once(ff, "close");
  try {
    for (let i = 0; i < 120; i++) {
      const bytes = await sharp(Buffer.from(mesh((i * 2 * Math.PI) / 120, accent)))
        .ensureAlpha()
        .raw()
        .toBuffer();
      if (!ff.stdin.write(bytes)) await once(ff.stdin, "drain");
    }
  } finally {
    ff.stdin.end();
  }
  if ((await done)[0]) throw Error("Could not render 3D layer");
  return file;
}
