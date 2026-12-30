// Doe. The drawing is composed in code: her face comes from public/art/player11.webp and is
// turned to the front, the body is the sleeveless dress figure of sheet 12 recoloured and
// lengthened into a plum evening gown. Jewels and long hair are small 3D meshes.
// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
import path from 'node:path';

const W = 1536, H = 1024, U = H / 900;
const CX = 355, BX = 992, SHIFT = 46;      // body centres; how far the donor body moves down
const FX = CX * U, FY = 134;               // centre between the eyes on the sheet, in sheet pixels
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const Q = SHIFT - 38;
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const ramp = stops => { const c = stops.map(([t, s]) => [t, hex(s)]); return v => { let i = 0; while (i < c.length - 2 && v > c[i + 1][0]) i++; const t = clamp((v - c[i][0]) / (c[i + 1][0] - c[i][0])); return c[i][1].map((q, k) => mix(q, c[i + 1][1][k], t)); }; };
const FUR = ramp([[0, '#341b11'], [.35, '#643723'], [.65, '#824b31'], [1, '#aa7049']]);
const PLUM = ramp([[0, '#16070f'], [.3, '#301125'], [.65, '#4d1e3b'], [1, '#783c5e']]);

/* ---- the face: where each point of the upright front view sits in the portrait ---- */
const WARP = [
  // eyes
  [-35, 0, 155, 141], [-56, -3, 138, 138], [-17, 6, 170, 145], [35, 0, 231, 118], [57, -5, 254, 103], [17, 6, 207, 134],
  [-35, 9, 155, 149], [35, 9, 234, 129], [-35, -11, 152, 131], [35, -13, 226, 104],
  // brows
  [-16, -19, 160, 121], [-52, -28, 141, 111], [16, -21, 200, 104], [52, -34, 246, 80], [34, -36, 222, 80],
  // nose and mouth
  [0, 37, 181, 163], [-15, 34, 167, 163], [15, 34, 196, 156], [0, 24, 181, 152], [0, 49, 185, 175], [35, 41, 226, 159], [-32, 44, 163, 173],
  [0, 74, 200, 203], [30, 66, 232, 193], [-28, 66, 176, 193], [0, 8, 186, 138], [0, -20, 180, 115], [0, -44, 176, 86],
  // cheeks and neck
  [70, 20, 279, 130], [58, 48, 265, 165], [-60, 22, 139, 157], [34, 92, 262, 210], [32, 112, 264, 232], [-30, 112, 192, 230], [0, 112, 228, 240], [-30, 88, 191, 212],
  // hair
  [0, -100, 182, 23], [-46, -84, 134, 48], [62, -70, 245, 50], [-122, -8, 50, 150], [-108, 30, 78, 188], [-122, 66, 45, 230], [-76, 92, 100, 236], [-82, 20, 104, 155],
  [104, 0, 298, 105], [112, 42, 313, 145], [98, 78, 296, 200], [66, 96, 272, 222],
  // ears
  [146, -122, 342, 1], [-142, -122, 57, 10], [84, -40, 270, 82], [148, -72, 335, 58], [-138, -56, 66, 66], [-68, -96, 134, 40], [-88, -36, 98, 95]
];
function solve(points) { // thin plate spline, target -> source
  const n = points.length, N = n + 3, A = Array.from({ length: N }, () => new Float64Array(N + 2));
  const phi = r2 => r2 ? r2 * Math.log(r2) : 0;
  points.forEach(([u, v, x, y], i) => {
    points.forEach(([p, q], j) => { A[i][j] = phi((u - p) ** 2 + (v - q) ** 2) + (i === j ? 60 : 0); });
    [1, u, v].forEach((q, k) => { A[i][n + k] = q; A[n + k][i] = q; });
    A[i][N] = x; A[i][N + 1] = y;
  });
  for (let c = 0; c < N; c++) {
    let p = c; for (let r = c; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < N; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let k = c; k < N + 2; k++) A[r][k] -= f * A[c][k]; }
  }
  const w = A.map((r, i) => [r[N] / r[i], r[N + 1] / r[i]]);
  return (u, v) => { const o = [0, 0]; for (let k = 0; k < 2; k++) { let s = w[n][k] + w[n + 1][k] * u + w[n + 2][k] * v; for (let i = 0; i < n; i++) s += w[i][k] * phi((u - points[i][0]) ** 2 + (v - points[i][1]) ** 2); o[k] = s; } return o; };
}

/* ---- small raster helpers on Float32 planes ---- */
function sampler(data, w, h, ch) { // Catmull-Rom
  const k = t => [-.5 * t + t * t - .5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, .5 * t + 2 * t * t - 1.5 * t ** 3, -.5 * t * t + .5 * t ** 3];
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), a = k(x - X), b = k(y - Y), o = new Array(ch).fill(0);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const q = (clamp(Y + j - 1, 0, h - 1) * w + clamp(X + i - 1, 0, w - 1)) * ch, f = a[i] * b[j]; for (let c = 0; c < ch; c++) o[c] += data[q + c] * f; }
    return o;
  };
}
function spread(rgb, solid, w, h, rounds) { // grow colours of solid pixels outwards
  const seen = Uint8Array.from(solid);
  for (let n = 0; n < rounds; n++) {
    const add = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (seen[i]) continue;
      const s = [0, 0, 0]; let m = 0;
      for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (seen[j]) { m++; for (let c = 0; c < 3; c++) s[c] += rgb[j * 3 + c]; }
      if (m) add.push([i, s.map(v => v / m)]);
    }
    for (const [i, s] of add) { seen[i] = 1; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = s[c]; }
    if (!add.length) break;
  }
}
function outside(d, w, h) {
  const out = new Uint8Array(w * h), stack = [];
  const push = i => { const r = d[i * 3], g = d[i * 3 + 1], b = d[i * 3 + 2]; if (!out[i] && Math.min(r, g, b) > 190 && Math.max(r, g, b) - Math.min(r, g, b) < 14) { out[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) { const i = stack.pop(), x = i % w; if (x) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
  return out;
}
const svg = body => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '">' + body + '</svg>');

async function drawing({ sharp, root }) {
  const layer = async body => (await sharp(svg(body)).ensureAlpha().raw().toBuffer());
  const out = new Float32Array(W * H * 3).fill(218), solid = new Uint8Array(W * H);
  const over = (img, i, amount = 1) => { const a = img[i * 4 + 3] / 255 * amount; if (a > 0) for (let c = 0; c < 3; c++) out[i * 3 + c] = mix(out[i * 3 + c], img[i * 4 + c], a); };

  /* body */
  const donor = await sharp(path.join(root, 'assets/textures/incoming/12-meera-views.png')).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const away = outside(donor, W, H), rgb = Float32Array.from(donor), inner = new Uint8Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { let ok = 1; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (away[(y + j) * W + x + i]) ok = 0; inner[y * W + x] = ok; }
  spread(rgb, inner, W, H, 5);
  const color = sampler(rgb, W, H, 3), cover = sampler(Float32Array.from(away, v => 1 - v), W, H, 1);
  const kind = new Uint8Array(W * H), light = new Float32Array(W * H); // 1 fur, 2 cloth
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const front = x < W / 2, c = front ? CX : BX, dx = x / U - c, v = y / U, i = y * W + x;
    let sx = null, sy;
    const hem = 806 - 7 * (dx / 100) ** 2;
    if (v < 400 + SHIFT || (Math.abs(dx) > 165 && v < 530 + SHIFT)) { sx = dx; sy = v - SHIFT; if (Math.abs(dx) > 28 + Math.max(0, sy - 160) * 1.2 + (sy > 172 ? 400 : 0) || sy < 150) sx = null; }
    else if (v < hem) { const d = v - 400 - SHIFT; sx = dx / (1 - .27 * step(0, 340, d)); sy = 400 + 172 * (1 - Math.exp(-d / 172)); if (Math.abs(sx) > 160) sx = null; }
    else if (v > 780) { sx = dx; sy = v; }
    if (sx === null) continue;
    const X = (sx + c) * U, Y = sy * U;
    if (cover(X, Y)[0] < .5) continue;
    const [r, g, b] = color(X, Y);
    const cloth = 1 - step(.36, .52, g / Math.max(r, 1)), gold = step(.36, .43, (g - b) / Math.max(r, 1));
    let L = (.3 * r + .59 * g + .11 * b) / 255, k = cloth > .5 ? 2 : 1;
    if (v > 826 && sy === v) { k = 2; L *= .5; }
    solid[i] = 1; kind[i] = k; light[i] = k === 2 ? (L - .09) / .25 : (L - .28) / .47;
    if (!front && Math.abs(dx) < 46 && v < 455) kind[i] = 3;       // the donor's braid
    else if (Math.abs(((CX - Math.abs(dx)) - J.wrist[0]) * -.504 + (v - J.wrist[1]) * .864) < 15 && Math.abs(dx) > 165) kind[i] = 3; // and bangles
  }
  // Neckline: above it everything is fur, below it cloth.
  const neckline = (dx, front) => { const a = Math.abs(dx); return Q + (front ? 246 + 12 * Math.exp(-((a / 13) ** 2)) - 10 * Math.exp(-(((a - 30) / 20) ** 2)) + step(44, 72, a) * 22 : 262 + 14 * step(20, 70, a)); };
  const chest = (dx, v, front) => v < 300 + Q && Math.abs(dx) < 66 && v < neckline(dx, front);
  const keep = [new Float32Array(W * H), new Float32Array(W * H)], sums = keep.map(() => new Float32Array(W * H));
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = i / W | 0, front = x < W / 2, dx = x / U - (front ? CX : BX), v = y / U;
    const cleft = front && Math.abs(dx) < 16 && v > 196 + SHIFT && v < 300 + Q;
    if (kind[i] === 1 && !cleft) { keep[0][i] = light[i]; sums[0][i] = 1; }
    if (kind[i] === 2) { keep[1][i] = light[i]; sums[1][i] = 1; }
  }
  const box = (a, r) => { for (const [n, m, s, t] of [[H, W, 1, W], [W, H, W, 1]]) { const line = new Float32Array(m); for (let q = 0; q < n; q++) { let acc = 0; for (let p = -r; p < m; p++) { if (p + r < m) acc += a[q * t + (p + r) * s]; if (p - r - 1 >= 0) acc -= a[q * t + (p - r - 1) * s]; if (p >= 0) line[p] = acc; } for (let p = 0; p < m; p++) a[q * t + p * s] = line[p]; } } return a; };
  const fill = [0, 1].map(k => { const near = [Float32Array.from(keep[k]), Float32Array.from(sums[k])].map(a => box(box(a, 5), 5)), far = [Float32Array.from(keep[k]), Float32Array.from(sums[k])].map(a => box(box(a, 26), 26)); return i => near[1][i] > 600 ? near[0][i] / near[1][i] : far[1][i] > 1 ? far[0][i] / far[1][i] : .55; });
  const rnd = random(11);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!solid[i]) continue;
    const front = x < W / 2, dx = x / U - (front ? CX : BX), v = y / U;
    let k = kind[i], L = light[i];
    const up = chest(dx, v, front) || (Math.abs(dx) >= 60 && v < 268 + Q + (Math.abs(dx) - 60) * 1.1 && k !== 1);
    if (k === 1 && v < 290 + Q && Math.abs(dx) > 50 && Math.abs(dx) < 92 && L < fill[0](i) - .1) L = fill[0](i); // the donor's strap lines
    if (up) { if (k !== 1 || (front && v > 190 + SHIFT)) L = fill[0](i); k = 1; }
    else if (Math.abs(dx) < 62 && (v < 284 + Q || (v < 320 + Q && k !== 2))) { L = fill[1](i); k = 2; }
    if (k === 3) { k = v < 455 && Math.abs(dx) < 60 ? 2 : 1; L = fill[k - 1](i); }
    if (k === 1) L = L * .92 - .02; 
    kind[i] = k;
    const q = k === 1 ? FUR(L) : PLUM(L); for (let c = 0; c < 3; c++) out[i * 3 + c] = q[c];
  }
  /* fur strokes, spots, straps, folds */
  let strokes = '', spots = '', cloth = '';
  for (const c of [CX, BX]) {
    for (let n = 0; n < 6500; n++) {
      const dx = (rnd() - .5) * 520, v = 175 + rnd() * 370, a = Math.abs(dx) > 62 ? Math.sign(dx) * -.58 : dx * -.004;
      const l = 4 + rnd() * 5, t = a + (rnd() - .5) * .5, x = (dx + c) * U, y = v * U, dark = rnd() < .55;
      strokes += '<path d="M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'q' + (-Math.sin(t) * -l * .5 * -1 + rnd() * 2 - 1).toFixed(1) + ' ' + (l * .5).toFixed(1) + ' ' + (-Math.sin(t) * -l * -1).toFixed(1) + ' ' + (Math.cos(t) * l).toFixed(1) + '" stroke="' + (dark ? '#3c1a0a' : '#dc9a5c') + '" stroke-width="' + (.5 + rnd() * .5).toFixed(1) + '" stroke-opacity="' + (dark ? .2 : .16) + '" fill="none"/>';
    }
    for (const side of [-1, 1]) {
      for (const [x, y, r, q] of [[70, 226, 4.2, 20], [82, 238, 3.6, 40], [66, 244, 3, 10], [92, 256, 4, 50], [78, 260, 3.4, 30], [100, 276, 3.2, 40], [88, 283, 3.8, 45], [112, 298, 3, 40], [102, 308, 2.6, 30], [122, 322, 2.4, 30], [58, 222, 2.6, 0]])
        spots += '<ellipse cx="' + ((c + side * x) * U).toFixed(1) + '" cy="' + ((y + Q) * U).toFixed(1) + '" rx="' + (r * U * .72).toFixed(1) + '" ry="' + (r * U * .95).toFixed(1) + '" transform="rotate(' + side * q + ' ' + ((c + side * x) * U).toFixed(1) + ' ' + ((y + Q) * U).toFixed(1) + ')" fill="#ecd0b0" fill-opacity=".72"/>';
      // straps
      const p = (x, y) => ((c + side * x) * U).toFixed(1) + ' ' + ((y + Q) * U).toFixed(1), d = 'M' + p(46, c === CX ? 246 : 270) + 'Q' + p(45, 222) + ' ' + p(41, 200);
      cloth += '<path d="' + d + '" stroke="#24091a" stroke-width="8.5" fill="none"/><path d="' + d + '" stroke="#5c2147" stroke-width="6" fill="none"/><path d="' + d + '" stroke="#a5608b" stroke-width="1.6" stroke-opacity=".7" fill="none"/>';
    }
  }
  // Wrapped bodice: soft diagonal folds and a satin sash.
  const P = (x, y) => ((CX + x) * U).toFixed(1) + ' ' + ((y + Q) * U).toFixed(1);
  let folds = '';
  for (let n = 0; n < 9; n++) {
    const y = 262 + n * 12, k = n % 2;
    folds += '<path d="M' + P(-58, y - 6) + 'Q' + P(-10, y + 16) + ' ' + P(54, y + 30 + n) + '" stroke="' + (k ? '#a86592' : '#17050f') + '" stroke-width="' + (k ? 3 : 4) + '" stroke-opacity="' + (k ? .2 : .32) + '" fill="none"/>';
  }
  let edge = '';
  for (const [c, f] of [[CX, 1], [BX, 0]]) { let d = ''; for (let x = -62; x <= 62; x += 2) d += (d ? 'L' : 'M') + ((c + x) * U).toFixed(1) + ' ' + (neckline(x, f) * U).toFixed(1); edge += '<path d="' + d + '" stroke="#1c0613" stroke-opacity=".55" stroke-width="5" fill="none"/><path d="' + d + '" stroke="#a5608b" stroke-width="2.2" stroke-opacity=".75" fill="none" transform="translate(0 2.5)"/>'; }
  const soft = '<filter id="b"><feGaussianBlur stdDeviation="1.6"/></filter><filter id="s"><feGaussianBlur stdDeviation=".8"/></filter>';
  const fur = await layer(strokes), dots = await layer(soft + '<g filter="url(#s)">' + spots + '</g>'), wrap = await layer(soft + '<g filter="url(#b)">' + folds + '</g>'), trim = await layer(edge + cloth);
  for (let i = 0; i < W * H; i++) if (solid[i]) {
    if (kind[i] === 1) { over(dots, i); over(fur, i); } else if (i / W < (335 + SHIFT) * U) over(wrap, i);
    if ((i / W | 0) < 330 * U) over(trim, i);
  }

  /* head */
  const portrait = await sharp(path.join(root, 'public/art/player11.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pw = portrait.info.width, ph = portrait.info.height, face = new Float32Array(pw * ph * 3), mask = new Float32Array(pw * ph), sure = new Uint8Array(pw * ph);
  for (let i = 0; i < pw * ph; i++) { for (let c = 0; c < 3; c++) face[i * 3 + c] = portrait.data[i * 4 + c]; mask[i] = portrait.data[i * 4 + 3] / 255; }
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
    let ok = 1; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if ((mask[clamp(y + j, 0, ph - 1) * pw + clamp(x + k, 0, pw - 1)]) < .8) ok = 0;
    // The painted earring becomes a real one.
    if ((x - 283) ** 2 / 100 + (y - 160) ** 2 / 26 ** 2 < 1) ok = 0;
    sure[y * pw + x] = ok;
  }
  spread(face, sure, pw, ph, 14);
  for (let y = 134; y < 187; y++) for (let x = 273; x < 294; x++) mask[y * pw + x] = 1;
  let rim = Uint8Array.from(sure, v => 1 - v);
  for (let n = 0; n < 11; n++) { const next = Uint8Array.from(rim); for (let i = pw; i < pw * (ph - 1); i++) if (rim[i - 1] || rim[i + 1] || rim[i - pw] || rim[i + pw]) next[i] = 1; rim = next; }
  for (let y = 70; y < 215; y++) for (let x = 138; x < 272; x++) if (y > 125 || x > 172) rim[y * pw + x] = 0;
  for (let y = 20; y < 125; y++) for (let x = 95; x < 172; x++) if (x + y * .5 < 196) rim[y * pw + x] = 1;
  for (let i = 0; i < pw * ph; i++) { // rim light would smear round the sides of the solid
    const q = [0, 1, 2].map(c => face[i * 3 + c]), glow = (rim[i] ? 1 : 0) * step(.45, .75, (q[0] - q[2]) / Math.max(q[0], 1)) * step(105, 190, q[0]);
    if (glow) for (let c = 0; c < 3; c++) face[i * 3 + c] = mix(q[c], [104, 58, 34][c], glow * .75);
  }
  const look = sampler(face, pw, ph, 3), there = sampler(mask, pw, ph, 1), back = solve(WARP);
  const head = new Uint8Array(W * H);
  const lower = u => Math.abs(u) < 29 ? 122 : 92 - 36 * step(38, 125, Math.abs(u));
  for (let y = 0; y < 270; y++) for (let x = Math.floor(FX) - 200; x < FX + 200; x++) {
    const u = x - FX, v = y - FY; if (v > lower(u) || x < 0 || (u > 134 && v < -123 + .09 * (u - 134) ** 2)) continue;
    const [X, Y] = back(u, v); if (X < 0 || Y < 0 || X > pw - 1 || Y > ph - 1 || there(X, Y)[0] < .8) continue;
    const i = y * W + x, q = look(X, Y).map((p, c, a) => mix(p, .3 * a[0] + .59 * a[1] + .11 * a[2], .14)), neck = Math.abs(u) < 29 ? step(92, 114, v) : 0;
    if (neck && solid[i]) for (let c = 0; c < 3; c++) out[i * 3 + c] = mix(q[c], out[i * 3 + c], neck); else for (let c = 0; c < 3; c++) out[i * 3 + c] = q[c];
    solid[i] = 1; head[i] = 1;
  }
  { // drop loose strands thinner than a few pixels
    const grow = (a, on, r) => { for (let n = 0; n < r; n++) { const b = Uint8Array.from(a); for (let i = W; i < W * 300; i++) if (a[i] !== on && (a[i - 1] === on || a[i + 1] === on || a[i - W] === on || a[i + W] === on)) b[i] = on; a = b; } return a; };
    const kept = grow(grow(head, 0, 3), 1, 4);
    for (let i = 0; i < W * 300; i++) if (head[i] && !kept[i]) { head[i] = 0; if (!kind[i]) solid[i] = 0; }
  }
  { // close pinholes between loose strands
    const open = new Uint8Array(W * H), stack = [0]; open[0] = 1;
    while (stack.length) { const i = stack.pop(), x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * 300 && !open[j] && !head[j]) { open[j] = 1; stack.push(j); } }
    for (let i = 0; i < W * 230; i++) if (!open[i] && !head[i] && i % W < W / 2 && !solid[i]) { head[i] = solid[i] = 1; for (let c = 0; c < 3; c++) out[i * 3 + c] = [43, 22, 15][c]; }
  }
  /* back of the head */
  let hair = '', strands = random(5);
  const bx = BX * U, shades = ['#1f0f0b', '#2b160f', '#3a2017', '#4a2a1c', '#5d3623', '#6e4129', '#8a5630'];
  for (let n = 0; n < 1300; n++) {
    const a = (strands() - .5) * 2, end = 250 + strands() * 150 * (1 - .45 * a * a), f = strands(), w = 1 + strands() * 3.4;
    const wide = 30 + 96 * Math.abs(a); let d = '';
    for (let t = 0; t <= 1.001; t += .05) {
      const y = mix(30, end, t), open = Math.sin(Math.min(1, t * 1.9) * Math.PI / 2), pinch = mix(1, .5, step(170, 262, y)) * mix(1, .7, step(280, 400, y));
      const x = bx + a * 122 * open * pinch + Math.sin(t * 11 + a * 2.2) * 10 * t;
      d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    const k = Math.min(6, Math.floor(f * f * 7));
    hair += '<path d="' + d + '" stroke="' + shades[n < 220 ? n % 3 : k] + '" stroke-width="' + (n < 220 ? 9 : w * .8).toFixed(1) + '" stroke-opacity="' + (n < 220 ? 1 : .24) + '" stroke-linecap="round" fill="none"/>';
  }
  const mane = await layer('<filter id="s"><feGaussianBlur stdDeviation=".7"/></filter><g filter="url(#s)">' + hair + '</g>');
  let tufts = '';
  for (let n = 0; n < 1500; n++) { const s = n % 2 ? 1 : -1, x = bx + s * (70 + strands() * 100), y = 5 + strands() * 110, dark = strands() < .5; tufts += '<path d="M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'l' + (s * (3 + strands() * 5)).toFixed(1) + ' ' + (-5 - strands() * 5).toFixed(1) + '" stroke="' + (dark ? '#3a1b0c' : '#b87440') + '" stroke-opacity=".2" stroke-width="1.2"/>'; }
  const down = await layer(tufts);
  for (let y = 0; y < 460; y++) for (let x = W / 2; x < W; x++) {
    const i = y * W + x, u = x - bx, j = y * W + Math.round(FX - u);
    if (head[j]) {
      solid[i] = 1;
      const v = y - FY, ear = v < -28 && (u / 104) ** 2 + ((v + 2) / 100) ** 2 > 1 && Math.abs(u) > 48;
      const base = ear ? FUR(.42 + .1 * Math.sin(u * .05)) : hex('#2b160f');
      for (let c = 0; c < 3; c++) out[i * 3 + c] = base[c];
      over(ear ? down : mane, i);
    } else if (solid[i]) over(mane, i);
  }
  const paint = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) paint[i * 3 + c] = solid[i] ? clamp(Math.round(out[i * 3 + c]), 0, 255) : 218;
  return sharp(paint, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

const J = { head: [355, 178], neck: [355, 212], shoulder: [284, 254], shoulderTop: [298, 222], armpit: [288, 310], elbow: [209, 356], wrist: [150, 457], hip: [316, 446], knee: [300, 640], ankle: [272, 812] };

function weightsAt(x, y, w) {
  const dx = Math.abs(x - CX), side = x < CX ? 'Right' : 'Left', body = (q, f) => { let s = 0; for (const n of [side + 'Arm', side + 'ForeArm']) if (w[n]) { s += w[n] * f; w[n] *= 1 - f; } if (s) w[q] = (w[q] ?? 0) + s; };
  // Hair beside the neck belongs to the head.
  const hair = y < 201 ? step(26, 38, dx) * (1 - step(196, 201, y)) : 0;
  if (hair > .001) { for (const n in w) w[n] *= 1 - hair; w.Head = (w.Head ?? 0) + hair; }
  // A long gown bends over a wide band at the hips.
  const legs = Object.keys(w).filter(n => /Leg|Foot/.test(n)), sum = legs.reduce((s, n) => s + w[n], 0), whole = sum + (w.Hips ?? 0) + (w.Spine ?? 0);
  if (sum > .001 && y < J.hip[1] + 100) { const f = Math.min(1, whole * step(J.hip[1] - 24, J.hip[1] + 100, y) / sum); for (const n of legs) w[n] *= f; w.Hips = (w.Hips ?? 0) + sum * (1 - f); }
  // The gown never follows an arm.
  if (y > 306 && dx < Math.min(150, 80 + Math.max(0, y - 345) * .55)) body(y > 400 ? 'Hips' : y > 350 ? 'Spine' : 'Spine1', step(306, 334, y));
  return w;
}
const lobes = { '-1': 0, 1: 0 }; // how far the hair sticks out where the earrings hang
function depthAt(x, y, { z, front }) {
  const dx = Math.abs(x - CX), side = x < CX ? -1 : 1;
  if (front && Math.abs(dx - 71) < 4 && y > 122 && y < 158) lobes[side] = Math.max(lobes[side], z);
  const ear = step(62, 82, dx) * (1 - step(86, 100, y));
  return ear ? z * mix(1, front ? .3 : .75, ear) : z;
}
function extras({ T, at, unit, headScale }) {
  const list = [], rnd = random(3), hu = unit * headScale;
  const tint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(i, p), i * 3); g.setAttribute('color', new T.BufferAttribute(c, 3)); return g; };
  const gem = (bone, p, r, sy = 1, detail = 0) => { let g = new T.OctahedronGeometry(r, detail); g.scale(1, sy, 1); g.rotateY(rnd() * 3); g.computeVertexNormals(); tint(g, i => { const v = [1, .74, .92, .6, .98, .82, .68, .9][(i / 3 | 0) % 8]; return [v, v, v * 1.02]; }); g.translate(p.x, p.y, p.z); list.push({ bone, geometry: g, color: '#fff6f0' }); };
  // choker
  for (let row = 0; row < 3; row++) for (let n = 0; n < 32; n++) { const a = (n + row / 2) / 32 * Math.PI * 2; gem('Neck', at(CX + Math.sin(a) * (36 + row * 2.5), 207 + row * 5 + Math.cos(a) * 3, Math.cos(a) * (36 + row * 2) + 2, false), 3 * unit); }
  gem('Neck', at(CX, 226, 43, false), 3.4 * unit); gem('Neck', at(CX, 233, 44, false), 4.8 * unit, 1.4);
  // drop earrings
  for (const s of [-1, 1]) {
    const x = CX + s * 71, z = lobes[s] + 3;
    gem('Head', at(x, 128, z), 4.4 * hu); gem('Head', at(x, 135, z), 2.6 * hu); gem('Head', at(x, 139.5, z), 1.8 * hu); gem('Head', at(x, 149, z), 5 * hu, 1.7, 1);
  }
  // bracelet
  { const e = J.elbow, w = J.wrist, l = Math.hypot(w[0] - e[0], w[1] - e[1]), d = [(w[0] - e[0]) / l, (w[1] - e[1]) / l];
    for (let row = 0; row < 2; row++) for (let n = 0; n < 16; n++) { const a = (n + row / 2) / 16 * Math.PI * 2, r = 12, m = -5 + row * 5.5; for (const s of [1, -1]) gem(s > 0 ? 'RightForeArm' : 'LeftForeArm', at(CX + s * (w[0] - CX + d[0] * m - d[1] * Math.cos(a) * r), w[1] + d[1] * m + d[0] * Math.cos(a) * r, Math.sin(a) * r, false), 2.6 * unit); } }
  // long wavy locks
  const N = 20, lock = (points, r, phase) => {
    const curve = new T.CatmullRomCurve3(points.map(p => at(...p))), g = new T.TubeGeometry(curve, N, 1, 6, false), p = g.attributes.position, n = g.attributes.normal, A = new T.Vector3(), B = new T.Vector3();
    for (let i = 0; i <= N; i++) { const t = i / N, s = r * hu * (.9 + .16 * Math.sin(t * 13 + phase)) * (1 - .92 * step(.55, 1, t)); curve.getPointAt(t, A); for (let j = 0; j <= 6; j++) { const q = i * 7 + j; B.fromBufferAttribute(n, q); p.setXYZ(q, A.x + B.x * s, A.y + B.y * s, A.z + B.z * s * .8); } }
    g.computeVertexNormals();
    tint(g, i => { const ring = i / 7 | 0, j = i % 7 % 6, v = .82 + .2 * Math.sin(j * 2.1 + phase) + .3 * Math.sin(ring * .95 + phase * 2); return [v, v * .95, v * .9]; });
    list.push({ bone: 'Head', geometry: g, color: '#54301f' });
  };
  const fall = (x, z, end, r, ph, out = 0) => lock([0, .2, .4, .6, .8, 1].map((t, i) => [x + out * t + Math.sin(i * 1.75 + ph) * 6 * Math.min(1, i), mix(158, end, t), z + Math.cos(i * 1.75 + ph) * 5]), r, ph);
  fall(CX - 88, 8, 250, 10, .4, 14); fall(CX - 74, 24, 282, 10, 1.2, -2); fall(CX - 62, 34, 270, 9, 2, 4); fall(CX - 80, -10, 264, 11, 2.9, 4);
  fall(CX + 82, 0, 262, 10, .9, 4); fall(CX + 70, -14, 278, 11, 2.2, 0); fall(CX - 62, -26, 290, 12, 4, 0); fall(CX + 50, -30, 288, 12, 1.4, 0);
  fall(CX + 22, -36, 298, 12, 5, 0); fall(CX - 24, -36, 300, 12, 3.3, 0);
  return list;
}

export default {
  scale: 1.17,
  lid: '#a4694b',
  sheet: {
    center: CX, backCenter: BX, top: 10, floor: 875, height: 1.75, headScale: 1.2, handScale: .86, hand: '#875034', split: 46,
    joints: J,
    eyes: [[CX - 35 / U, FY / U], [CX + 35 / U, FY / U]], eyeSize: [18.5, 9.5],
    depth: { torso: .72, head: .9, arm: .95, leg: .95 },
    front: [[355, (FY + 38) / U, 25, 21, 27, 1.2], [355, (FY + 34) / U, 10, 8, 8]],
    back: [[355, 110, 60, 60, 10], [355, 260, 45, 60, 8]],
    depthAt, weightsAt, extras,
  },
  drawing,
};
