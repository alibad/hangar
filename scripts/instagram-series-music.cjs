// Original four-phrase instrumental. Every episode shares a key with its series.
module.exports = function score(i, e, length) {
  const rate = 48000,
    N = rate * length,
    buf = new Float32Array(N),
    beat = length / 32,
    pi = Math.PI;
  const note = (m, pos, beats, g, kind) => {
    let start = Math.floor(pos * rate * beat),
      size = Math.min(Math.floor(beats * beat * rate), N - start);
    const a = (2 * pi * 440 * 2 ** ((m - 69) / 12)) / rate;
    for (let j = 0; j < size; j++) {
      const q = j / size,
        u = j / rate,
        p = a * j;
      let amp = Math.min(1, u * 120, 15 * (1 - q)),
        x =
          kind === 1
            ? Math.sin(p) + 0.19 * Math.sin(p * 2.002)
            : kind === 2
              ? Math.sin(p + 0.25 * Math.sin(1.5 * p)) + 0.19 * Math.sin(3 * p)
              : Math.sin(p) + 0.3 * Math.sin(p * 2.001) + 0.09 * Math.sin(4 * p);
      buf[start + j] += g * x * amp * Math.exp(-q * (kind === 1 ? 2.4 : 4.8));
    }
  };
  const scale = [0, 2, 4, 7, 9],
    key = 45 + [0, 2, 4, 5, 7, 9, 3][i % 7],
    roots = [
      [0, 5, 9, 7],
      [9, 5, 0, 7],
      [5, 7, 9, 0],
      [0, 9, 5, 0],
    ][(i + e) % 4];
  for (let j = 0; j < 4; j++) {
    const r = roots[j],
      o = j * 8;
    note(key + r - 12, o, 7.9, 0.24, 1);
    for (const [v, off] of [0, 7, r === 9 ? 15 : 16, 21].entries())
      note(key + r + off, o + v * 0.069, 6, 0.103, 1);
    const steps = [0, 1.5, 2, 3.5, 4, 5, 6.5];
    steps.forEach((k, x) => {
      if ((x + i + e + j) % 5 === 2) return;
      let d = (i * 3 + e + 2 * x + Math.floor(x / 2) + j * 3) % 5;
      note(key + 12 + scale[d] + ((x + e) % 4 === 1 ? 12 : 0), o + k, 2.55, 0.135, 2);
    });
    for (let d of [0, 2, 4, 6]) {
      const from = Math.round((o + d) * beat * rate);
      for (let z = 0; z < 9200; z++) {
        let t = z / rate;
        buf[from + z] += 0.21 * Math.sin(2 * pi * 54 * t + 3.3 * (1 - Math.exp(-t * 84))) * Math.exp(-t * 23);
      }
      if (d % 4 === 2) note(key + 36, o + d + 0.5, 1.1, 0.045, 0);
    }
  }
  const out = Buffer.alloc(2 * N);
  for (let z = 0; z < N; z++)
    out.writeInt16LE(Math.round(28500 * Math.tanh(1.32 * buf[z]) * Math.min(1, (N - z) / 24000)), 2 * z);
  return out;
};
