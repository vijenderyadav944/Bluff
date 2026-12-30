// Ram. The sheet is composed in code from the card art (head, shirt, tie, lapels) and from
// two suit drawings (sleeves, jacket, trousers). Horns and beard are real geometry.
const W = 1536, H = 1024, U = H / 900, CF = 398, CB = 1138;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
// Piecewise linear lookup: [[in, out], ...], extended past both ends.
const curve = pts => v => {
  let i = 0; while (i < pts.length - 2 && v > pts[i + 1][0]) i++;
  const [a, p] = pts[i], [b, q] = pts[i + 1];
  return p + (q - p) * (v - a) / (b - a);
};
const luma = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
const inPoly = (pts, x, y) => {
  let on = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i], [c, d] = pts[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) on = !on;
  }
  return on;
};

/* head: card art pixels (p5) to sheet pixels */
const HS = .86, HY = y => y < 182 ? 161 + (y - 182) * HS : 161 + (y - 182) * 1.1, HP = y => y < 161 ? 182 + (y - 161) / HS : 182 + (y - 161) / 1.1;
const FUR = [163, 99, 60], NAVY = [43, 41, 67];
const drawn = (u, y, z) => [(CF + u * HS) / U, HY(y) / U, z * HS / U];

async function drawing({ sharp, root }) {
  const load = async (file, zoom = 1) => {
    const m = await sharp(file).metadata();
    let s = sharp(file).ensureAlpha();
    if (zoom !== 1) s = s.resize(m.width * zoom, m.height * zoom, { kernel: 'lanczos3' }).sharpen({ sigma: 1.6, m1: .6, m2: 1.4 });
    const { data, info } = await s.raw().toBuffer({ resolveWithObject: true });
    return (x, y) => { // bilinear, in source pixels
      x = clamp((x + .5) * zoom - .5, 0, info.width - 1.001); y = clamp((y + .5) * zoom - .5, 0, info.height - 1.001);
      const X = x | 0, Y = y | 0, a = x - X, b = y - Y, i = (Y * info.width + X) * 4, n = info.width * 4, o = [0, 0, 0, 0];
      for (let c = 0; c < 4; c++) o[c] = (data[i + c] * (1 - a) + data[i + 4 + c] * a) * (1 - b) + (data[i + n + c] * (1 - a) + data[i + n + 4 + c] * a) * b;
      return o;
    };
  };
  const inc = root + '/assets/textures/incoming/', art = root + '/public/art/';
  const [face, chest, foxF, foxB, legs] = await Promise.all([load(art + 'player5.webp', 2), load(art + 'relaxed5.webp', 3), load(inc + '01-fox-front.png'), load(inc + '01-fox-back.png'), load(inc + '00-raccoon-views.png')]);
  const plain = c => Math.min(c[0], c[1], c[2]) > 170 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 16;
  const tint = (c, mean, to, power = .8) => { const t = clamp((luma(c) + 4) / (mean + 4), .25, 2.4) ** power; return to.map(v => clamp(v * t, 0, 255)); };

  /* wool: stamps of real fur strokes, evened out, for the back of the head */
  const wool = new Float32Array(400 * 400 * 3);
  {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < wool.length; i++) wool[i] = FUR[i % 3];
    for (let n = 0; n < 900; n++) {
      const cx = rnd() * 400, cy = rnd() * 400, r = 15, flip = rnd() < .5 ? -1 : 1, top = rnd() < .35;
      const sx = top ? 214 + (rnd() - .5) * 26 : 166 + rnd() * 12, sy = top ? 68 + rnd() * 6 : 146 + rnd() * 26;
      let mean = 0, k = 0;
      for (let y = -12; y <= 12; y += 3) for (let x = -12; x <= 12; x += 3) { mean += luma(face(sx + x, sy + y)); k++; }
      mean /= k;
      const lift = .92 + rnd() * .16;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const X = Math.round(cx + x), Y = Math.round(cy + y); if (X < 0 || Y < 0 || X > 399 || Y > 399) continue;
        const a = 1 - step(.45, 1, Math.hypot(x, y) / r); if (!a) continue;
        const c = tint(face(sx + x * flip, sy + y), mean, FUR, .95), i = (Y * 400 + X) * 3;
        for (let q = 0; q < 3; q++) wool[i + q] = mix(wool[i + q], c[q] * lift, a);
      }
    }
  }
  const tan = c => { const l = luma(c); return [0, 1, 2].map(i => mix(l, c[i], .67) * 1.03); };
  const woolAt = (x, y) => { const i = ((((Math.round(y) % 400) + 400) % 400) * 400 + (((Math.round(x) % 400) + 400) % 400)) * 3; return [wool[i], wool[i + 1], wool[i + 2]]; };

  /* head, front. u = pixels from the face's centre line; the art is turned slightly, so straighten it */
  const eyeRow = curve([[-110, 97], [-76, 128], [-50, 166], [-20, 197], [0, 217], [20, 237], [47, 258], [66, 268]]);
  const noseRow = curve([[-100, 97], [-66, 146], [-38, 187], [-20, 206], [0, 225], [19, 242], [30, 247], [66, 270]]);
  const across = (u, y) => mix(eyeRow(u), noseRow(u), step(104, 156, y));
  const cleanL = curve([[28, 20], [38, 22], [50, 26], [58, 38], [66, 48], [75, 58], [80, 160]]), cleanR = curve([[34, 4], [38, 8], [46, 13], [52, 22], [58, 33], [66, 44], [75, 58], [80, 160]]); // free of horn
  const furLeft = (u, y) => { // clean fur, horn bases replaced by wool
    const c = face(across(u, y), y), w = (u < 0 ? cleanL : cleanR)(y);
    const t = y < 79 ? Math.max(step(w - 7, w, Math.abs(u)), step(50, 42, y) * .8) : 0;
    const lock = step(20, 6, Math.abs(u + 2)) * step(58, 36, y); // the pale forelock
    if (lock) return [...woolAt(u * .9 + 200, y * .9 + 90).map((v, i) => mix(mix(c[i], v * 1.06, t), v * [1.3, 1.34, 1.36][i], lock)), 255];
    return t ? [...woolAt(u * .9 + 200, y * .9 + 90).map((v, i) => mix(c[i], v * 1.06, t)), 255] : c;
  };
  const DOME = [[-64, 78], [-60, 60], [-50, 46], [-34, 36], [-18, 30], [-8, 29], [2, 26], [10, 30], [20, 31], [34, 36], [50, 46], [60, 60], [64, 78]];
  const headAt = (u, y) => {
    if (y < 24 || y > 226) return null;
    const e = curve([[104, 64], [120, 50], [150, 46], [172, 45], [180, 40], [195, 28], [205, 16], [228, 10]])(Math.max(y, 104)), m = step(e - 10, e, u), a = m < 1 ? furLeft(u, y) : null, b = m > 0 ? furLeft(-u, y) : null;
    const q = Math.abs(u), side = face(across(-q, y), y); // the outline follows the cleaner left side
    let on;
    if (y < 78 && inPoly(DOME, u, y)) on = true;
    else if (y < 78) on = false;
    else if (y < 118) on = q < 62 + 13 * step(84, 118, y); // the ears are geometry
    else if (y < 164) on = side[3] > 128 && across(-q, y) > 119;
    else { // neck, tucked into the shirt collar
      const w = curve([[164, 74], [172, 66], [182, 57], [200, 42], [214, 22], [222, 12], [226, 0]])(y);
      on = q < w;
    }
    if (!on) return null;
    let c = a && b ? a.map((v, i) => mix(v, b[i], m)) : a ?? b;
    const root = step(52, 60, q) * step(70, 76, y) * step(114, 106, y); // fur where the ear was
    if (root) c = [...woolAt(u * .9 + 200, y * .9 + 90).map((v, i) => mix(c[i], v, root)), 255];
    // navy or backdrop that slipped in along the outline
    if (y > 140 && q > 26) for (let k = 1; k < 12 && (c[2] > c[0] - 30 || c[3] < 250); k++) c = furLeft(-q * (1 - k * .035), y - k);
    // calm the orange stage light at the edges
    const l = luma(c), hot = step(95, 135, c[0] - c[2]) * step(38, 52, q) + (y < 62 ? step(80, 130, c[0] - c[2]) : 0);
    if (hot) { const f = FUR.map(v => v * clamp((l / 113) ** .7, .4, 1.35)); c = c.map((v, i) => i < 3 ? mix(v, f[i], .92 * clamp(hot)) : v); }
    return tan(c);
  };

  /* suit: the picture's left half of the fox suit, mirrored, with a straighter waist */
  const SX = .86, FY = y => 385 + (y - 215) / .68;
  const waist = curve([[340, 110], [380, 108], [440, 109], [500, 113]]);
  const edges = f => Array.from({ length: 900 }, (_, y) => { let u = 60; while (u < 330 && !plain(f(471 - u, y))) u++; return u; });
  const inner = (f, edge) => edge.map((e, y) => { let u = e + 2; while (u < 330 && plain(f(471 - u, y))) u++; return u; });
  const edgeF = edges(foxF), edgeB = edges(foxB), armF = inner(foxF, edgeF), armB = inner(foxB, edgeB);
  const suitAt = (f, edge, arm, u, y, mirror) => {
    const v = FY(y), row = clamp(Math.round(v), 0, 899); let q = Math.abs(u) / SX;
    const e = v > 505 && v < 806 ? edge[row] : 0;
    if (e && e < 200) {
      const t = Math.min(mix(e, waist(y) / SX, step(505, 560, v)), v > 516 ? arm[row] - 5 : 999);
      if (q < t) q *= (e - 1) / t; else if (q < arm[row]) return null;
    }
    if (v > 802 && q < 200) return null;
    const c = f(471 + (mirror ? Math.sign(u) || 1 : -1) * q, v);
    return plain(c) || (v < 470 && c[0] - c[2] > 72 && c[1] > c[2] * 1.2) ? null : c;
  };
  const cloth = (c, y) => {
    const max = Math.max(c[0], c[1], c[2]), min = Math.min(c[0], c[1], c[2]);
    if (y > 440 && max > 165 && (max - min) / max < .42) return [c[0] * .97, c[1] * .985, c[2] * 1.03]; // shirt cuff
    if (y > 440 && c[1] > c[2] * 1.25 && max > 110) return [172, 160, 146]; // the wrist, hidden inside the cuff
    return tint(c, 50, NAVY, .7);
  };
  const legAt = (centre, u, y) => {
    if (y < 484 || y > 1010 || Math.abs(u) > 185) return null;
    const c = legs(centre + u / 1.1, y);
    if (plain(c)) return null;
    return y > 925 && c[0] - c[2] > 24 ? c : tint(c, 60, NAVY, .85);
  };

  /* chest: shirt, tie, waistcoat and lapels from the card art */
  const PX = 1.7, PY = curve([[178, 97], [203, 112], [215, 120], [285, 165], [380, 207], [478, 244]]);
  const SHOULDER = curve([[0, 90], [23, 92], [28, 97], [42, 107], [57, 115], [74, 120], [90, 126]]);
  const SHIRT = [[110, 90], [111, 104], [116, 121], [142, 167], [158, 146], [164, 118], [163, 90]];
  const chestAt = (u, y) => {
    const v = PY(y), q = Math.abs(u / PX), t = u / PX, x = 137.5 + t + 5 * (1 - step(8, 24, q));
    if (v > 244 || v < SHOULDER(q)) return null;
    const n = step(156, 170, v), a = (1 - step(mix(69, 48, n), mix(75, 58, n), q)) * (1 - step(238, 244, v));
    if (a <= 0) return null;
    // The pocket square moves in a little, clear of the armhole.
    const box = t > 41 && t < 74 && v > 131 && v < 158;
    let c = chest(u > 0 && (box || v < 122 && q > 29) ? 137.5 - t : x, v), square = 0;
    if (t > 41.5 && t < 57 && v > 136 && v < 156) {
      const s = chest(185.5 + (t - 41.5) * 1.42, 155 - (155 - v) * 1.15);
      square = step(75, 125, luma(s)) * step(20, 45, s[0] - s[2]);
      if (square) return [0, 1, 2].map(i => mix(NAVY[i], s[i], square)).concat(a);
    }
    if (!inPoly(SHIRT, x, v)) {
      const k = clamp((luma(c) / 43) ** .8, .25, 1.45);
      c = c.map((n, i) => i < 3 ? mix(n, NAVY[i] * k, i < 3 && c[0] > c[2] ? 1 : .75) : n);
    }
    return [c[0], c[1], c[2], a];
  };

  const out = Buffer.alloc(W * H * 3, 218), solid = new Uint8Array(W * H);
  const put = (x, y, c) => { const i = (y * W + x) * 3; for (let k = 0; k < 3; k++) out[i + k] = clamp(Math.round(c[k]), 0, 255); solid[y * W + x] = 1; };
  const BUTTONS = [[2, 306, 6], [2, 361, 6], [2, 418, 6], [-50, 383, 6.5], [-68, 441, 6.5], [62, 388, 5.5]];
  const cuffAt = (u, y, front) => { // shirt cuff, square to the forearm
    const q = -Math.abs(u), dx = q + 285, dy = y - 481, along = -dx * .607 + dy * .795, wide = dx * .795 + dy * .607;
    if (q > -200 || along < -15) return null;
    if (front && Math.hypot(along + 6, wide - 6) < 4.5) return [196, 146, 62].map(v => v * (1.1 - Math.hypot(along + 8, wide - 4) * .06));
    const l = (.62 + .38 * step(-15, -10, along)) * (1 - .22 * (wide / 34) ** 2);
    return [220, 204, 182].map(v => v * l);
  };
  const HAND = [[-286, 492], [-250, 520]];
  const past = (u, y) => { const q = -Math.abs(u); return (q - HAND[0][0]) * -.5 + (y - HAND[0][1]) * .86 > 26 && q < -190; };
  for (let y = 0; y < H; y++) for (let x = 20; x < 768; x++) {
    const u = x - CF;
    let c = legAt(398, u, y);
    const s = y > 213 && y < 560 && !past(u, y) ? suitAt(foxF, edgeF, armF, u, y, false) : null;
    if (s) c = cuffAt(u, y, true) ?? cloth(s, y);
    const p = y > 160 && y < 480 && chestAt(u, y);
    if (p) c = p[3] >= 1 || !c ? p : c.slice(0, 3).map((v, i) => mix(v, p[i], p[3]));
    for (const [bx, by, r] of BUTTONS) {
      const d = Math.hypot(u - bx, y - by) / r;
      if (c && d < 1.3) { const l = d > 1 ? mix(.12, 1, (d - 1) / .3) : d > .72 ? 1.15 - .3 * (y - by) / r : .72 + .2 * (y - by) / r - (d < .2 ? .4 : 0); c = d > 1 ? c.map(v => v * l) : [138, 98, 58].map(v => v * l); }
    }
    const h = headAt(u / HS, HP(y));
    if (h) c = h;
    if (c) put(x, y, c);
  }

  /* back view: same outline, mirrored */
  for (let y = 0; y < H; y++) for (let x = 20; x < 768; x++) {
    if (!solid[y * W + x]) continue;
    const u = CF - x, X = CB + u; // seen from behind
    if (X < 768 || X >= W) continue;
    const p = HP(y);
    let c = null;
    const q = Math.abs(u);
    if (headAt(-u / HS, p) && y < 176 + 14 * (1 - (q / 50) ** 2)) {
      const f = woolAt(u + 200, y * 1.05 + 40), sh = 1.04 - .22 * step(35, 66, q) * (q < 72 ? 1 : .6) - .2 * step(150, 188, y);
      c = tan(f).map(v => v * sh);
    } else if (y > 560 || (y > 497 && q < 170)) for (const d of [0, -5, 5, -10, 10, -16, 16]) if (legAt(1138, u + d - 3, y) && legAt(1138, u + d + 3, y)) { c = legAt(1138, u + d, y); break; }
    if (!c) {
      let Y = y < 232 ? 232 + (232 - y) * .8 : y, s = null;
      for (let k = 0; k < 24 && !s; k++) s = suitAt(foxB, edgeB, armB, u * (1 - k * .008), Math.min(Y, 494), false);
      c = cuffAt(u, y, false) ?? (s ? cloth(s, y) : NAVY);
      if (y < 232 && q < 150) { // jacket collar and a line of shirt
        const top = 176 + 14 * (1 - (q / 50) ** 2), fold = 214 - 10 * (q / 70) ** 2;
        if (y < top + 4 && q < 52) c = [214, 196, 170].map(v => v * (.86 + .14 * step(top, top + 5, y)));
        else if (q < 74) c = c.map(v => v * (y < fold ? 1.04 - .16 * step(fold - 14, fold, y) : mix(.55, 1, step(fold, fold + 9, y))));
      }
    }
    put(X, y, c);
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

/* horns and beard */
const HORN = [[-24, 54, -4, 26], [-48, 31, -10, 27], [-84, 20, -26, 26.5], [-122, 34, -46, 25], [-149, 67, -56, 23], [-155, 106, -44, 21], [-138, 139, -18, 18], [-110, 147, 10, 14.5], [-93, 130, 26, 11], [-99, 113, 31, 7.5], [-112, 113, 30, 2.5]];
function extras({ T, at, unit, headScale }) {
  const px = HS / U * unit * headScale, parts = [];
  const shade = (hex, k = 1) => new T.Color(hex).multiplyScalar(k);
  const tube = (points, radii, steps, sides, profile, paint) => {
    const path = new T.CatmullRomCurve3(points), pos = [], col = [], index = [], middle = [];
    const frames = path.computeFrenetFrames(steps, false);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, g = path.getUtoTmapping(t) * (radii.length - 1), a = Math.min(radii.length - 2, g | 0), c = path.getPointAt(t);
      const r = mix(radii[a], radii[a + 1], g - a) * profile(i, t);
      for (let j = 0; j < sides; j++) {
        const w = j / sides * Math.PI * 2, n = frames.normals[i].clone().multiplyScalar(Math.cos(w)).addScaledVector(frames.binormals[i], Math.sin(w));
        pos.push(...c.clone().addScaledVector(n, r).toArray()); middle.push(c);
        col.push(...paint(i, t, n).toArray());
      }
      if (i) for (let j = 0; j < sides; j++) { const k = (j + 1) % sides, p = (i - 1) * sides, q = i * sides; index.push(p + j, p + k, q + j, p + k, q + k, q + j); }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geometry.setIndex(index); geometry.computeVertexNormals();
    const n = new T.Vector3().fromBufferAttribute(geometry.attributes.normal, sides * 3), o = new T.Vector3().fromBufferAttribute(geometry.attributes.position, sides * 3).sub(middle[sides * 3]);
    if (n.dot(o) < 0) { for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]; geometry.setIndex(index); geometry.computeVertexNormals(); }
    parts.push({ bone: 'Head', geometry });
  };
  for (const s of [1, -1]) {
    const rib = [.93, 1.0, 1.05, 1.02], tone = [.42, .8, 1.08, .95];
    tube(HORN.map(([u, y, z]) => at(...drawn(u * s, y, z))), HORN.map(p => p[3] * px), 76, 9,
      (i, t) => t > .95 ? 1 : rib[i % 4], (i, t, n) => shade(t > .8 ? '#927052' : '#9a7658', (t > .93 ? .8 : tone[i % 4]) * (.86 + .22 * n.y)));
  }
  // ears: a cupped leaf with a dark hollow, plus its furry back
  const LEAF = [7, 11, 14, 15, 14.5, 12.5, 9, 5, .4], pos = [], col = [], index = [], rows = LEAF.length, cols = 7;
  for (const s of [1, -1]) for (const back of [0, 1]) {
    const start = pos.length / 3;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const t = i / (rows - 1), v = j / (cols - 1) * 2 - 1, cup = (1 - v * v) * LEAF[i];
      pos.push(...at(...drawn(s * (54 + 60 * t + v * 3 * (1 - t)), 87 - 2 * Math.sin(t * 3) - 13 * t * t + v * LEAF[i], -4 - 8 * t + (back ? -.62 : -.38) * cup + 4 * v * v)).toArray());
      const hollow = (1 - v * v) * Math.min(1, 1.5 - 1.3 * t) * (.8 + .2 * Math.sin(j * 4 + i));
      col.push(...(back ? shade('#a3714d', .9 + .12 * Math.sin(j * 5 + i * 2)) : shade('#bd8a63', 1).lerp(shade('#55291d'), Math.min(1, hollow * 1.05))).toArray());
      if (i && j) { const p = start + (i - 1) * cols + j - 1, q = p + cols, f = (s > 0) !== !!back; index.push(...(f ? [p, p + 1, q, p + 1, q + 1, q] : [p, q, p + 1, p + 1, q, q + 1])); }
    }
  }
  const ears = new T.BufferGeometry();
  ears.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); ears.setAttribute('color', new T.Float32BufferAttribute(col, 3)); ears.setIndex(index); ears.computeVertexNormals();
  if (ears.attributes.normal.getZ(cols * 4 + 3) < 0) { for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]; ears.setIndex(index); ears.computeVertexNormals(); }
  parts.push({ bone: 'Head', geometry: ears });
  // beard: a few tapering locks under the chin
  for (const [u, l, w, k, z] of [[0, 40, 5, 1.08, 72], [-6, 44, 4.6, .92, 69], [6, 37, 4.8, 1, 70], [-11, 34, 4.4, 1.04, 66], [11, 40, 4.4, .88, 66], [-16, 24, 4, .82, 60], [16, 27, 4, .94, 60], [-4, 48, 4.4, .8, 61], [5, 46, 4.4, .84, 61]])
    tube([[u, 178, z - 12], [u * 1.02, 184 + l * .3, z + 6], [u * .8, 184 + l * .7, z + 8], [u * .55 + (l % 3 - 1) * 2, 184 + l, z + 2]].map(p => at(...drawn(...p))), [w * .35 * px, w * 1.1 * px, w * .7 * px, .4 * px], 7, 5,
      (i, t) => 1, (i, t, n) => shade('#a87450', k * .85).lerp(shade('#dcb692', k), Math.min(1, t * 1.3)).multiplyScalar(.82 + .2 * n.z));
  return parts;
}

export default {
  scale: 1.18,
  lid: '#a0714f',
  sheet: {
    center: CF / U, backCenter: CB / U, top: 33, floor: 884, height: 1.75, headScale: 1.42, handScale: 1.06, hand: '#9d6d52', split: 12,
    joints: { head: [350, 150], neck: [350, 182], shoulder: [240, 212], shoulderTop: [239, 176], armpit: [246, 270], elbow: [178, 320], wrist: [99, 423], hip: [304, 425], knee: [288, 640], ankle: [256, 822] },
    eyes: [drawn(-35, 102.5).slice(0, 2), drawn(34, 101.5).slice(0, 2)], eyeSize: [12, 6],
    depth: { torso: .76, head: .9, arm: .9, leg: .92 },
    front: [[350, HY(158) / U, 25, 24, 38, 1.3], [350, HY(128) / U, 18, 26, 14], [350, HY(160) / U, 14, 8, 5], [350, HY(88) / U, 48, 8, 4], [350, 300, 70, 90, 8]],
    back: [[350, 80, 46, 42, 16]],
    extras,
    // The jacket's side seam sits just outside the outline test, so keep it off the arms.
    weightsAt(x, y, w) {
      if (y < 268 || y > 470 || Math.abs(x - 350) > 98 + .38 * (y - 268)) return w;
      const arm = Object.keys(w).filter(n => /Arm/.test(n)), sum = arm.reduce((s, n) => s + w[n], 0);
      if (!sum) return w;
      for (const n of arm) delete w[n];
      const leg = Math.min(1, Math.max(0, (y - 403) / 80)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (y - 403) / 80))), thigh = x < 350 ? 'RightUpLeg' : 'LeftUpLeg', trunk = sum * (1 - leg);
      if (leg) w[thigh] = (w[thigh] ?? 0) + sum * leg;
      const at = [[264, 'Spine2'], [323, 'Spine1'], [376, 'Spine'], [420, 'Hips'], [900, 'Hips']], i = at.findLastIndex(p => p[0] <= y);
      const t = (y - at[i][0]) / (at[i + 1][0] - at[i][0]);
      w[at[i][1]] = (w[at[i][1]] ?? 0) + trunk * (1 - t); w[at[i + 1][1]] = (w[at[i + 1][1]] ?? 0) + trunk * t;
      return w;
    },
    depthAt: (x, y, { z, front, head }) => front ? z : z * (1 - .22 * head * step(105, 150, y)),
  },
  drawing,
};
