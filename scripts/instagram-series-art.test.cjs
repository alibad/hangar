const test = require("node:test");
const assert = require("node:assert/strict");
const { art, colors } = require("./instagram-series-art.cjs");
const tags = require("./instagram-series-tags.json");

function drawn(i, e) {
  const words = [],
    canvas = {
      measureText: (str) => ({ width: str.length * 20 }),
      fillText: (str) => words.push(str),
    };
  const ctx = new Proxy(canvas, { get: (own, key) => own[key] ?? (() => {}) });
  art(ctx, class {}, i, e, 2, 0.5, colors(i, e), "");
  return words;
}

test("a label's arrow is drawn, because the label font prints an empty box for one", () => {
  let arrows = 0;
  tags.forEach((series, i) =>
    series.forEach((tag, e) => {
      const words = drawn(i, e);
      assert(!words.some((word) => word.includes("→")), tag);
      for (const part of tag.split("→")) assert(words.includes(part.trim()), tag);
      if (tag.includes("→")) arrows++;
    }),
  );
  assert(arrows > 0);
});
