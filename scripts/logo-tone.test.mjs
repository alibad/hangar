import test from "node:test";
import assert from "node:assert/strict";
import { logoTone } from "../src/lib/logo-tone.ts";

const pixels = (...parts) => parts.flatMap(([count, color]) => Array.from({ length: count }, () => color).flat());
const clear = [0, 0, 0, 0], navy = [12, 20, 48, 255], white = [255, 255, 255, 255], orange = [255, 106, 61, 255];

test("a logo that would vanish on a tile of its own shade asks for the other one", () => {
  assert.equal(logoTone(pixels([60, clear], [40, navy])), "ink");
  assert.equal(logoTone(pixels([60, clear], [40, white])), "chalk");
  assert.equal(logoTone(pixels([60, clear], [34, navy], [6, orange])), "ink", "a small colored accent does not save it");
});

test("a logo with color or its own background keeps the plain tile", () => {
  assert.equal(logoTone(pixels([60, clear], [40, orange])), "");
  assert.equal(logoTone(pixels([60, clear], [20, navy], [20, white])), "");
  assert.equal(logoTone(pixels([5, clear], [95, navy])), "");
  assert.equal(logoTone(pixels([100, clear])), "");
  assert.equal(logoTone([]), "");
});
