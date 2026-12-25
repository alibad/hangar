// Draws every app's logo as the same clean, rounded tile, so a list of apps looks right on white and on black.
import sharp, { type Sharp } from "sharp";

const work = 288, curve = 0.24, light = 225;
type Rgb = { r: number; g: number; b: number };

/**
 * An app icon that already fills its square keeps its own design. Its see-through or white corners are cut away.
 * A mark drawn on nothing, or on a plain light ground, is trimmed and centred so it isn't tiny.
 */
export async function logoTile(input: Buffer, size = 144) {
  const source = await sharp(input, { limitInputPixels: 4096 * 4096, density: 300 })
    .resize(work, work, { fit: "contain", background: "#0000" }).ensureAlpha().png().toBuffer();
  const { data } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => { const i = (y * work + x) * 4; return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] }; };
  const near = 5, far = work - 1 - near, middle = work / 2;
  const corners = [at(1, 1), at(work - 2, 1), at(1, work - 2), at(work - 2, work - 2)];
  const edges = [at(middle, near), at(far, middle), at(middle, far), at(near, middle)];
  const same = (a: Rgb, b: Rgb) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 36;
  const pale = (c: Rgb) => Math.min(c.r, c.g, c.b) >= light;
  const plain = corners.every((c) => c.a > 250) && edges.every((c) => c.a > 250 && same(c, corners[0])) && pale(corners[0]);
  const icon = !plain && edges.every((c) => c.a > 250);
  let tile: Sharp, ground: Rgb;
  if (icon) {
    // Transparent corners take the colour beside them. The new, slightly rounder corner then hides the seam.
    const mean = (k: keyof Rgb) => Math.round(edges.reduce((sum, c) => sum + c[k], 0) / edges.length);
    ground = { r: mean("r"), g: mean("g"), b: mean("b") };
    tile = sharp(source).flatten({ background: ground });
  } else {
    ground = plain ? { r: corners[0].r, g: corners[0].g, b: corners[0].b } : { r: 255, g: 255, b: 255 };
    const flat = await sharp(source).flatten({ background: ground }).png().toBuffer();
    const inner = Math.round(work * 0.8);
    const art = await sharp(flat).trim({ background: ground, threshold: 14 }).resize(inner, inner, { fit: "contain", background: ground }).png().toBuffer().catch(() => flat);
    tile = sharp({ create: { width: work, height: work, channels: 3, background: ground } }).composite([{ input: art }]);
  }
  const shape = (style: string, inset = 0) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${work}" height="${work}"><rect x="${inset}" y="${inset}" width="${work - inset * 2}" height="${work - inset * 2}" rx="${work * curve - inset}" ${style}/></svg>`);
  const filled = await tile.png().toBuffer();
  const cut = await sharp(filled).ensureAlpha().composite([{ input: shape('fill="#fff"'), blend: "dest-in" }]).png().toBuffer();
  // A hairline edge keeps a white tile readable on a white page, and a black one on a black page.
  const edge = pale(ground) ? ["#1d1b19", ".13"] : Math.max(ground.r, ground.g, ground.b) < 70 ? ["#ffffff", ".14"] : null;
  const edged = edge ? await sharp(cut).composite([{ input: shape(`fill="none" stroke="${edge[0]}" stroke-opacity="${edge[1]}" stroke-width="4"`, 2) }]).png().toBuffer() : cut;
  return sharp(edged).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
}
