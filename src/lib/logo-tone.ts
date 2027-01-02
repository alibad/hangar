/** A logo's pixels (RGBA), sorted into: dark with nothing behind it ("ink"), light with nothing behind it ("chalk"), or
 *  fine on any tile (""). A logo with its own background, or with real color in it, is always fine. */
export function logoTone(rgba: ArrayLike<number>): "ink" | "chalk" | "" {
  let seen = 0, dark = 0, light = 0;
  const pixels = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 110) continue;
    seen++;
    const brightness = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
    if (brightness < 0.24) dark++;
    else if (brightness > 0.86) light++;
  }
  // Almost filled edge to edge means it brings its own background.
  if (!seen || seen > pixels * 0.8) return "";
  return dark > seen * 0.72 ? "ink" : light > seen * 0.72 ? "chalk" : "";
}
