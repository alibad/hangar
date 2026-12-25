// Animated cut-paper illustrations. These are editorial metaphors, never simulated UI.
const allColors = [
  "df512d 12578e",
  "1e56bd e99232",
  "8535ac f89953",
  "c8422f 326c71",
  "166955 e99435",
  "163d97 e55839",
  "1455cd f46d3e",
  "993f67 419578",
  "373838 c17048",
  "286834 f1a83c",
  "5340b8 f67340",
  "aa511b 397677",
  "5844b8 e39040",
  "176e74 e68344",
  "193f8e df5338",
  "184aa8 e99e32",
  "ac304f 6563b8",
  "de4b27 126189",
  "216059 fb9044",
  "6f358e e46443",
  "235bc5 eb5c3d",
  "276258 de7346",
  "944725 428080",
  "1951a6 db694e",
  "3a49a5 df552e",
  "99334f 278072",
  "196659 e78145",
  "265173 ea7234",
  "b6314d 374992",
  "5438af d36438",
  "156252 cf667e",
  "2456bd f85034",
  "284751 dc7639",
  "975277 237376",
  "225b45 f56b38",
];
function colors(i, e) {
  const [a, b] = allColors[i].split(" ").map((s) => "#" + s);
  return {
    a,
    b,
    paper: ["#fcf5e7", "#e9f2fa", "#f8eede", "#edfaef", "#fff1de"][(i + e) % 5],
    ink: "#151923",
    gold: "#ffcc53",
    white: "#fffdf7",
  };
}
function art(ctx, Path2D, i, e, k, t, c, word) {
  const { a, b, ink: I, gold: G, white: W, paper: P } = c,
    pi = Math.PI,
    s = Math.sin,
    co = Math.cos;
  const w = 2 * pi * t,
    y = 10 * s(w),
    n = 1 + e + k,
    rev = k % 2 ? 1 : -1;
  const circle = (x, y, r, f, l = "", width = 4) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, pi * 2);
    paint(f, l, width);
  };
  const box = (x, y, w, h, f, r = 9, l = "", sw = 4) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    paint(f, l, sw);
  };
  function paint(f, l, sw) {
    if (f) {
      ctx.fillStyle = f;
      ctx.fill();
    }
    if (l) {
      ctx.lineWidth = sw;
      ctx.strokeStyle = l;
      ctx.stroke();
    }
  }
  function path(d, f, l, sw = 4) {
    let p = new Path2D(d);
    if (f) {
      ctx.fillStyle = f;
      ctx.fill(p);
    }
    if (l) {
      ctx.strokeStyle = l;
      ctx.lineWidth = sw;
      ctx.stroke(p);
    }
  }
  const line = (x, y, x1, y1, col = I, width = 5) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x1, y1);
    paint(null, col, width);
  };
  function group(x, y, angle, fn, z = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(z, z);
    fn();
    ctx.restore();
  }
  const star = (x, y, r, f) =>
    group(x, y, w * 0.2, () => path("M0 -1 L.22 -.21 L1 0 L.22 .21 L0 1 L-.22 .21 L-1 0 L-.22 -.21 Z", f), r);
  const dot = (x, y, r, col) => circle(x, y, r, col, I, 4);
  function sprite(x, y, z = 1, angle = 0) {
    group(
      x,
      y,
      angle,
      () => {
        path("M-19 28 L-27 53 L-43 53 M15 28 L27 53 L42 53", null, I, 6);
        path("M-30 0 Q-58 -8 -55 -28 M28 0 Q53 -12 53 -33", null, I, 6);
        box(-36, -46, 72, 86, I, 33);
        circle(0, -12, 6, W);
        circle(21, -12, 6, W);
      },
      z,
    );
  }
  function sheet(x, y, angle, z = 1, active = 0) {
    group(
      x,
      y,
      angle,
      () => {
        box(-112, -125, 224, 250, W, 16, I, 5);
        box(-87, -96, 98, 16, a, 7);
        for (let j = 0; j < 4; j++) {
          const yy = -47 + 41 * j;
          box(-88, yy, 18, 18, active > j ? G : W, 4, I, 3);
          if (active > j) path("M-85 " + (yy + 5) + " l8 7 l15 -19", null, I, 4);
          line(-48, yy + 8, j % 2 ? 44 : 83, yy + 8, I, 8);
        }
      },
      z,
    );
  }
  function clock(x, y, z) {
    group(
      x,
      y,
      0,
      () => {
        box(-34, -159, 68, 28, I, 8);
        box(-15, -140, 30, 22, I, 5);
        dot(0, 0, 126, a);
        dot(0, 0, 102, W);
        for (let j = 0; j < 12; j++) group(0, 0, (j * pi) / 6, () => line(0, -91, 0, -81, I, 4));
        group(0, 0, w + ((e + k) * pi) / 2, () => line(0, 0, 0, -68, b, 10));
        line(0, 0, -38, -34, I, 10);
        circle(0, 0, 10, I);
      },
      z,
    );
  }
  function cube(x, y, z, side) {
    group(
      x,
      y,
      0,
      () => {
        path("M0 -60L65 -26L0 10L-65 -26Z", W, I);
        path("M0 10L65 -26V47L0 82Z", side, I);
        path("M0 10L-65 -26V47L0 82Z", G, I);
      },
      z,
    );
  }
  function waves(start) {
    for (let l = 0; l < 3; l++)
      for (let j = 0; j < 6; j++) {
        let x = -245 + j * 80 + 10 * s(w + l),
          yy = start + l * 26;
        path("M" + x + " " + yy + "q20 17 40 0t40 0", null, l === 1 ? I : a, 5);
      }
  }
  function pin(x, y, col, z = 1) {
    group(
      x,
      y,
      0,
      () => {
        path("M0 12 C-13 -10 -53 -43 -53 -73 A53 53 0 0 1 53 -73C53 -43 13 -10 0 12 Z", col, I, 5);
        dot(0, -72, 19, W);
      },
      z,
    );
  }
  function monitor() {
    box(-201, -137, 402, 257, W, 22, I, 6);
    box(-76, 128, 152, 15, I, 7);
    line(-200, -95, 199, -95, I, 5);
    for (let j = 0; j < 3; j++) circle(-175 + j * 23, -115, 6, [b, G, a][j]);
  }
  function mic(x, y, z) {
    group(
      x,
      y,
      0.07 * s(w),
      () => {
        path("M-94 -21V0 A94 94 0 0 0 94 0V-21M0 94V145M-62 145H62", null, I, 12);
        box(-64, -144, 128, 211, a, 64, I, 6);
        for (let j = 0; j < 4; j++) line(-62, -83 + j * 24, -13, -83 + j * 24, W, 7);
      },
      z,
    );
  }
  function play(x, y, r) {
    dot(x, y, r, a);
    group(x, y, 0, () => path("M-18 -34L36 0L-18 34Z", W), r / 61);
  }
  function type(txt, x, y, size, col) {
    ctx.font = "bold " + size + 'px "Avenir Next"';
    ctx.fillStyle = col;
    ctx.textAlign = "center";
    ctx.fillText(txt, x, y);
  }
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // A changing paper silhouette keeps the figure grounded as the story unfolds.
  ctx.save();
  ctx.globalAlpha = 0.115;
  group(0, 0, 0.16 * rev, () => {
    if ((i + e) % 3 === 0) circle(0, -5, 193, a);
    else box(-221, -156, 442, 312, a, 90);
  });
  ctx.restore();
  star(-220, -149 - y, 25, b);
  star(199, -161 + y, 17, a);
  star(232, 105 - y, 23, G);
  function label(str, x, y, max = 250, size = 62, fill = I) {
    // The label font has no arrow and prints an empty box for one, so the arrow is drawn.
    const parts = str.split("→").map((part) => part.trim()),
      gaps = parts.length - 1;
    let widths, wide;
    do {
      ctx.font = "bold " + size-- + 'px "Avenir Next", "Geeza Pro"';
      widths = parts.map((part) => ctx.measureText(part).width);
      wide = widths.reduce((sum, width) => sum + width, gaps * size * 1.36);
    } while (wide > max && size > 14);
    ctx.fillStyle = fill;
    if (!gaps) {
      ctx.textAlign = "center";
      ctx.fillText(str, x, y);
      return;
    }
    ctx.textAlign = "left";
    let at = x - wide / 2;
    parts.forEach((part, j) => {
      ctx.fillText(part, at, y);
      at += widths[j];
      if (j === gaps) return;
      const from = at + size * 0.28,
        to = at + size * 1.08,
        mid = y - size * 0.3,
        head = size * 0.25;
      line(from, mid, to, mid, fill, size * 0.12);
      line(to - head, mid - head, to, mid, fill, size * 0.12);
      line(to - head, mid + head, to, mid, fill, size * 0.12);
      at += size * 1.36;
    });
  }
  function paper(x, y, angle) {
    group(x, y, angle, () => {
      box(-154, -101, 308, 202, W, 14, I, 5);
      line(-127, -68, -65, -68, b, 7);
      line(-127, 67, 126, 67, I, 4);
    });
  }
  function note(x, y, z) {
    group(
      x,
      y,
      0.16 * s(w),
      () => {
        line(-24, 34, -24, -46, I, 8);
        line(-24, -46, 32, -57, I, 13);
        line(32, -57, 32, 23, I, 7);
        circle(-36, 35, 17, a);
        circle(20, 24, 17, b);
      },
      z,
    );
  }
  function jar(x, y, col, z = 1) {
    group(
      x,
      y,
      0,
      () => {
        box(-43, -106, 86, 44, I, 10);
        box(-65, -80, 130, 186, col, 25, I, 6);
        box(-66, -30, 132, 81, W, 8, I);
        star(0, 11, 30, G);
      },
      z,
    );
  }
  function bus() {
    group(20 * s(w), 0, 0, () => {
      box(-183, -96, 365, 174, G, 37, I, 6);
      for (let j = 0; j < 4; j++) box(-158 + j * 84, -68, 71, 70, a, 7, I);
      for (let j of [-100, 105]) {
        dot(j, 83, 41, I);
        circle(j, 83, 19, W);
        circle(j + 10 * s(w * 2), 83 + 10 * co(w * 2), 5, I);
      }
      box(143, 35, 34, 18, W, 6, I);
      line(-198, 126, 202, 126);
    });
  }
  function prop() {
    switch (i) {
      case 0:
      case 4:
      case 11:
      case 28: {
        dot(-31, 0, 142, I);
        for (let h = 2; h < 6; h++) circle(-31, 0, h * 23, null, "#555660", 3);
        circle(-31, 0, 63, a);
        circle(-31, 0, 10, W);
        group(-31, 0, w, () => {
          circle(0, 45, 9, G);
          line(-100, -21, -119, -27, W, 7);
        });
        note(136, y - 51, 1.22);
        note(156, 75 - y, 0.67);
        break;
      }
      case 1: {
        dot(123, -90, 77, G);
        for (let j = 0; j < 3; j++) circle(90 + j * 26, -71 - 38 * (j % 2), 13, "#db973d");
        for (let j of [-1, 0, 1]) line(-46, 13, -46 + 124 * j, 151, I, 11);
        group(-47, 8, -0.4 + 0.06 * s(w), () => {
          box(-148, -21, 103, 42, b, 8, I);
          box(-86, -43, 204, 86, a, 6, I);
          box(80, -58, 51, 116, G, 8, I);
          line(-55, -20, 61, -20, W, 7);
        });
        star(-157, -115 + y, 31, a);
        break;
      }
      case 2:
      case 17:
      case 29: {
        if (i === 17) {
          jar(-92, y, a, 1.14);
          jar(94, -y, a, 1.14);
          box(78, 4 - y, 23, 52, b, 6, I);
        } else {
          jar(-84, y, i === 2 ? "#245ca6" : G, 1.27);
          group(89, -22 - y, 0.46, () => {
            line(0, -42, 0, 161, I, 17);
            ctx.beginPath();
            ctx.ellipse(0, -56, 43, 67, 0, 0, 2 * pi);
            paint(b, I, 5);
            circle(1, -64, 31, W);
          });
        }
        break;
      }
      case 3:
      case 27: {
        dot(-91, -55, 97, G);
        group(15, y, 0.08 * s(w), () => {
          path("M-194 18L212 18L141 95H-106Z", a, I, 6);
          box(-85, -55, 162, 70, W, 7, I);
          box(-36, -103, 82, 44, b, 5, I);
          for (let h = 0; h < 3; h++) circle(-55 + 52 * h, -18, 10, I);
        });
        waves(97 - y);
        break;
      }
      case 5:
      case 32: {
        for (let h = 2; h >= 0; h--)
          group(24 * (h - 1), -41 * h + 37 + y, -0.09 + h * 0.12, () => {
            box(-153, -75, 306, 150, h ? b : W, 14, I, 6);
            line(79, -65, 79, 65, I, 4);
            if (!h) {
              label(i === 5 ? "ADMIT" : "REVIEW", -38, 18, 188, 42);
              label("0" + (e + 1), 115, 14, 52, 34, a);
            }
          });
        break;
      }
      case 6:
      case 23: {
        for (let j = 0; j < 3; j++)
          group(-120 + 120 * j, 0, 0, () => {
            let q = (j % 2 ? 1 : -1) * 33;
            path("M-60 " + (-96 + q) + "l120 " + -2 * q + "v222l-120 " + 2 * q + "Z", [G, W, b][j], I);
          });
        path("M-148 22Q-110 -44 -24 24T118 37", null, a, 9);
        pin(93, 25 + y, a, 0.95);
        break;
      }
      case 7:
      case 26:
      case 34: {
        clock(-10, 2 + y, 1.13);
        break;
      }
      case 8:
      case 9:
      case 21:
      case 22: {
        for (let j = 0; j < 3; j++) {
          const x = -187 + j * 127;
          box(x, -121, 119, 242, [W, a, W][j], 6, I);
          if (i === 22) {
            for (let r = 0; r < 3; r++) box(x + 13, -105 + r * 75, 93, 64, [G, b, a, W][(r + j) % 4], 7, I);
          } else if (i === 8)
            dot(x + 61, (j === e % 3 ? -46 : 46) + y, j === e % 3 ? 26 : 11, j === e % 3 ? "#ed3428" : G);
          else
            for (let r of [-1, 1]) path("M" + x + " " + r * 35 + "q50 -102 119 0", null, j === 1 ? W : b, 8);
        }
        break;
      }
      case 10:
      case 16:
        bus();
        break;
      case 12:
      case 25: {
        if (i === 25) {
          path("M-193 -62L0 -163L193 -62Z", G, I);
          for (let j = 0; j < 4; j++) box(-162 + j * 96, -54, 37, 166, W, 4, I);
          line(-196, 129, 198, 129, I, 20);
          dot(93, -36 + y, 63, a);
          type("?", 93, y - 14, 62, W);
        } else {
          circle(-63, 2, 139, W, I);
          circle(-63, 2, 97, G);
          circle(-63, 2, 60, W);
          dot(120, 7 + y, 73, b);
          dot(120, 7 + y, 51, I);
          box(184, -4 + y, 40, 26, b, 8, I);
        }
        break;
      }
      case 13:
      case 14:
      case 15:
      case 18:
      case 19:
      case 33: {
        sheet(-61, 7, -0.19, 1.02, e);
        sheet(57, y, 0.13, 1.07, 1 + e);
        if (i === 15 || i === 18) {
          circle(88, 28, 65, "#ffffffb0", I, 9);
          line(131, 74, 202, 144, I, 18);
        } else star(125, -72 + y, 49, G);
        break;
      }
      case 20:
      case 30: {
        for (let j = 0; j < 8; j++) {
          let x = -180 + (j % 4) * 93,
            yy = -109 + Math.floor(j / 4) * 111;
          box(x, yy, 86, 98, (j + e) % 3 ? W : G, 9, I);
          if (i === 20) star(x + 43, yy + 49, 32, j % 3 ? a : b);
          else label(["م", "ا", "م", "ا", "ي", "ا", "م", "ا"][j], x + 43, yy + 61, 67, 48);
        }
        break;
      }
      case 24: {
        monitor();
        play(0, 10, 75);
        group(-74, 4 + y, -0.37, () => {
          dot(0, 0, 44, G);
          line(45, 0, 201, 0, I, 21);
          line(150, 0, 150, 37, I, 18);
          line(188, 0, 188, 31, I, 18);
        });
        break;
      }
      case 31: {
        path("M-166 -72L36 -147L187 12L-27 133Z", W, I);
        cube(-55 + 70 * s(w), -29 + y, 1.14, a);
        break;
      }
    }
  }
  if (k === 1) {
    group(0, 0, 0, prop, 1.04);
    return;
  }
  if (k === 2) {
    const tag = require("./instagram-series-tags.json")[i][e];
    group(-10, -38 + y, -0.089, () => {
      paper(0, 0, 0);
      label(tag, 0, 21, 268, 66, a);
    });
    sprite(128, 98 - y, 1.24, 0.15);
    star(-156, -126 + y, 32, b);
    line(-175, 162, 191, 162, I, 4);
    return;
  }
  if (k === 3) {
    group(-92, 0, -0.06, prop, 0.64);
    group(115, -9, 0.12, () => {
      dot(0, 0, 92, W);
      path("M-39 2L-8 38L49 -36", null, a, 18);
    });
    sprite(168, 94 - y, 0.98, 0.18);
    return;
  }

  group(
    0,
    0,
    0,
    () => {
      switch (i) {
        case 0: {
          line(-180, 155, 200, 155, I, 6);
          line(175, 150, 175, -165, I, 6);
          // A gymnast balancing over the palms.
          const lean = 7 * s(w);
          line(-20, 64, -38, 150, I, 18);
          line(23, 65, 43, 150, I, 18);
          line(-40, 148, -60, 148, I, 12);
          line(43, 148, 60, 148, I, 12);
          group(0, 65, lean * 0.009, () => {
            path("M-35 8 Q-33 -32 -21 -96 L21 -96 Q28 -37 36 8Z", a, I, 5);
            line(-11, -89, -28 - lean, -232, I, 24);
            line(10, -89, 53 + lean * (k + 1), -209 + y, I, 24);
            line(-28 - lean, -232, -49 - lean, -241, a, 13);
            line(53 + lean * (k + 1), -209 + y, 73 + lean * (k + 1), -213 + y, a, 13);
          });
          dot(0, 97, 27, G);
          circle(-5, 100, 3, I);
          circle(10, 100, 3, I);
          clock(-144, -43, 0.53);
          break;
        }
        case 1:
        case 10: {
          box(-210, -135, 420, 285, W, 20, I, 6);
          box(-208, -133, 416, 60, a, 16);
          for (let j = 0; j < 5; j++) line(-150 + j * 75, -153, -150 + j * 75, -110, I, 10);
          for (let j = 0; j < 15; j++) {
            let x = -184 + (j % 5) * 75,
              yy = -48 + Math.floor(j / 5) * 61;
            box(x, yy, i === 1 ? 55 : 63, 45, j === n ? G : (j + k + e) % 4 === 0 ? b : "#e5e3e0", 7);
          }
          if (i === 1)
            group(-156 + (n % 5) * 75, -25 + Math.floor(n / 5) * 61 + y, 0, () =>
              path("M-17 0L-5 14L28 -22", null, I, 9),
            );
          else clock(140, 68 + y, 0.74);
          break;
        }
        case 2:
        case 29: {
          for (let j = -9; j <= 9; j++) {
            let h = 22 + Math.abs(87 * s((j + 5) * 0.76 + w)) * (j % 2 ? 1 : 0.55);
            line(j * 26, -h, j * 26, h, j % 2 ? a : b, 12);
          }
          if (i === 2) {
            sheet(67, 12, 0.12, 1.05, k + 1);
            mic(-95, 41 + y, 0.62);
          } else {
            circle(0, 0, 138, P);
            mic(0, 0, 1.13);
          }
          break;
        }
        case 3:
        case 23: {
          if (i === 3) {
            path("M-252 -115L-96 -133L-11 -49L54 -58L131 28L242 5L221 111L-243 111Z", a, I);
            for (let j = 0; j < 4; j++) cube(-163 + j * 70, -67 + 28 * j, 0.47, j % 2 ? a : b);
            waves(95);
            pin(108, 42 + y, G, 1.1);
            line(-159, 45, 72, 42, W, 4);
          } else {
            dot(-6, 0, 166, a);
            ctx.save();
            ctx.beginPath();
            ctx.arc(-6, 0, 165, 0, 2 * pi);
            ctx.clip();
            group(28 * s(w), 0, 0, () => {
              path(
                "M-183 -106L-78 -148L-44 -91L-69 -24L-119 -36L-139 44L-212 41Z M-37 2L53 -43L84 14L34 99L-12 155L-53 92Z M51 -156L176 -89L147 41L119 -20L44 -71Z",
                G,
              );
            });
            for (let j = -1; j <= 1; j++) line(-181, j * 76, 181, j * 76, W, 2);
            ctx.beginPath();
            ctx.ellipse(-6, 0, 94, 166, 0, 0, 2 * pi);
            ctx.strokeStyle = W;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
            pin(65, 1 + y, b, 1.2);
          }
          break;
        }
        case 4:
        case 5:
        case 14:
        case 18:
        case 24:
        case 32: {
          monitor();
          if (i === 4 || i === 18) {
            path("M-91 -35L-146 10L-91 55 M91 -35L146 10L91 55", null, a, 17);
            line(-21, 69, 21, -52, b, 14);
          } else if (i === 14 || i === 32) {
            sheet(-65, 7, -0.08, 0.64, k + 1);
            group(79, y, 0, () => {
              dot(0, 0, 55, a);
              path("M-27 0L-5 22L29 -25", null, W, 10);
            });
          } else {
            for (let j = 0; j < 3; j++) {
              box(-153, -67 + 56 * j, 306, 43, j === k % 3 ? b : a, 10, I, 4);
              circle(-129, -46 + 56 * j, 8, G);
              for (let l = 0; l < 4; l++) line(68 + l * 18, -51 + 56 * j, 68 + l * 18, -40 + 56 * j, W, 4);
            }
          }
          group(108 + 32 * s(w), 60 + y, -0.28, () =>
            path("M0 0L0 88L22 68L43 105L65 92L45 59L75 56Z", G, I, 5),
          );
          break;
        }
        case 6:
        case 13:
        case 25:
        case 33: {
          sheet(-51, 0, -0.18, 1.18, (n % 4) + 1);
          if (i === 25) {
            circle(62, 0, 91, W, I, 10);
            line(128, 67, 210, 151, I, 25);
            type("?", 62, 39, 106, a);
          } else if (i === 33) {
            sheet(63, -6, 0.16, 0.96, k + 1);
            star(136, -84 + y, 63, G);
          } else if (i === 13) {
            play(85, y, 96);
            sprite(178, 94 - y, 0.83, 0.12);
          } else {
            group(101, 34 + y, 0.15, () => {
              dot(0, 0, 90, a);
              path("M-43 -5L-9 30L47 -38", null, W, 17);
            });
            sprite(-171, 93, 0.74, -0.2);
          }
          break;
        }
        case 7:
        case 11:
        case 12: {
          if (i === 7) {
            circle(1, -30, 142, G);
            for (let j = -3; j <= 3; j++)
              group(
                0,
                114,
                j * 0.38 + s(w) * 0.04,
                () => path("M0 0 Q-96 -94 0 -227 Q96 -94 0 0Z", j % 2 ? b : a, I, 4),
                0.88,
              );
            line(-190, 131, 190, 131, I, 5);
          } else if (i === 11) {
            group(0, 0, -0.13, () => {
              for (let j = 0; j < 20; j++)
                box(-187 + (j % 5) * 75, -144 + Math.floor(j / 5) * 72, 74, 70, j % 2 ? a : W, 5, I, 3);
              pin(-150 + (n % 5) * 75, 25 + Math.floor(n / 5) * 72 + y, G, 1.05);
            });
          } else {
            for (let j = 0; j < 8; j++)
              group(0, 0, (pi / 4) * j + 0.09 * s(w), () =>
                path("M0 0L0 -165Q70 -165 116 -116Z", [a, b, G, W][(j + e) % 4], I),
              );
            dot(0, 0, 62, W);
            path("M0 30C-84 -26 -12 -48 0 -16C12 -48 84 -26 0 30Z", b);
          }
          break;
        }
        case 8: {
          group(0, 0, 0.07 * s(w), () => {
            path(
              "M-55 -144L-125 -118L-208 -33L-154 27L-112 -10L-112 152H112V-10L154 27L208 -33L125 -118L55 -144Q0 -68 -55 -144Z",
              I,
              I,
            );
            ctx.save();
            ctx.beginPath();
            ctx.arc(0, 8, 77, 0, 2 * pi);
            ctx.clip();
            circle(0, 8, 77, G);
            for (let j = 0; j < 9; j++) line(-85, -22 + j * 12, 86, 44 + j * 9, j % 2 ? a : b, 8);
            ctx.restore();
            star(54, -52, 27, W);
          });
          break;
        }
        case 9:
        case 21:
        case 22: {
          group(0, 0, -0.12, () => {
            for (let j = 0; j < 6; j++) {
              const x = -194 + (j % 3) * 132,
                yy = -133 + Math.floor(j / 3) * 136,
                selected = (k + e) % 6 === j;
              box(x, yy + (selected ? -14 + y : 0), 123, 125, selected ? G : [b, a, W][(j + e) % 3], 7, I, 4);
              for (let z = 1; z <= 4; z++)
                line(x + 15, yy + 23 * z, x + 104, yy + 23 * z - 15, i === 9 ? I : j % 3 === 2 ? a : W, 3);
            }
          });
          if (i === 9) pin(89, 73 + y, b, 0.83);
          else if (i === 21)
            group(23, 98 + y, 0.21, () => {
              box(-167, -25, 334, 50, G, 6, I);
              for (let j = 0; j <= 18; j++) line(-150 + 16 * j, -22, -150 + 16 * j, j % 3 ? -8 : 5, I, 3);
            });
          else {
            circle(51, 16 + y, 85, "#ffffff66", I, 9);
            line(110, 81 + y, 194, 154 + y, I, 23);
          }
          break;
        }
        case 15: {
          for (let j = 0; j < 5; j++) {
            const h = 57 + Math.abs(190 * s(w * 0.25 + j * 0.6 + e + k));
            box(-197 + j * 82, 125 - h, 61, h, [a, G, b, W, a][j], 10, I);
          }
          line(-227, 130, 227, 130, I);
          star(117, -98 + y, 42, G);
          break;
        }
        case 16:
        case 17:
        case 27: {
          if (i === 17) {
            mic(-61, 0, 1.2);
            sprite(102, 67 - y, 1.5, 0.13);
            star(128, -93 + y, 40, G);
          } else if (i === 27) {
            dot(3, -33, 119, G);
            path("M-182 44L192 44L126 100L-92 100Z", a, I);
            line(-22, 43, -22, -161, I, 6);
            path("M-12 17V-142L123 17Z", W, I);
            waves(99 + y);
          } else {
            monitor();
            play(0, 6 + y, 76);
            sprite(-161, 91 - y, 1.16, 0.08);
          }
          break;
        }
        case 19:
        case 30: {
          if (i === 19) {
            group(0, y, -0.06, () => {
              path("M-185 -124H185V85H-28L-119 156L-104 85H-185Z", a, I, 6);
              for (let x of [-60, 47]) {
                circle(x, 0, 36, W);
                path("M" + (x - 35) + " 0q0 -64 60 -85l9 17q-35 15 -34 50Z", W);
              }
            });
          } else {
            group(0, 0, -0.06, () => {
              for (let j = 0; j < 15; j++) {
                const x = -202 + (j % 5) * 82,
                  yy = -112 + Math.floor(j / 5) * 77,
                  sel = j === (n + Math.floor(t * 5)) % 15;
                box(x, yy, 72, 68, sel ? G : W, 10, I);
                label("ماتيرسنبلكحجدوف"[j], x + 36, yy + 46, 55, 37, sel ? I : a);
              }
            });
            star(139, -117 + y, 49, b);
          }
          break;
        }
        case 20: {
          for (let j = -1; j <= 1; j++)
            group(137 * j, 110 - 45 * (j + 1), 0, () => {
              box(-70, 0, 140, 46, a, 10, I);
              star(0, -78 + y, 39, G);
            });
          sprite(((e % 3) - 1) * 125, -76 - 34 * Math.abs(s(w)), 1.1, 0.09);
          break;
        }
        case 26:
        case 28:
        case 34: {
          if (i === 34) {
            group(0, -47 - Math.abs(y) * 5, 0.03 * s(w), () => {
              line(-220, 0, 220, 0, I, 14);
              for (let d of [-1, 1]) {
                box(d * 124 - 28, -84, 56, 168, a, 16, I);
                box(d * 178 - 19, -61, 38, 122, G, 11, I);
              }
            });
            sprite(0, 60, 1.48);
          } else if (i === 28) {
            monitor();
            play(-68, 7, 65);
            clock(110, 53 + y, 0.82);
          } else {
            clock(0, 0, 1.13);
            sprite(152, 74 + y, 1.03, 0.17);
          }
          break;
        }
        case 31: {
          group(0, 0, w * 0.25 + 0.4 * e, () => {
            cube(-67, 0, 1.23, a);
            cube(65, 0, 1.23, b);
            cube(0, -96, 1.15, a);
          });
          break;
        }
      }
    },
    0.94,
  );
}
module.exports = { art, colors };
