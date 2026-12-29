/* Layered, procedurally drawn pixel art. Static scenery is rasterized on resize. */
const view = document.getElementById('view'),
  c = view.getContext('2d', { alpha: false });
const terrain = document.createElement('canvas'),
  g = terrain.getContext('2d', { alpha: false });
let W,
  H,
  baseScale,
  scale,
  deck,
  radar,
  lights = [],
  stars = [],
  seed,
  painted = 0,
  life = 0,
  was = '',
  px = 1;
const tau = Math.PI * 2,
  rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(rnd() * a.length)];
function box(k, x, y, w, h, f) {
  k.fillStyle = f;
  k.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function line(k, x, y, u, v, f, w = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - y))));
  k.fillStyle = f;
  for (let i = 0; i <= n; i++)
    k.fillRect(Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), w, w);
}
function glow(k, x, y, r, f) {
  let grd = k.createRadialGradient(x, y, 0, x, y, r);
  grd.addColorStop(0, f);
  grd.addColorStop(1, 'transparent');
  k.fillStyle = grd;
  k.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function gradient(stops) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  for (const [t, color] of stops) grad.addColorStop(t, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}
function spark(k, x, y, col, n = 1) {
  box(k, x - n, y, 2 * n + 1, 1, col);
  box(k, x, y - n, 1, 2 * n + 1, col);
}
function planet(cx, cy, r) {
  glow(g, cx, cy, r * 2.05, '#dd7ab84a');
  // Color bands and a terminator on a ringed planet.
  const cols = [
    '#ffe6b8',
    '#ffc794',
    '#ffb58f',
    '#f79885',
    '#e78083',
    '#ca6981',
    '#9a527e',
    '#714377',
    '#533a73',
    '#3e3266',
    '#302a58'
  ];
  const p = 0.33,
    co = Math.cos(p),
    si = Math.sin(p);
  for (let j = -Math.ceil(r * 1.4); j <= r * 1.4; j++)
    for (let i = -Math.ceil(2.25 * r); i <= 2.25 * r; i++) {
      let x = i / r,
        y = j / r,
        d = x * x + y * y,
        u = x * co - y * si,
        v = x * si + y * co,
        z = Math.sqrt(Math.max(0, 1 - d));
      let rt = Math.hypot(u, v / 0.142);
      let col = null;
      if (d < 1) {
        let band = v + 0.038 * Math.sin(u * 4 + 0.8) + 0.03 * z;
        let e = 4.25 - 3.7 * x + 3.7 * y + 0.72 * Math.sin(band * 15) + 0.17 * Math.cos(band * 52) + rnd() * 0.53;
        if (band < -0.56) e -= 0.65;
        if ((band > -0.38 && band < -0.31) || (band > 0.03 && band < 0.086)) e -= 0.92;
        if (d > 0.92 && x - y > 0.2) e -= 1.5;
        if (v > 0.08 && v < 0.28) e += 1.3;
        col = cols[clamp(Math.floor(e), 0, 10)];
      }
      if ((d >= 1 || v > 0) && rt >= 1.27 && rt < 2.19) {
        if (rt < 1.49) col = '#b17491';
        if (rt >= 1.52 && rt < 1.88) col = rt > 1.82 ? '#ffd3a4' : '#f8a594';
        if (rt > 1.91 && rt < 2.07) col = '#db8494';
        if (rt > 2.15) col = '#c4799399';
        if (v < 0 && col && u < 0) col = '#945980';
      }
      if (col) box(g, cx + i, cy + j, 1, 1, col);
    }
}
// Profile subdivision gives each ridge its own silhouette and illuminated ledges.
function ridge(h, rough, dip, tones, salt, crags = false) {
  const pts = [];
  const jag = (a, b, c, d, amp) => {
    if (c - a < 2) {
      pts[a] = Math.round(b);
      pts[c] = Math.round(d);
      return;
    }
    const mid = (a + c) >> 1,
      mix = (b + d) * 0.5 + amp * (rnd() - 0.5);
    jag(a, b, mid, mix, amp * 0.6);
    jag(mid, mix, c, d, amp * 0.6);
  };
  let stride = Math.max(18, Math.floor(H * 0.16)),
    last = 0;
  const yAt = x => H * (h + dip * (1 - Math.min(1, Math.abs(x / W - 0.5) * 2.12)) + (rnd() - 0.5) * rough);
  let prev = yAt(0);
  while (last < W) {
    const nx = Math.min(W, last + Math.floor(stride * (0.3 + rnd() * 1.25))),
      ny = yAt(nx);
    jag(last, prev, nx, ny, rough * H * 0.56);
    prev = ny;
    last = nx;
  }
  for (let x = 0; x < W; x++) {
    const y = pts[x],
      orient = x < W * 0.5 ? 1 : -1;
    const run = pts[clamp(x + orient * 6, 0, W - 1)] - pts[clamp(x - orient * 3, 0, W - 1)];
    const lit = run > 0,
      c1 = lit ? tones[1] : tones[0];
    box(g, x, y, 1, H - y, tones[0]);
    let len = lit ? Math.min(H * 0.13, run * 1.25 + 2 + rnd() * salt) : rnd() * salt * 0.4;
    box(g, x, y, 1, len, c1);
    if (len > 2 || rnd() < 0.12) box(g, x, y, 1, Math.max(1, len * (0.06 + 0.22 * rnd())), tones[2]);
    if (lit && run > 3) {
      const dep = Math.floor(len * (1.12 + rnd() * 0.43));
      for (let j = 1; j < dep; j++)
        if (rnd() > 0.48) box(g, x - orient * (j >> 1), y + j, 1, 1, pick([tones[1], tones[1], tones[0]]));
    }
    if (crags) {
      for (let j = 1; j < 5; j++) {
        let i = Math.floor(rnd() ** 2 * (H - y));
        box(g, x, y + i, rnd() * 4 + 1, 1, rnd() < 0.34 ? tones[1] : tones[0]);
      }
    }
  }
  return pts;
}
function relay(x, y, h) {
  const ink = '#151731',
    steel = '#504367',
    lit = '#ffa477';
  x = Math.round(x);
  y = Math.round(y);
  h = Math.round(h);
  const w = Math.ceil(h * 0.078),
    peak = y - h;
  line(g, x - w, y, x - 1, peak + 5, ink, 2);
  line(g, x + w, y, x + 1, peak + 5, ink, 2);
  for (let j = 0; j < h - 9; j += 7) {
    const q = Math.max(1, Math.round(w * (1 - j / h)));
    line(g, x - q, y - j, x + q, y - j - 7, ink);
    line(g, x + q, y - j, x - q, y - j - 7, ink);
    box(g, x - q, y - j, q * 2 + 2, 1, steel);
  }
  box(g, x, peak - 4, 1, h, ink);
  box(g, x - 2, peak + 5, 6, 3, ink);
  box(g, x - 1, peak + 5, 4, 1, lit);
  box(g, x - 4, peak + 13, 10, 1, ink);
  box(g, x - 4, peak + 9, 1, 4, steel);
  lights.push([x, peak - 4, '#ff5946']);
}
function base(x, y, count, ratio) {
  const palettes = ['#24203d', '#2b2447', '#332848', '#423052'];
  for (let i = 0; i < count; i++) {
    let w = Math.floor((4 + rnd() * 13) * ratio),
      h = (5 + rnd() * 11) * ratio;
    let a = x + Math.floor(i * 7 * ratio),
      b = y - h;
    box(g, a, b, w, h + 7, pick(palettes));
    box(g, a, b, w, 1, '#ad6384');
    box(g, a + 1, b - 2, w * 0.64, 2, '#28213d');
    box(g, a + w - 2, b, 2, h, '#181c38');
    if (rnd() < 0.5) box(g, a + 3, b - 6, 1, 5, '#49304a');
    for (let j = 0; j < w - 3; j += 3) box(g, a + j + 1, b + 2, 2, 1, rnd() > 0.43 ? '#ffac72' : '#996581');
    if (rnd() > 0.7) lights.push([a + 2, b - 2, '#ff7951']);
  }
}
function dish(x, y, r) {
  const ink = '#141431',
    shade = '#393157',
    light = '#925677';
  line(g, x - r * 0.44, y, x + r * 0.48, y, ink, 3);
  line(g, x - r * 0.44, y, x, y - r, ink, 2);
  line(g, x + r * 0.44, y, x, y - r, ink, 2);
  line(g, x, y, x, y - r, shade, 2);
  for (let i = -r; i <= r; i++) {
    let u = i / r,
      yy = y - r * 1.52 + i * 0.6;
    box(g, x + i, yy, 1, 2 + 0.58 * r * (1 - u * u), ink);
    box(g, x + i, yy, 1, 1, light);
    if (i % 4 === 0) line(g, x + i, yy, x, y - r, shade);
  }
  line(g, x - r * 0.6, y - r * 1.87, x + r * 0.53, y - r * 2.49, ink);
  line(g, x + r * 0.6, y - r * 1.16, x + r * 0.53, y - r * 2.49, ink);
  box(g, x + r * 0.5 - 1, y - r * 2.5, 3, 2, '#211c36');
  lights.push([x + r * 0.5, y - r * 2.5, '#ff7163']);
}
function buildScene() {
  const w = view.clientWidth,
    h = view.clientHeight;
  if (!w || !h) return;
  px = Math.max(1.3, Math.min(3.25, Math.max(h / 300, w / 730)));
  W = view.width = terrain.width = Math.round(w / px);
  H = view.height = terrain.height = Math.round(h / px);
  baseScale = scale = Math.min(H / 34, W / 32);
  deck = Math.round(H * 0.852);
  seed = 70;
  lights = [];
  stars = [];
  gradient([
    [0, '#080e25'],
    [0.22, '#101638'],
    [0.405, '#2d2960'],
    [0.545, '#73437c'],
    [0.645, '#dd7389'],
    [0.715, '#ffad83'],
    [0.81, '#f57e71'],
    [1, '#361e4d']
  ]);
  glow(g, W * 0.56, H * 0.74, H * 0.41, '#ff995442');
  for (let n = 0; n < W * H * 0.0018; n++) {
    const x = Math.floor(rnd() * W),
      y = Math.floor(rnd() * H * 0.63);
    if (y < H * 0.17 && (x < W * 0.29 || x > W * 0.71 || Math.abs(x - W * 0.5) < W * 0.14)) continue;
    const col = pick(['#acbae4', '#ffd4bc', '#676ba0', '#8c8cbf', '#5c5f88', '#c7bced']);
    if (rnd() < 0.063) {
      spark(g, x, y, col);
      stars.push([x, y, rnd() * 100]);
    } else box(g, x, y, 1, 1, col);
  }
  for (let i = 0; i < 95; i++) {
    let x = rnd() * W,
      y = H * (0.455 + rnd() * 0.258);
    box(g, x, y, rnd() * H * 0.29, 1 + rnd() * 1.3, pick(['#ffe3bd15', '#fe978d15', '#a471a51a']));
  }
  let small = W / H < 1.1;
  planet(
    Math.floor(W * (small ? 0.173 : 0.222)),
    Math.floor(H * (small ? 0.325 : 0.36)),
    Math.min(H * 0.104, W * 0.084)
  );
  ridge(0.61, 0.14, 0.065, ['#a35a80', '#cd718a', '#f99781'], 1);
  ridge(0.6, 0.185, 0.138, ['#67477f', '#895080', '#cc7186'], 2);
  ridge(0.63, 0.14, 0.125, ['#473767', '#69447b', '#a06083'], 3);
  ridge(0.673, 0.179, 0.125, ['#342d56', '#4b3a68', '#89527a'], 3, true);
  const cY = Math.round(deck - H * 0.048);
  for (let i = 0; i < Math.floor(W / 22); i++) {
    let x = rnd() * W;
    if (Math.abs(x - W / 2) < W * 0.21) continue;
    base(x, cY - 4, 3, 0.68);
  }
  for (let i = 0; i < 28; i++) {
    box(
      g,
      rnd() * W,
      cY - 2 + rnd() * H * 0.05,
      rnd() * 56 + 7,
      1,
      pick(['#a7607f', '#aa5775', '#69436a', '#84517f'])
    );
  }
  box(g, 0, deck, W, H - deck, '#121329');
  let rx = Math.floor(W * 0.865),
    by = deck - H * 0.028;
  base(rx - W * 0.12, by, Math.ceil(W * 0.025), 1.04);
  relay(rx + W * 0.026, by, H * 0.22);
  relay(rx + W * 0.076, by, H * 0.096);
  dish(rx - W * 0.043, by, Math.min(H * 0.064, W * 0.054));
  base(W * 0.03, by, Math.ceil(W * 0.02), 0.92);
  relay(W * 0.12, by, H * 0.123);
  for (let i = 0; i < 2; i++) {
    const x = W * (0.155 + i * 0.067),
      y = by - 10 + rnd() * 4;
    for (let u = -10; u < 11; u++) box(g, x + u, y - Math.sqrt(100 - u * u) * 0.64, 1, 21, '#1e1c36');
    box(g, x - 10, y + 1, 20, 1, '#9d6278');
    box(g, x - 3, y - 3, 5, 1, '#f59b7c');
  }
  ridge(0.768, 0.09, 0.124, ['#1c1b38', '#372951', '#7a4666'], 4, true);
  box(g, 0, deck + 1, W, H, '#19162d');
  for (let i = 0; i < W * 0.89; i++) {
    const y = deck + Math.pow(rnd(), 1.65) * (H - deck);
    box(g, rnd() * W, y, 1 + rnd() * 11, 1, pick(['#2a203f', '#3a2b49', '#100f25', '#1e1c35']));
  }
  ridge(0.845, 0.106, 0.219, ['#0b0d20', '#231e38', '#493050'], 3, true);
  for (let i = 0; i < 68; i++) {
    const x = Math.floor(rnd() * W),
      y = Math.floor(deck + 2 + rnd() * (H - deck)),
      r = Math.max(1, rnd() ** 2 * 8);
    for (let j = 0; j < r; j++) box(g, x + j, y - j, r * 2 - 1.3 * j, 1, j + 0.8 >= r ? '#493053' : '#100f25');
  }
  painted = 0;
}
function pad(x, r, t, level, good) {
  const y = deck,
    ink = '#070c1e',
    dark = '#17192e',
    face = '#3c3753',
    hot = good ? '#71ffb1' : '#ff9953';
  const w = Math.round(r * 9);
  x = Math.round(x);
  glow(c, x, y + 1, w * 1.19, good ? '#6af5af45' : '#ff7a4744');
  for (let side of [-1, 1]) {
    const j = x + side * (w - 2);
    box(c, j - 2, y + 3, 5, r * 2, ink);
    box(c, j - 3, y + r * 1.8, 7, 2, ink);
    box(c, j - 1, y - 6, 2, 6, ink);
    box(c, j - 1, y - 5, 1, 4, face);
    glow(c, j, y - 6, 8, hot + 'aa');
    box(c, j - 1, y - 7, 3, 2, hot);
    if (t % 1.1 < 0.45) box(c, j, y - 7, 1, 1, '#fffcc4');
    for (let i = 0; i < 3; i++) {
      box(c, x + side * (w * (0.24 + i * 0.245)) - 2, y + 2, 6, 1.65 * r, ink);
      box(c, x + side * (w * (0.24 + i * 0.245)) - 1, y + 3, 2, r, face);
    }
  }
  box(c, x - w, y, 2 * w + 1, Math.max(6, 1.25 * r), ink);
  box(c, x - w, y, 2 * w + 1, 2, '#e8b092');
  box(c, x - w + 1, y + 2, 2 * w - 1, 1, '#80566a');
  box(c, x - w + 2, y + 4, 2 * w - 3, 3, '#312d46');
  for (let side of [-1, 1])
    for (let i = 0; i < Math.floor((w - 12) / 6); i++)
      line(c, x + side * (w - 4 - i * 6), y + 4, x + side * (w - 6 - i * 6), y + 6, hot, 2);
  box(c, x - 10, y + 2, 21, 10, ink);
  box(c, x - 9, y + 2, 19, 9, '#2d2942');
  digit(c, x - 4, y + 4, 0, 1, '#fff0d7');
  digit(c, x + 1, y + 4, level, 1, '#fff0d7');
  for (let i = -2; i <= 2; i++) box(c, x + i * w * 0.36 - 3, y, 6, 1, '#fff9cf');
  if (!good) {
    for (let j = 0; j < 2; j++) {
      let h = y - 10 - j * 5 + Math.round(Math.sin(t * 4));
      line(c, x - 4, h - 3, x, h, hot, 2);
      line(c, x, h, x + 4, h - 3, hot, 2);
    }
  }
}
const nums = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71111', '75757', '75717'];
function digit(k, x, y, n, s, f) {
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 3; i++) if ((+nums[n][j] >> (2 - i)) & 1) box(k, x + i * s, y + j * s, s, s, f);
}
// The pixel sprite uses five units per meter. Its origin is the mass center.
function craft(ctx, tm, s) {
  const ink = '#080e23',
    shadow = '#29304b',
    gray = '#586680',
    steel = '#97a4b5',
    light = '#fff4d7',
    white = '#e1e5df',
    orange = '#ff8741',
    cyan = '#53e5ea';
  const b = (x, y, w, h, col) => box(ctx, x, y, w, h, col),
    l = (x, y, u, v, f, w) => line(ctx, x, y, u, v, f, w);
  b(-24, -3, 48, 6, ink);
  b(-22, -2, 44, 2, gray);
  b(-20, 1, 40, 1, shadow);
  for (let side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    let on = side < 0 ? s.left : s.right,
      col = side < 0 ? orange : cyan,
      shade = side < 0 ? '#bb4325' : '#1885a0';
    // Outboard thrust pods keep the plume clear of the landing struts.
    l(6, 2, 17, 9, ink, 2);
    l(7, 2, 17, 8, steel, 1);
    l(11, 2, 17, 9, ink, 2);
    l(11, 2, 18, 9, gray, 1);
    b(15, 9, 6, 2, ink);
    b(16, 9, 4, 1, steel);
    b(15, -4, 5, 1, ink);
    b(16, -3, 2, 5, shadow);
    b(16, -3, 2, 1, steel);
    b(14, 0, 1, 1, col);
    b(18, 0, 1, 1, col);
    b(9, -5, 4, 9, ink);
    b(9, -4, 3, 6, steel);
    b(9, -2, 3, 4, gray);
    b(7, 3, 4, 2, ink);
    b(8, 3, 2, 1, orange);
    ctx.translate(8, 0);
    if (on) {
      let long = 10 + Math.round(Math.sin(tm * 65) * 2 + Math.sin(tm * 38));
      glow(ctx, 16.5, 11, 13, col + 'a9');
      for (let j = 0; j < long; j++) {
        let w = Math.max(1, Math.ceil(3 - (j * 3) / long));
        b(16 - w, 7 + j, w * 2 + 1, 1, col);
        if (w > 1) b(17 - w, 7 + j, w * 2 - 1, 1, '#fff8bf');
      }
    } else if (s.phase === 'ready' || s.phase === 'count') {
      glow(ctx, 16.5, 7.5, 6, col + '79');
      b(15, 7, 3, 1, col);
      if (Math.sin(tm * 9 + side) > 0.2) b(16, 8, 1, 1, col);
    }
    b(13, 2, 7, 5, ink);
    b(14, 3, 5, 2, gray);
    b(13, 6, 7, 1, col);
    b(14, 6, 5, 1, light);
    b(13, -7, 7, 10, ink);
    b(12, -5, 9, 7, ink);
    b(14, -6, 5, 1, steel);
    b(13, -5, 7, 6, gray);
    b(13, -5, 6, 5, white);
    b(14, -5, 4, 3, light);
    b(13, -3, 7, 3, shade);
    b(13, -3, 5, 2, col);
    b(14, -3, 2, 1, light);
    b(14, 1, 5, 1, steel);
    b(20, -2, 1, 1, col);
    ctx.restore();
  }
  b(-4, -12, 8, 1, ink);
  b(5, -14, 1, 6, steel);
  b(4, -15, 3, 2, ink);
  b(5, -15, 1, 1, tm % 1 > 0.5 ? orange : light);
  b(-9, -6, 18, 10, ink);
  b(-7, -9, 14, 15, ink);
  b(-5, -11, 10, 4, ink);
  b(-8, -6, 16, 9, gray);
  b(-6, -8, 12, 13, steel);
  b(-4, -10, 8, 12, light);
  b(-7, -6, 14, 8, white);
  b(-6, -8, 12, 7, light);
  b(-6, -7, 12, 5, ink);
  b(-7, -5, 14, 3, ink);
  b(-5, -6, 10, 3, '#20486d');
  b(-6, -5, 12, 2, '#245783');
  b(-4, -6, 8, 1, cyan);
  b(-5, -5, 3, 1, '#e3ffff');
  b(-4, -4, 2, 1, '#3cbccf');
  b(0, -6, 1, 3, shadow);
  b(4, -5, 1, 1, '#81dfe9');
  b(-8, 0, 16, 2, '#d8562d');
  b(-7, 0, 12, 1, orange);
  b(-5, 2, 10, 2, gray);
  b(-3, 0, 6, 4, ink);
  b(-2, 0, 4, 3, steel);
  b(-2, 0, 3, 2, white);
  b(-1, 1, 2, 1, shadow);
  b(-7, 2, 2, 1, light);
  b(5, 2, 2, 1, light);
  b(-4, 4, 8, 1, shadow);
}
const shipLayer = document.createElement('canvas'),
  sk = shipLayer.getContext('2d');
shipLayer.width = 64;
shipLayer.height = 44;
function renderScene(s, now) {
  if (!W) return;
  if (now - painted < 30 && was === s.phase && s.phase !== 'flying') return;
  painted = now;
  const t = now * 0.001;
  scale = Math.min(baseScale, (H * 0.65) / (Math.max(19.2, s.y) + 3), (W * 0.49) / (Math.abs(s.x) + 6));
  const x = W * 0.5 + s.x * scale,
    y = deck - s.y * scale,
    goal = W * 0.5 + flightPad(s.level) * scale;
  const landed = s.phase === 'won',
    hit = s.phase === 'lost' && flightRead(s).alt < 0.05;
  if (s.phase !== was) {
    life = t;
    was = s.phase;
  }
  const age = t - life;
  c.drawImage(terrain, 0, 0);
  for (let [a, b, p] of stars) if (Math.sin(t * 2 + p) > 0.67) box(c, a, b, 1, 1, '#fff9ee');
  for (let [a, b, col] of lights)
    if (Math.sin(t * 3 + a / 3) > 0.08) {
      glow(c, a, b, 4, col + '78');
      box(c, a, b, 1, 1, col);
    }
  const meteor = (t % 12) - 4;
  if (meteor > 0 && meteor < 0.87) {
    let a = W * 0.84 - H * meteor * 0.38,
      b = H * (0.18 + meteor * 0.17);
    for (let j = 0; j < 12; j++) box(c, a + j, b - j * 0.46, 1, 1, j < 3 ? '#fff2cf' : '#d9c1ef80');
  }
  pad(goal, scale, t, s.level, landed);
  if (s.phase !== 'lost' && !landed) {
    for (let j = 0; j < 16; j++) {
      const a = deck - 19 - (j + (1 - (t % 1))) * 7;
      if (a < y + scale * 3.1) break;
      box(c, goal, a, 1, 3, '#fff6c263');
    }
  }
  if (s.phase === 'ready' || s.phase === 'count') {
    for (const side of [-1, 1]) {
      let a = x + side * scale * 6.65;
      for (const i of [-1, 1]) {
        const b = y + i * scale * 2.25 - 1,
          f = side < 0 ? '#ff9f5cba' : '#69e4ebba';
        line(c, a, b, a - side * 4, b, f);
        line(c, a, b, a, b - i * 4, f);
      }
    }
  }
  const bob = s.phase === 'ready' ? Math.sin(t * 2) * 0.75 : 0;
  const sf = scale / 5;
  sk.clearRect(0, 0, 64, 44);
  sk.save();
  sk.translate(32, 18);
  craft(sk, t, s);
  sk.restore();
  c.save();
  c.beginPath();
  c.rect(0, 0, W, deck + 1);
  c.clip();
  c.translate(Math.round(x), y + bob);
  c.rotate(s.a);
  c.imageSmoothingEnabled = false;
  c.drawImage(shipLayer, -32 * sf, -18 * sf, 64 * sf, 44 * sf);
  c.restore();
  if (hit || landed) {
    for (let i = 0; i < 58; i++) {
      const ttl = (0.32 + (i % 13) * 0.054) * (hit ? 1.32 : 1),
        p = age / ttl;
      if (p > 1) continue;
      const a = i * 5.987,
        dist = Math.sin(a) * ((i % 7) + 2) * scale * 0.92 * p;
      let f = hit ? (i % 2 ? '#ffc274' : '#ff6644') : '#f8d0ab';
      c.globalAlpha = 1 - p;
      box(
        c,
        x + dist,
        deck - 4 * scale * p * (1 - p) * (hit ? 4 : 1.0) * ((i % 5) + 1) * 0.36,
        hit ? 2 : 3,
        hit ? 2 : 1,
        f
      );
    }
    c.globalAlpha = 1;
    if (hit && age < 0.55) glow(c, x, y, scale * 9 * (1 - age / 0.55), '#ff7e29dd');
  }
}
new ResizeObserver(buildScene).observe(view);
buildScene();
