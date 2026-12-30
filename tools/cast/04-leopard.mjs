// Leopard: the face comes from public/art/player4.webp, the figure under the gown from the
// Meera sheet. Everything is composed in code. Drawing coordinates below are sheet pixels
// (1536 x 1024); the sheet fields use the 900 px space, so they are divided by U.
import path from 'node:path';

const W = 1536, H = 1024, U = H / 900;
const CX = 384, BX = 1152;      // body centre line, front and back view
const EYE = 140;                // eye line
const DROP = 45;                // the donor body sits this much lower, the head is taller
const CHIN = EYE + 101;
const HEM = 952;
const u = v => +(v / U).toFixed(2);
const at = (x, y) => [u(CX + x), u(y)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;

/* ------------------------------ helpers ------------------------------ */
const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => {
  const a = Math.floor(x), b = Math.floor(y), s = step(0, 1, x - a), t = step(0, 1, y - b);
  return mix(mix(hash(a, b), hash(a + 1, b), s), mix(hash(a, b + 1), hash(a + 1, b + 1), s), t) * 2 - 1;
};
const random = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function ramp(stops, t) {
  let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [a, p] = stops[i], [b, q] = stops[i + 1], s = clamp((t - a) / (b - a));
  return [0, 1, 2].map(c => mix(p[c], q[c], s));
}
const FUR = [[.45, [92, 64, 60]], [.75, [156, 122, 108]], [1, [206, 178, 159]], [1.2, [235, 214, 194]]];
const RED = [[.3, [34, 7, 12]], [.7, [74, 14, 21]], [1, [106, 21, 28]], [1.35, [150, 43, 42]], [1.7, [204, 98, 76]]];
const SPOT = [94, 68, 66];
function blur(src, w, h, r) {
  let a = src;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(w * h), n = dx ? w : h, lines = dx ? h : w, s = dx ? 1 : w, l = dx ? w : 1;
    for (let j = 0; j < lines; j++) {
      let sum = 0; const o = j * l;
      for (let k = -r; k <= r; k++) sum += a[o + clamp(k, 0, n - 1) * s];
      for (let i = 0; i < n; i++) { b[o + i * s] = sum / (2 * r + 1); sum += a[o + clamp(i + r + 1, 0, n - 1) * s] - a[o + clamp(i - r, 0, n - 1) * s]; }
    }
    a = b;
  }
  return a;
}
// Thin plate spline through [from, to] pairs.
function spline(pairs) {
  const n = pairs.length, m = n + 3, k = d => d ? d * Math.log(d) : 0;
  const A = Array.from({ length: m }, () => new Float64Array(m + 2));
  pairs.forEach(([p, q], i) => {
    pairs.forEach(([r], j) => { A[i][j] = k((p[0] - r[0]) ** 2 + (p[1] - r[1]) ** 2) + (i === j ? 40 : 0); });
    [1, p[0], p[1]].forEach((v, j) => { A[i][n + j] = v; A[n + j][i] = v; });
    A[i][m] = q[0]; A[i][m + 1] = q[1];
  });
  for (let c = 0; c < m; c++) {
    let b = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
    [A[c], A[b]] = [A[b], A[c]];
    for (let r = 0; r < m; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let j = c; j < m + 2; j++) A[r][j] -= f * A[c][j]; }
  }
  const w = A.map((r, i) => [r[m] / r[i], r[m + 1] / r[i]]);
  return (x, y) => [0, 1].map(c => pairs.reduce((s, [p], i) => s + w[i][c] * k((x - p[0]) ** 2 + (y - p[1]) ** 2), w[n][c] + w[n + 1][c] * x + w[n + 2][c] * y));
}

/* -------------------------------- head ------------------------------- */
const WIDE = 1.1;
// The portrait is tilted and turned. These pairs [portrait px, upright front px around the
// eye line] straighten it.
const FACE = [
  [[190, 98], [-46, 0]], [[262, 115], [46, 0]], [[177, 94], [-64, -5]], [[210, 118], [-20, 11]], [[247, 125], [20, 11]], [[279, 113], [64, -5]],
  [[163, 77], [-83, -23]], [[287, 109], [81, -21]],
  [[219, 92], [-16, -21]], [[193, 65], [-42, -45]], [[172, 70], [-68, -38]], [[254, 102], [16, -21]], [[279, 88], [44, -43]], [[286, 97], [66, -36]],
  [[229, 121], [0, 19]], [[215, 143], [-18, 46]], [[246, 152], [18, 46]], [[228, 162], [0, 65]], [[232, 152], [1, 52]],
  [[226, 167], [0, 72]], [[222, 175], [0, 82]], [[200, 163], [-30, 69]], [[180, 136], [-55, 44]], [[240, 172], [20, 75]], [[256, 163], [44, 60]],
  [[215, 191], [-5, 101]], [[190, 179], [-34, 90]], [[229, 188], [14, 98]], [[235, 181], [27, 90]], [[240, 176], [37, 82]],
  [[93, 103], [-112, 6]], [[104, 130], [-110, 42]], [[135, 155], [-88, 71]], [[165, 158], [-58, 82]],
  [[305, 120], [108, 8]], [[300, 140], [100, 36]], [[287, 158], [80, 62]], [[268, 167], [57, 76]],
  [[225, 15], [0, -101]], [[180, 22], [-52, -90]], [[255, 30], [42, -92]],
  [[128, 4], [-90, -124]], [[111, 30], [-111, -97]], [[165, 45], [-68, -65]], [[120, 72], [-100, -42]],
  [[315, 43], [92, -122]], [[273, 47], [58, -86]], [[283, 65], [68, -65]], [[295, 98], [98, -40]], [[316, 65], [111, -95]],
];
// Everything under this line of the portrait is neck, shoulder or earring.
const JAW = [[60, -20], [340, -20], [340, 100], [320, 142], [303, 144], [288, 159], [270, 167], [250, 172], [238, 180], [229, 189], [215, 192], [203, 188], [186, 177], [166, 160], [151, 151], [140, 157], [128, 153], [105, 134], [60, 110]];
const inPoly = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if ((b > y) !== (q > y) && x < (p - a) * (y - b) / (q - b) + a) c = !c; } return c; };

// Right of this line the head repeats its left side: eye, cheek and ruff.
const farEdge = y => y < -40 ? mix(70, 9, step(-62, -48, y)) : y < 60 ? mix(9, 62, step(17, 46, y)) : mix(62, 36, step(66, 80, y));
const CROWN = y => 124 * Math.max(0, 1 - Math.abs(y / 104) ** 1.75) ** .58; // half width of the skull; the ears are real geometry

async function head(sharp, root) {
  const { data, info } = await sharp(path.join(root, 'public/art/player4.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, art = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = inPoly(JAW, i % w, Math.floor(i / w)) ? data[i * 4 + 3] / 255 : 0;
    for (let c = 0; c < 3; c++) art[i * 4 + c] = data[i * 4 + c] * a;
    art[i * 4 + 3] = a;
  }
  // The earrings become real geometry: clone fur over the painted ones.
  for (const [x0, y0, rx, ry, dx, dy] of [[141, 147, 10, 13, -15, -5], [267, 160, 9, 10, 13, -7]]) {
    const from = art.slice();
    for (let y = y0 - ry; y <= y0 + ry; y++) for (let x = x0 - rx; x <= x0 + rx; x++) {
      const t = 1 - step(.7, 1, Math.hypot((x - x0) / rx, (y - y0) / ry)), i = (y * w + x) * 4, j = ((y + dy) * w + x + dx) * 4;
      if (from[i + 3] > .5 && from[j + 3] > .5) for (let c = 0; c < 4; c++) art[i + c] = mix(from[i + c], from[j + c], t);
    }
  }
  const cubic = t => { t = Math.abs(t); return t < 1 ? 1.5 * t ** 3 - 2.5 * t * t + 1 : t < 2 ? -.5 * t ** 3 + 2.5 * t * t - 4 * t + 2 : 0; };
  const sample = (x, y) => {
    const a = Math.floor(x), b = Math.floor(y), o = [0, 0, 0, 0];
    for (let j = -1; j < 3; j++) for (let i = -1; i < 3; i++) {
      const X = a + i, Y = b + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const k = cubic(x - X) * cubic(y - Y); for (let c = 0; c < 4; c++) o[c] += art[(Y * w + X) * 4 + c] * k;
    }
    return o;
  };
  const R = 150, size = R * 2, map = spline(FACE.map(([a, [x, y]]) => [[x * WIDE, y], a]));
  const out = { R, rgb: new Float32Array(size * size * 3), a: new Float32Array(size * size), size };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = x - R, Y = y - R;
    let o = sample(...map(X, Y));
    // The far ear and cheek are foreshortened in the portrait, so they repeat the near ones.
    const far = step(-8, 8, X - farEdge(Y));
    if (X > 0 && far > 0) { const n = sample(...map(-X, Y)); o = o.map((v, c) => mix(v, n[c], far)); }
    if (Y < 0 && Math.abs(X) > CROWN(Y)) o[3] = 0;
    const i = y * size + x; out.a[i] = o[3];
    for (let c = 0; c < 3; c++) out.rgb[i * 3 + c] = o[3] > .05 ? clamp(o[c] / o[3], 0, 255) : 0;
  }
  out.a = blur(blur(out.a.map(v => v > .5 ? 1 : 0), size, size, 2), size, size, 2);
  for (let n = 0; n < 6; n++) for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) { // colour for the few pixels the smoother outline adds
    const i = y * size + x; if (out.a[i] < .3 || out.rgb[i * 3] > 0) continue;
    for (const j of [i + 1, i - 1, i - size, i + size]) if (out.rgb[j * 3] > 0) { for (let c = 0; c < 3; c++) out.rgb[i * 3 + c] = out.rgb[j * 3 + c]; break; }
  }
  // The portrait has a hot orange rim light. Calm it down to warm fur.
  for (let i = 0; i < size * size; i++) {
    const r = out.rgb[i * 3], g = out.rgb[i * 3 + 1], b = out.rgb[i * 3 + 2], y = Math.floor(i / size) - R, x = i % size - R;
    if (Math.abs(x) < 78 && y > -62 && (y < 34 || Math.abs(x) < 40)) continue;
    const hot = step(50, 120, r - b) * .85; if (!hot) continue;
    const l = (r * .4 + g * .5 + b * .1) / 185, q = ramp(FUR, clamp(l, .45, 1.1));
    [0, 1, 2].forEach(c => { out.rgb[i * 3 + c] = mix(out.rgb[i * 3 + c], q[c], hot); });
  }
  // Plain fur where the portrait's ears were, and a plain rim: spots there smear round the side.
  {
    const solid = out.a.map(v => v > .5 ? 1 : 0), deep = blur(blur(solid, size, size, 8), size, size, 8), m = blur(blur(solid, size, size, 9), size, size, 9);
    const wide = [0, 1, 2].map(c => { const v = blur(blur(solid.map((q, i) => q * out.rgb[i * 3 + c]), size, size, 9), size, size, 9); return v.map((q, i) => m[i] > .01 ? q / m[i] : 0); });
    for (let i = 0; i < size * size; i++) if (solid[i]) {
      const y = Math.floor(i / size) - R, x = i % size - R, a = Math.abs(x);
      const ear = step(60, 72, a + (y + 80) * .25) * (1 - step(-54, -38, y)), edge = 1 - step(.6, .95, deep[i]), t = Math.max(ear, edge);
      const q = ramp(FUR, .98 + noise(x / 2.2, y / 9) * .07 + noise(x / 20, y / 20) * .05 - (1 - deep[i]) * .1);
      const plain = ramp(FUR, .92);
      for (let c = 0; c < 3; c++) out.rgb[i * 3 + c] = mix(out.rgb[i * 3 + c], mix(wide[c][i], (edge > .5 ? plain : q)[c], Math.max(ear * .85, edge)), t);
    }
  }
  {
    const solid = out.a.map(v => v > .5 ? 1 : 0), ok = (x, y) => solid[Math.round(y) * size + Math.round(x)] && y - R < -46 && y - R > -98 && (Math.abs(x - R) > 58 + (y - R + 46) * .35 || y - R < -86);
    spots(out.rgb, size, size, scatter(12, [R - 110, R - 100, R + 110, R - 44], 6, [3.6, 5.6], ok).map(p => [p[0], p[1], p[2], 1.57 + (p[0] - R) * .012, false, .72]), (x, y) => solid[y * size + x], arcs(solid, size, size));
  }
  // Light sharpen.
  for (let c = 0; c < 3; c++) {
    const p = new Float32Array(size * size); for (let i = 0; i < p.length; i++) p[i] = out.rgb[i * 3 + c];
    const s = blur(p, size, size, 1);
    for (let i = 0; i < p.length; i++) if (out.a[i] > .98) out.rgb[i * 3 + c] = clamp(p[i] + (p[i] - s[i]) * .5, 0, 255);
  }
  // The coat is pale cream; the portrait light is warmer than the bar's.
  for (let i = 0; i < size * size; i++) { const o = i * 3, l = out.rgb[o] * .3 + out.rgb[o + 1] * .59 + out.rgb[o + 2] * .11, dull = Math.abs(i % size - R) < 80 && Math.floor(i / size) < R + 30 && Math.floor(i / size) > R - 20 ? .05 : .14; for (let c = 0; c < 3; c++) out.rgb[o + c] = clamp(mix(out.rgb[o + c], l, dull) * 1.03, 0, 255); }
  return out;
}

/* ------------------------------- figure ------------------------------ */
const WRIST = [-222, 492], ELBOW = [-168, 398];
const NECK = [[-46, CHIN - 40], [-46, 236], [-50, 243], [-62, 249], [-84, 253], [-84, 268], [84, 268], [84, 253], [62, 249], [50, 243], [46, 236], [46, CHIN - 40]];
const SLEEVE = [[-80, 250], [-98, 247], [-114, 252], [-127, 270], [-134, 292], [-141, 314], [-151, 337], [-124, 356], [-97, 368], [-88, 348], [-84, 330], [-60, 330]];

const folds = back => {
  const both = d => '<g>' + d + '</g><g transform="scale(-1 1)">' + d + '</g>';
  const line = (d, c, w, o) => '<path d="' + d + '" stroke="' + c + '" stroke-width="' + w + '" stroke-opacity="' + o + '" fill="none" stroke-linecap="round"/>';
  const dark = (d, w = 4, o = .5) => line(d, '#000', w, o), light = (d, w = 4, o = .4) => line(d, '#fff', w, o);
  const V = back ? 268 : 296;
  let s = both(
    // draped sleeves
    dark('M-84 262 C-98 282 -106 312 -100 360', 5, .45) + light('M-92 258 C-108 280 -118 312 -114 354', 5, .4) + dark('M-100 256 C-118 278 -128 308 -127 346', 4, .4)
    + light('M-110 258 C-124 280 -134 308 -138 338', 4, .35) + dark('M-150 340 C-134 352 -112 364 -97 367', 4, .5)
    // skirt
    + dark('M-24 432 C-34 560 -46 760 -58 950', 8, .3) + light('M-36 434 C-48 560 -64 760 -78 950', 9, .2) + dark('M-48 440 C-66 560 -92 760 -104 950', 8, .28)
    + light('M-8 436 C-12 600 -20 780 -28 950', 10, .15) + light('M-58 456 C-84 600 -108 780 -120 946', 8, .15));
  if (!back) s += dark('M58 300 C30 330 -20 356 -64 366', 5, .5) + light('M66 312 C36 340 -14 366 -60 376', 6, .34) + dark('M66 332 C40 354 -10 378 -58 388', 5, .42)
    + light('M62 350 C40 368 -10 388 -56 397', 5, .28) + dark('M58 368 C36 384 -10 398 -56 406', 4, .4) + dark('M-62 300 C-40 322 -16 338 4 344', 4, .45) + light('M-68 312 C-46 334 -24 348 -8 354', 5, .3);
  else s += both(dark('M-34 300 C-32 340 -28 380 -26 420', 3, .4)) + dark('M0 272 L0 424', 2.5, .6);
  s += dark('M-66 421 C-30 428 30 428 66 421', 5, .55) + light('M-66 414 C-30 420 30 420 66 414', 4, .25);
  return { s, V };
};

async function figure(sharp, root, back) {
  const N = 768, { data } = await sharp(path.join(root, 'assets/textures/incoming/12-meera-views.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = (x, y) => { const i = (clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)) * 3; return [data[i], data[i + 1], data[i + 2]]; };
  const solid = p => !(Math.min(...p) > 196 && Math.max(...p) - Math.min(...p) < 14);
  const alpha = new Float32Array(N * H), cloth = new Float32Array(N * H), tone = new Float32Array(N * H), shoe = new Uint8Array(N * H);
  const ax = WRIST[0] - ELBOW[0], ay = WRIST[1] - ELBOW[1], al = Math.hypot(ax, ay);
  for (let y = 180; y < H; y++) for (let x = 0; x < N; x++) {
    const X = x - CX, i = y * N + x, m = -Math.abs(X);
    // donor pixel
    let sx = 407 + X, sy = y - DROP;
    const skirt = y > 423;
    if (skirt) { const t = (y - 423) / (HEM - 423); sy = 378 + t * 258; }
    let p = null, on = false, red = false;
    const past = ((m - WRIST[0]) * ax + (y - WRIST[1]) * ay) / al, off = Math.abs((m - WRIST[0]) * ay - (y - WRIST[1]) * ax) / al;
    if (m < -150 && past > -8 && past < 46 && off < 60) {
      // forearm end, drawn as a plain tapered cylinder; the real hand starts here
      const r = mix(13.5, 13, clamp((past + 8) / 30)); on = off < r; tone[i] = 1.04 - .34 * (off / r) ** 2;
    } else if (m < -150 && past >= 46) on = false;
    else {
      if (skirt && Math.abs(X) < 60 + (y - 423) * .9) {
        const t = clamp((y - 423) / (HEM - 423)); sx = 407 + X / mix(.97, .74, t);
        const lim = HEM + 5 * Math.sin(X * .055) - (X / 140) ** 2 * 10;
        if (y < lim) { p = raw(sx, sy); on = solid(p); if (on) red = true; }
      }
      if (!on && skirt && m > -150 && y > 900) { p = raw(sx + (X < 0 ? -18 : 18), y); on = solid(p) && Math.abs(X) < 140; if (on && p[2] < 95 && y > 930 && p[0] - p[1] < 75) shoe[i] = 1; }
      if (!on && y <= 540 && (!skirt || m < -118 - (y - 423) * .6)) { sy = y - DROP; sx = 407 + X; if (sy > 204) { p = raw(sx, sy); on = solid(p) && !(skirt && p[1] < 75 && p[0] > p[1] * 2); red = false; } }
      if (on) {
        const l = p[0] * .5 + p[1] * .4 + p[2] * .1;
        if (p[1] < 75 && p[0] > p[1] * 2) red = true;
        tone[i] = shoe[i] ? l / 160 : red && p[1] < 75 ? l / 80 : l / 172;
        if (red && p[1] >= 75) tone[i] = .8;
      }
      if (!on && inPoly(NECK, X, y)) { on = true; tone[i] = 1; }
      if (inPoly(SLEEVE, m, y)) { if (!on) tone[i] = .9; on = true; red = true; }
    }
    // neckline
    if (on && y < 425 && m > -90) {
      const v = back ? 262 - 16 * Math.abs(X / 66) ** 3 : 298 - 52 * Math.abs(X / 66) ** 2.2;
      red = Math.abs(X) < 66 ? y > v : true;
    }
    alpha[i] = on ? 1 : 0; cloth[i] = on && red && !shoe[i] ? 1 : 0;
  }
  // Soft tone: folds are painted on top, so the seams of the donor dress may go.
  const wide = (v, r) => { const a = blur(blur(v.map((q, i) => q * alpha[i]), N, H, r), N, H, r), b = blur(blur(alpha, N, H, r), N, H, r); return a.map((q, i) => b[i] > .01 ? q / b[i] : 1); };
  const soft = wide(tone, 5), wash = wide(tone, 12), edge = blur(blur(cloth, N, H, 1), N, H, 1), near = blur(blur(cloth, N, H, 4), N, H, 4), rim = blur(blur(alpha, N, H, 5), N, H, 5);
  const { s } = folds(back);
  const layer = (await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + N + '" height="' + H + '"><rect width="100%" height="100%" fill="#808080"/><g transform="translate(' + CX + ' 0)">' + s + '</g></svg>')).blur(1.8).removeAlpha().raw().toBuffer());
  const rgb = new Float32Array(N * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; if (!alpha[i]) continue;
    const X = x - CX;
    const fold = (layer[i * 3] - 128) / 128, hair = noise(x / 2.2 + noise(x / 17, y / 17) * 2, y / 9) * .035 + noise(x / 30, y / 30) * .04;
    let t = y < 425 && Math.abs(X) < 90 ? mix(wash[i], 1, .5) : soft[i];
    // skin
    const under = y < 300 && Math.abs(X) < 90 ? .28 * (1 - step(CHIN - 6, CHIN + 22, y)) : 0; // shadow of the chin
    let f = ramp(FUR, clamp(t * 1.0 + hair - under - near[i] * .16 + (rim[i] - .9) * .3, .45, 1.2));
    // gown: broad light from the upper left, painted folds, a faint brocade
    const lace = (noise(x / 5, y / 5) * noise(x / 13 + 40, y / 11)) * .16;
    const c = ramp(RED, clamp(mix(t, 1, .35) + fold * .75 + lace + hair * .6 + (rim[i] - .95) * .5 + (y < 420 ? (320 - y) * .0008 : 0), .3, 1.6));
    if (shoe[i]) { const p = clamp(tone[i], .3, 1.5); f = [205 * p, 158 * p, 78 * p]; }
    const e = clamp((edge[i] - .5) * 2.2 + .5);
    for (let k = 0; k < 3; k++) rgb[i * 3 + k] = mix(f[k], c[k], shoe[i] ? 0 : e);
  }
  return { alpha, rgb, cloth, shoe };
}

// The sculpt reads the outer half of each limb by arc length. Spots drawn in the same measure stay round.
function arcs(solid, w, h) {
  const pos = new Float32Array(w * h), rim = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
    if (!solid[y * w + x]) { x++; continue; }
    const a = x; while (x < w && solid[y * w + x]) x++;
    const r = (x - a) / 2, c = a + r;
    for (let i = a; i < x; i++) {
      const e = Math.min(i + .5 - a, x - i - .5) / r, s = r * (e < .5 ? 1.547 - 2.094 * e : 1 - e);
      pos[y * w + i] = c + (i + .5 < c ? -s : s); rim[y * w + i] = step(3, 9, e * r);
    }
  }
  return { pos, rim };
}
// Dark leopard blots with a ragged edge, painted into rgb where allow(x, y) says so.
function spots(rgb, w, h, list, allow, { pos, rim }) {
  for (const [cx, cy, r, angle, ring, gain = 1] of list) {
    const ca = Math.cos(angle), sa = Math.sin(angle), seed = Math.round(cx * 7 + cy * 13), px = pos[Math.round(cy) * w + Math.round(cx)];
    for (let y = Math.floor(cy - r * 2); y < cy + r * 2; y++) for (let x = Math.floor(cx - r * 2); x < cx + r * 2; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || !allow(x, y)) continue;
      const dx = pos[y * w + x] - px, dy = y - cy, a = (dx * ca + dy * sa) / 1.25, b = (dy * ca - dx * sa) * 1.12;
      const th = Math.atan2(b, a), d = Math.hypot(a, b) / r + noise(th * 1.3 + seed, seed) * .22 + noise(x / 2.1, y / 2.6 + seed) * .16;
      let v = (1 - step(.78, 1.12, d)) * .84; if (ring) v *= .5 + .5 * step(.15, .6, d); v *= rim[y * w + x] * gain;
      const i = (y * w + x) * 3; for (let c = 0; c < 3; c++) rgb[i + c] = mix(rgb[i + c], SPOT[c] + noise(x / 2, y / 6) * 8, v);
    }
  }
}
function scatter(seed, box, gap, size, ok) {
  const r = random(seed), list = [];
  for (let n = 0; n < 6000; n++) {
    const x = mix(box[0], box[2], r()), y = mix(box[1], box[3], r()), s = mix(...size, r()), a = r() * .8 + .6;
    if (ok(x, y) && list.every(p => Math.hypot(p[0] - x, p[1] - y) > gap + (p[2] + s) * .6)) list.push([x, y, s, a, s > mix(...size, .6)]);
  }
  return list;
}

async function drawing({ sharp, root }) {
  const out = Buffer.alloc(W * H * 3, 218), face = await head(sharp, root), S = face.size, N = 768;
  const headAt = (x, y) => { const X = Math.round(x - CX + face.R), Y = Math.round(y - EYE + face.R); return X >= 0 && Y >= 0 && X < S && Y < S ? Y * S + X : -1; };
  for (const back of [false, true]) {
    const body = await figure(sharp, root, back), { rgb, alpha, cloth, shoe } = body, arc = arcs(alpha, N, H);
    const fur = (x, y) => { const i = Math.round(y) * N + Math.round(x); return alpha[i] && !cloth[i] && !shoe[i]; };
    const arm = (x, y) => fur(x, y) && Math.abs(x - CX) > 86;
    spots(rgb, N, H, scatter(back ? 91 : 17, [120, 300, 648, 560], 6, [3.4, 7], arm), fur, arc);
    spots(rgb, N, H, scatter(back ? 5 : 23, [300, 215, 470, 300], 7, [2.4, 4], (x, y) => fur(x, y) && (back || Math.abs(x - CX) > 36)), fur, arc);
    // head
    const mask = new Float32Array(N * H), hair = new Float32Array(N * H * 3);
    for (let y = 0; y < 300; y++) for (let x = 0; x < N; x++) { const j = headAt(x, y); if (j >= 0 && face.a[j] > .5) mask[y * N + x] = 1; }
    if (back) {
      const deep = blur(blur(mask, N, H, 9), N, H, 9);
      for (let y = 0; y < 300; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x; if (!mask[i]) continue;
        const X = x - CX, Y = y - EYE;
        const q = noise(x / 2 + X * Y * .0006 + noise(x / 19, y / 19) * 3, y / 12) * .07 + noise(x / 26, y / 26) * .05;
        const c = ramp(FUR, clamp(.86 + deep[i] * .14 + q * step(.6, .95, deep[i]), .45, 1.2));
        for (let k = 0; k < 3; k++) hair[i * 3 + k] = c[k];
      }
      spots(hair, N, 300, scatter(44, [CX - 124, 30, CX + 124, 240], 6.5, [3.2, 6.4], (x, y) => mask[Math.round(y) * N + Math.round(x)]).map(p => [p[0], p[1], p[2], 1.57, false]), (x, y) => mask[y * N + x], arcs(mask, N, H));
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, X = back ? BX - (x - CX) : x; if (X < 0 || X >= W) continue;
      if (!alpha[i] && !mask[i]) continue;
      const o = (y * W + X) * 3, j = mask[i] ? headAt(x, y) : -1;
      for (let c = 0; c < 3; c++) {
        let v = mask[i] ? (back ? hair[i * 3 + c] : face.rgb[j * 3 + c]) : rgb[i * 3 + c];
        out[o + c] = clamp(Math.round(v), 0, 255);
      }
      // nothing on the figure may look like the plain backdrop
      if (Math.min(out[o], out[o + 1], out[o + 2]) > 194) out[o + 2] = 180;
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

/* ------------------------------- jewels ------------------------------ */
// depthAt sees every surface point, so the pearls can be laid on the finished surface.
const surface = { front: new Map(), back: new Map() };
const cell = (x, y) => Math.round(x / 3) + ',' + Math.round(y / 3);
const depthOf = (side, x, y) => {
  let best = 0, d = 1e9;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const p = surface[side].get(cell(x + i * 3, y + j * 3)); if (p) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < d) { d = q; best = p[2]; } } }
  return best;
};

export default {
  scale: 1.17,
  lid: '#cfb0a3',
  sheet: {
    center: u(CX), backCenter: u(BX), top: u(EYE - 104), floor: 875, height: 1.7,
    headScale: 1.16, handScale: .86, hand: '#c49f8a', split: 46,
    joints: {
      head: at(0, CHIN - 8), neck: at(0, 262), shoulder: at(-100, 284), shoulderTop: at(-76, 246), armpit: at(-80, 338),
      elbow: at(...ELBOW), wrist: at(...WRIST), hip: at(-46, 500), knee: at(-62, 730), ankle: at(-84, 920),
    },
    eyes: [at(-47, EYE + 3), at(47, EYE + 3)], eyeSize: [27.5, 11.5],
    depth: { torso: .74, head: .86, arm: .95, leg: .66 },
    front: [
      [...at(0, EYE + 62), 26, 17, 24, 1.3], [...at(0, EYE + 53), 11, 9, 7], [...at(0, EYE + 24), 12, 26, 9],
      [...at(0, EYE - 30), 52, 12, 4], [...at(0, 340), 50, 36, 8],
    ],
    back: [[...at(0, EYE), 60, 55, 8]],
    // Points on the edge of the skirt may still be read as arm. Give them back to the body.
    weightsAt(x, y, w) {
      const X = Math.abs(x - u(CX)) * U, Y = y * U, arms = Object.keys(w).filter(n => /Arm/.test(n));
      if (!arms.length || Y < 372 || X > 88 + Math.max(0, Y - 423) * .6) return w;
      const rest = Object.fromEntries(Object.entries(w).filter(([n]) => !/Arm/.test(n))), sum = Object.values(rest).reduce((a, b) => a + b, 0);
      if (sum > .02) return Object.fromEntries(Object.entries(rest).map(([n, v]) => [n, v / sum]));
      const leg = step(500 - 25, 500 + 66, Y), t = clamp((493 - Y) / 45);
      return { Hips: (1 - leg) * (1 - t), Spine: (1 - leg) * t, [(x < u(CX) ? 'Right' : 'Left') + 'UpLeg']: leg };
    },
    depthAt(x, y, { z, front, leg }) {
      if (front) z *= 1 - .22 * leg * Math.exp(-(((x - u(CX)) / 20) ** 2)); // the lap dips between the thighs
      surface[front ? 'front' : 'back'].set(cell(x, y), [x, y, z]);
      return z;
    },
    extras({ T, at: place, unit, headScale }) {
      const parts = [], srgb = rgb => new T.Color().setRGB(...rgb.map(v => clamp(v / 255)), T.SRGBColorSpace);
      const pearl = (bone, x, y, z, r) => {
        const g = new T.SphereGeometry(r * unit, 6, 4), p = place(x, y, z, false);
        parts.push({ bone, geometry: g.translate(p.x, p.y, p.z), color: '#efe0cb' });
      };
      // necklace
      for (const [bone, half, top, low, r, n] of [['Neck', 47, 241, 263, 4, 12], ['Spine2', 58, 246, 276, 4.2, 14], ['Spine2', 69, 250, 290, 4.5, 16]]) {
        for (let i = 0; i < n; i++) {
          const a = (i / (n - 1) - .5) * Math.PI, X = Math.sin(a) * half, Y = mix(top, low, Math.cos(a)), [px, py] = at(X, Y);
          pearl(bone, px, py, depthOf('front', px, py) + r * .35, r);
        }
      }
      // two rows on the right wrist
      const l = Math.hypot(WRIST[0] - ELBOW[0], WRIST[1] - ELBOW[1]), ax = (WRIST[0] - ELBOW[0]) / l, ay = (WRIST[1] - ELBOW[1]) / l;
      for (const back of [6, 15]) for (let i = 0; i < 12; i++) {
        const a = (i + (back > 9 ? .5 : 0)) / 12 * Math.PI * 2, side = Math.cos(a) * 15.5, [px, py] = at(WRIST[0] - ax * back - ay * side, WRIST[1] - ay * back + ax * side);
        pearl('RightForeArm', px, py, Math.sin(a) * 14.5, 4.1);
      }
      // ears: cupped shells, fur outside, warm skin and pale hair inside
      const NU = 14, NV = 9;
      for (const s of [-1, 1]) for (const front of [true, false]) {
        const pos = [], col = [], idx = [];
        for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
          const v = Math.sin(j / NV * Math.PI / 2), q = i / NU * 2 - 1, w = 35 * Math.sqrt(1 - v ** 2.5) * mix(.84, 1, step(0, .5, v)), cup = 1 - q * q;
          const lx = q * w, ly = mix(-20, 66, v), lz = (front ? -15 : -23) * cup * step(1.02, .75, v) - v * 6 + 7 - Math.max(0, q) * 9;
          const c0 = Math.cos(.4), s0 = Math.sin(.4), X = 72 + lx * c0 + ly * s0, Y = EYE - 62 + lx * s0 - ly * c0;
          pos.push(...place(u(CX + s * X), u(Y), lz, true).toArray());
          const rim = Math.max(Math.abs(q) ** 9, step(.95, 1, v) * .45), hair = noise(q * 13 + 50, v * 3.2) * .5 + .5, k = noise(q * 24 + 9, v * 4 + 20) * 14;
          let t = front ? [0, 1, 2].map(n => mix([172, 126, 110][n], [226, 199, 177][n], clamp(step(.25, .8, hair) * .85 * (1 - step(.45, 1.05, v)) + step(.35, .8, Math.abs(q)) * .45))) : ramp(FUR, mix(1, .82, v));
          t = t.map((n, m) => mix(n, front ? [92, 62, 54][m] : [104, 74, 66][m], rim * (front ? .8 : .5)) * (front ? mix(.62, 1, step(0, .4, v)) : 1) + k);
          col.push(...srgb(t).toArray());
        }
        for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
          const a = j * (NU + 1) + i, b = a + 1, d = a + NU + 1, e = d + 1, flip = (s > 0) === front;
          idx.push(...(flip ? [a, b, d, b, e, d] : [a, d, b, b, d, e]));
        }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
        parts.push({ bone: 'Head', geometry: g });
      }
      // pearl drops
      for (const s of [-1, 1]) {
        const [px, py] = at(s * 84, EYE + 73), z = 16, k = unit * headScale;
        const p = place(px, py, z), bead = new T.SphereGeometry(3 * k, 7, 5).translate(p.x, p.y, p.z);
        const cap = new T.CylinderGeometry(1.2 * k, 3.6 * k, 6 * k, 7).translate(p.x, p.y - 5 * k, p.z);
        const drop = new T.LatheGeometry([[0, 0], [2.4, 1.2], [5, 5], [7, 10], [7.2, 13], [5.6, 16.6], [3, 18.6], [0, 19.4]].map(([r, y]) => new T.Vector2(r * k, -y * k)), 10).translate(p.x, p.y - 6 * k, p.z);
        parts.push({ bone: 'Head', geometry: bead, color: '#c8923e' }, { bone: 'Head', geometry: cap, color: '#c8923e' }, { bone: 'Head', geometry: drop, color: '#f1e3d0' });
      }
      return parts;
    },
  },
  drawing,
};
