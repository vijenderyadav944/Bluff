// Rabbit: the face is unfolded from the three-quarter portrait, the body is a redressed donor figure.
// Drawing units are pixels on the 1536 x 1024 sheet; "sheet" below is in 900 px units (divide by K).
const K = 1024 / 900, W = 1536, H = 1024, FC = 404, BC = 1129, TOP = 36;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const FUR = [229, 201, 185];

// [x, y] on the portrait -> [distance left of the face axis, distance below the crown] on the sheet
const MARKS = [
  [228, 67, 0, 0], [243, 92, 0, 36], [256, 128, 0, 78], [270, 139, 0, 89], [252, 142, 15, 91], [262, 147, 7, 98], [270, 151, 0, 103], [270, 160, 0, 113],
  [228, 159, 36, 109], [250, 166, 17, 118], [268, 166, 0, 120], [262, 196, 0, 151], [231, 135, 20, 83], [183, 132, 61, 78], [202, 131, 43, 79],
  [164, 127, 78, 70], [200, 123, 44, 71], [202, 139, 43, 87], [205, 110, 41, 57], [214, 96, 21, 43], [198, 89, 38, 34], [170, 108, 66, 54],
  [138, 150, 100, 100], [138, 172, 99, 122], [150, 187, 88, 136], [185, 196, 50, 150], [178, 78, 60, 14], [200, 70, 32, 3], [158, 108, 82, 54], [146, 138, 92, 84],
];
// Thin plate spline from the sheet back to the portrait.
function spline(marks) {
  const n = marks.length, U = (a, b) => { const r = (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2; return r ? r * Math.log(r) : 0; };
  const M = Array.from({ length: n + 3 }, () => new Float64Array(n + 5));
  marks.forEach((p, i) => {
    marks.forEach((q, j) => { M[i][j] = U(p, q) + (i === j ? 40 : 0); });
    [1, p[2], p[3]].forEach((v, j) => { M[i][n + j] = v; M[n + j][i] = v; });
    M[i][n + 3] = p[0]; M[i][n + 4] = p[1];
  });
  const N = n + 3;
  for (let c = 0; c < N; c++) {
    let p = c; for (let r = c + 1; r < N; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < N; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let j = c; j < N + 2; j++) M[r][j] -= f * M[c][j]; }
  }
  const w = M.map((r, i) => [r[N] / r[i], r[N + 1] / r[i]]);
  return (x, y) => {
    let a = w[n][0] + w[n + 1][0] * x + w[n + 2][0] * y, b = w[n][1] + w[n + 1][1] * x + w[n + 2][1] * y;
    for (let i = 0; i < n; i++) { const u = U([0, 0, x, y], marks[i]); a += u * w[i][0]; b += u * w[i][1]; }
    return [a, b];
  };
}
// Fill unknown pixels from the known ones around them (push-pull pyramid).
function fill(v, m, w, h, ch) {
  if (w < 3 || h < 3) return v;
  const W2 = (w + 1) >> 1, H2 = (h + 1) >> 1, a = new Float32Array(W2 * H2 * ch), b = new Float32Array(W2 * H2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = (y >> 1) * W2 + (x >> 1); if (m[i]) { b[j] += m[i]; for (let c = 0; c < ch; c++) a[j * ch + c] += v[i * ch + c] * m[i]; } }
  for (let j = 0; j < W2 * H2; j++) if (b[j]) { for (let c = 0; c < ch; c++) a[j * ch + c] /= b[j]; b[j] = Math.min(1, b[j]); }
  const low = fill(a, b, W2, H2, ch), out = new Float32Array(v.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, X = clamp((x - .5) / 2, 0, W2 - 1), Y = clamp((y - .5) / 2, 0, H2 - 1), x0 = X | 0, y0 = Y | 0, x1 = Math.min(W2 - 1, x0 + 1), y1 = Math.min(H2 - 1, y0 + 1);
    for (let c = 0; c < ch; c++) {
      const q = mix(mix(low[(y0 * W2 + x0) * ch + c], low[(y0 * W2 + x1) * ch + c], X - x0), mix(low[(y1 * W2 + x0) * ch + c], low[(y1 * W2 + x1) * ch + c], X - x0), Y - y0);
      out[i * ch + c] = mix(q, v[i * ch + c], m[i]);
    }
  }
  return out;
}
const smooth = pts => {
  let d = 'M' + pts[0];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[Math.max(0, i - 1)], a = pts[i], b = pts[i + 1], q = pts[Math.min(pts.length - 1, i + 2)];
    d += 'C' + [a[0] + (b[0] - p[0]) / 6, a[1] + (b[1] - p[1]) / 6, b[0] - (q[0] - a[0]) / 6, b[1] - (q[1] - a[1]) / 6, b[0], b[1]].map(v => v.toFixed(2)).join(' ');
  }
  return d;
};
// Left halves of the outlines, relative to the centre line.
const HEAD = [[2, 0], [-32, 3], [-58, 13], [-75, 31], [-83, 54], [-89, 78], [-96, 97], [-99, 111], [-97, 123], [-89, 134], [-73, 143], [-48, 150], [-20, 154], [2, 154]].map(([x, y]) => [x, y + TOP]);
const NECK = [[2, 150], [-37, 150], [-37, 184], [-43, 193], [-60, 201], [-82, 208], [-60, 240], [2, 240]];
const GOWN = [[2, 350], [-60, 350], [-64, 368], [-68, 390], [-76, 420], [-90, 470], [-97, 530], [-98, 600], [-95, 680], [-95, 760], [-101, 840], [-114, 910], [-133, 966], [-92, 976], [-45, 980], [2, 980]];
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

async function drawing({ sharp, root }) {
  const raw = async (img, c) => (await img.toColourspace('srgb')[c === 1 ? 'extractChannel' : 'ensureAlpha'](c === 1 ? 0 : undefined).raw().toBuffer());
  const shape = async pts => { const d = smooth(pts) + 'Z'; return raw(sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><rect width="100%" height="100%"/>' + [FC, BC].map(c => '<g transform="translate(' + c + ' 0)" fill="#fff"><path d="' + d + '"/><path transform="scale(-1 1)" d="' + d + '"/></g>').join('') + '</svg>')).removeAlpha(), 1); };
  const headMask = await shape(HEAD), neckMask = await shape(NECK), gownMask = await shape(GOWN);

  /* the portrait, with ears, earring and everything outside the face replaced by nearby fur */
  const P = 3, pw = 400 * P, ph = 398 * P;
  const art = await raw(sharp(root + '/public/art/player8.webp').resize(pw, ph, { kernel: 'lanczos3' }), 4);
  const face = [[181, 79], [192, 75], [210, 72], [236, 71], [262, 75], [300, 110], [300, 160], [275, 194], [240, 195], [205, 194], [178, 192], [156, 187], [140, 172], [136, 158], [141, 148], [152, 140], [158, 124], [164, 108], [172, 92]];
  const poly = await raw(sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + pw + '" height="' + ph + '"><rect width="100%" height="100%"/><g transform="scale(' + P + ')"><path fill="#fff" d="M' + face.join('L') + 'Z"/><ellipse cx="161" cy="187" rx="9" ry="13"/></g></svg>')).removeAlpha(), 1);
  const pv = new Float32Array(pw * ph * 3), pm = new Float32Array(pw * ph);
  for (let i = 0; i < pw * ph; i++) { pm[i] = art[i * 4 + 3] > 250 && poly[i] > 200 ? 1 : 0; for (let c = 0; c < 3; c++) pv[i * 3 + c] = art[i * 4 + c]; }
  const skin = fill(pv, pm, pw, ph, 3), warp = spline(MARKS);
  const pick = (dx, y) => {
    const [sx, sy] = warp(dx, y), X = clamp(sx * P + 1, 0, pw - 2), Y = clamp(sy * P + 1, 0, ph - 2), x = X | 0, q = Y | 0, a = X - x, b = Y - q, i = (q * pw + x) * 3;
    return [0, 1, 2].map(c => mix(mix(skin[i + c], skin[i + 3 + c], a), mix(skin[i + pw * 3 + c], skin[i + pw * 3 + 3 + c], a), b));
  };
  const LIFT = [1.03, 1.06, 1.085], cream = (v, c, p) => { if (c === 2) v = Math.max(v, p[0] * .74 * step(.8, .9, p[1] / p[0])); v *= LIFT[c]; return v > 205 ? 205 + (v - 205) * .55 : v; };

  // 1 deep inside the head, about 1/2 at its outline
  const rim = await raw(sharp(Buffer.from(headMask), { raw: { width: W, height: H, channels: 1 } }).blur(7), 1);

  /* donor body */
  const don = await raw(sharp(root + '/assets/textures/incoming/12-meera-views.png').resize(W, H), 4);
  const out = new Uint8Array(W * H), stack = [];
  const push = i => { const r = don[i * 4], g = don[i * 4 + 1], b = don[i * 4 + 2]; if (!out[i] && Math.min(r, g, b) > 190 && Math.max(r, g, b) - Math.min(r, g, b) < 16) { out[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (stack.length) { const i = stack.pop(), x = i % W; if (x) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < W * (H - 1)) push(i + W); }
  const lum = i => don[i * 4] * .3 + don[i * 4 + 1] * .59 + don[i * 4 + 2] * .11;
  const kind = new Uint8Array(W * H); // 1 skin, 2 dress, 3 metal
  const skinV = new Float32Array(W * H), skinM = new Float32Array(W * H), clothV = new Float32Array(W * H), clothM = new Float32Array(W * H);
  const edge = i => out[i] || out[i - 3] || out[i + 3] || out[i - 3 * W] || out[i + 3 * W];
  for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) {
    const i = y * W + x; if (out[i]) continue;
    const front = x < W / 2, dx = x - (front ? FC : BC), ax = Math.abs(dx), r = don[i * 4], g = don[i * 4 + 1], b = don[i * 4 + 2];
    const cuff = ax > 212 && ax < 268 && y > 444 && y < 484; // painted bangles go, the bracelet is real geometry
    if (y > 930) kind[i] = 3;
    else if (r - g > 55 && g < 72) kind[i] = 2; else kind[i] = 1;
    const mid = ax < 34 && y < 470 && !front, l = lum(i);
    if (kind[i] === 1 && !edge(i) && !mid && !cuff && y > 208 && l > 118 && r - g < 95) { skinV[i] = l; skinM[i] = 1; }
    if (kind[i] === 2 && !edge(i) && !mid && y > 214 && y < 372) { clothV[i] = l; clothM[i] = 1; }
  }
  const reach = new Int16Array(H * 4); // half width of the torso on each row, up to the gap beside it
  for (let y = 0; y < H; y++) [FC, BC].forEach((c, f) => [-1, 1].forEach((s, k) => { let n = 0; while (n < 140 && !out[y * W + c + s * n]) n++; reach[y * 4 + f * 2 + k] = n; }));
  const skinL = fill(skinV, skinM, W, H, 1), clothL = fill(clothV, clothM, W, H, 1);

  /* fur grain: noise smeared along the lie of the fur */
  const noise = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) noise[y * W + x] = hash(x, y) - .5;
  const grain = (x, y, ax, ay, n = 7) => { let s = 0; for (let k = -n; k <= n; k++) { const p = Math.round(x + ax * k + Math.sin(k * .3) * ay * .6), q = Math.round(y + ay * k); if (p >= 0 && q >= 0 && p < W && q < H) s += noise[q * W + p]; } return s / Math.sqrt(2 * n + 1) * 3.4; };

  const img = Buffer.alloc(W * H * 3, 218);
  const put = (i, c) => { for (let k = 0; k < 3; k++) img[i * 3 + k] = clamp(Math.round(c[k]), 0, 235); };
  const sequin = (x, y, dx, shade) => {
    const p = 5.2, row = Math.floor(y / (p * .86)), off = row & 1 ? .5 : 0, col = Math.floor(dx / p + off), u = (dx / p + off - col - .5) * 2, v = (y / (p * .86) - row - .5) * 2, d = Math.hypot(u, v);
    const h = hash(col + 900, row + (x < W / 2 ? 0 : 5000)), calm = 1 - .55 * step(560, 800, y), tone = (1 + (.75 * h - .38) * calm) * (1.12 - .42 * d * d) * (1 - .18 * v), spark = h > .9 ? (h - .9) * 10 * Math.max(0, 1.1 - d) : 0;
    const base = [32, 37, 92].map(c => c * tone * shade);
    return base.map((c, k) => c + [120, 135, 190][k] * spark * calm * clamp(shade * 1.05 - .2, .1, 1.1));
  };
  const fluff = (x, y, dx, t) => {
    const r = Math.hypot(dx / 100, (t - 76) / 80), s = 1.02 - .1 * r * r - .1 * step(100, 156, t) + .03 * step(60, 0, t), q = Math.hypot(dx, t + 26) || 1, g = grain(x, y, dx / q, (t + 26) / q);
    return FUR.map((v, k) => v * s * (1 + [.8, 1, 1.15][k] * .036 * g));
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, front = x < W / 2, c0 = front ? FC : BC, dx = x - c0, ax = Math.abs(dx), sx = front ? dx : -dx; // sx > 0: her left side
    if (headMask[i] > 127) {
      let c;
      const t = y - TOP;
      if (front) {
        // a small smirk: her left mouth corner sits a little higher
        const smirk = dx > 0 ? 3.2 * Math.exp(-(((dx - 34) / 13) ** 2) - (((t - 109) / 11) ** 2)) : 0;
        const a = pick(ax, t + smirk), w = clamp(.5 - ax / 10, 0, .5);
        c = a; if (w) { const b = pick(-ax, t + smirk); c = a.map((v, k) => mix(v, b[k], w)); }
        c = c.map(cream);
        const f = fluff(x, y, dx, t), e = Math.max(step(t < 50 ? 1 : .93, .62, rim[i] / 255), .8 * step(26, 6, t));
        c = c.map((v, k) => mix(v, f[k], e));
      } else {
        c = fluff(x, y, dx, t);
      }
      put(i, c); continue;
    }
    const gown = gownMask[i] > 127, neck = neckMask[i] > 127;
    const arm = y > 372 && ax > 100 + (y - 372) * .5 && y < 600, body = !out[i] && ((y > (ax > 58 ? 198 : 205) && y <= 372) || arm || (y > 940 && ax > 20 && ax < 150));
    if (!gown && !neck && !body) continue;
    if (kind[i] === 3 && !gown && y > 930) { const l = lum(i) / 150; put(i, [178, 184, 200].map(v => v * clamp(l, .3, 1.25))); continue; }
    // one-shoulder neckline, high across the chest
    const line = mix(front ? 262 : 266, 203, step(-92, 62, sx)) - (front ? 5 : 0) * Math.exp(-((dx / 40) ** 2)) - 14 * step(36, 62, sx);
    const side = Math.min(reach[y * 4 + (front ? 0 : 2) + (dx > 0 ? 1 : 0)], y < 312 ? 81 - 8 * Math.exp(-(((y - 238) / 22) ** 2)) : 140), cloth = gown || (!arm && y > line && ax < side);
    if (cloth) {
      const top = clamp(clothL[i] / 52, .5, 1.5);
      const f = dx / (60 + Math.max(0, y - 380) * .09), folds = 1 + step(400, 640, y) * (.17 * Math.sin(f * 7.5 + y * .004 + .6) + .09 * Math.sin(f * 15 + 2 - y * .006));
      const low = (1.1 - .42 * (dx / 104) ** 2) * folds * (1 - .22 * step(760, 980, y));
      let s = mix(top, low, step(345, 400, y));
      if (y < 300) s *= (.7 + .3 * step(0, 5, y - line)) * (.78 + .22 * step(0, 6, side - ax)); // rolled hem at the neckline
      put(i, sequin(x, y, dx, s)); continue;
    }
    const blend = step(66, 94, ax), l = clamp(.42 + .58 * skinL[i] / 152, .62, 1.12), own = kind[i] === 1 && ax > 96 && !(ax > 212 && y > 444 && y < 484) ? clamp(lum(i) / skinL[i], .82, 1.08) : 1;
    const chest = mix(l, 1, .5) * mix(.8, 1, step(184, 222, y)) * (.86 + .14 * step(0, 9, sx < 62 ? line - y : 9)), s = mix(chest, l * mix(1, own, .6), blend);
    const g = grain(x, y, dx * mix(.006, .0058, blend) + Math.sign(dx) * .4 * blend, 1);
    put(i, FUR.map((v, k) => v * (s + (k - 1) * .045 * (s - 1)) * (1 + [.8, 1, 1.15][k] * .034 * g)));
  }
  return sharp(img, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

const C = FC / K, sheet = {
  center: C, backCenter: BC / K, top: 14, floor: 875, height: 1.7, headScale: 1.36, handScale: .86, hand: '#e6d3c4', split: 46,
  joints: { head: [C, 150], neck: [C, 176], shoulder: [284, 208], shoulderTop: [300, 176], armpit: [290, 262], elbow: [209, 310], wrist: [150, 411], hip: [316, 400], knee: [306, 625], ankle: [290, 822] },
  eyes: [[C - 41 / K, (TOP + 79) / K], [C + 41 / K, (TOP + 79) / K]], eyeSize: [20.5, 8.8],
  depth: { torso: .74, head: .92, arm: .95, leg: .8 },
  front: [[C, (TOP + 109) / K, 28, 18, 21, 1.3], [C, (TOP + 95) / K, 9, 8, 7], [C, (TOP + 140) / K, 28, 12, 5], [C, 244, 52, 36, 9]],
  back: [[C, 95, 60, 48, 12]],
};
// The gown hangs straight: no big shoe bulge in front of the hem.
sheet.depthAt = (x, y, { z, front, leg }) => front && leg > .5 && y < 862 ? z - 40 * step(818, 861, y) * Math.min(1, z / 40) : z;

/* long soft ears and earrings */
sheet.extras = ({ T, at, unit, headScale }) => {
  const u = unit * headScale, P = (x, y, z) => at(C + x, y, z), parts = [];
  const cream = new T.Color('#ecd3c4'), shade = new T.Color('#c9a391'), pink = new T.Color('#dda497'), deep = new T.Color('#c98276');
  // The pink side starts out facing the viewer and follows the bends; width is in drawing pixels.
  const ear = (points, width, long = 30, round = 16) => {
    const n = new T.Vector3(0, .1, 1);
    const curve = new T.CatmullRomCurve3(points.map(p => P(...p)), false, 'centripetal'), pos = [], col = [], idx = [];
    for (let i = 0; i <= long; i++) {
      const t = i / long, c = curve.getPointAt(t), d = curve.getTangentAt(t); n.addScaledVector(d, -n.dot(d)).normalize();
      const s = new T.Vector3().crossVectors(d, n).normalize();
      const w = width * (.42 + .58 * step(0, .45, t)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - .55) / .45) ** 2.4)), h = Math.min(w, 9 + 5 * step(.35, 0, t));
      for (let j = 0; j < round; j++) {
        const q = j / round * Math.PI * 2, x = Math.cos(q), y = Math.sin(q), inner = y > 0 ? step(.86, .62, Math.abs(x)) * step(.02, .16, t) * step(1, .9, t) : 0;
        const up = y > 0 ? y * h * .55 - inner * (1 - x * x) * h * 1.05 : y * h * .8;
        const v = c.clone().addScaledVector(s, x * w * u).addScaledVector(n, up * u); pos.push(v.x, v.y, v.z);
        const k = hash(i, j) * .06, m = cream.clone().lerp(shade, (y < 0 ? .02 : .05) + .35 * step(.12, 0, t) + k * 2).lerp(pink.clone().lerp(deep, .6 * (1 - Math.abs(x)) * (1 - t * .5) + k), inner);
        col.push(m.r, m.g, m.b);
      }
    }
    for (let i = 0; i < long; i++) for (let j = 0; j < round; j++) { const a = i * round + j, b = i * round + (j + 1) % round, c = a + round, d = b + round; idx.push(a, b, c, b, d, c); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push({ bone: 'Head', geometry: g, color: '#ffffff' });
  };
  // her right ear droops out and down, her left one stands and folds over at the tip
  ear([[-34, 52, -6], [-62, 30, -4], [-96, 38, 0], [-124, 78, 4], [-140, 130, 6], [-146, 184, 6]], 29);
  ear([[28, 50, -10], [37, 22, -14], [44, -6, -16], [46, -32, -10], [42, -47, 6], [34, -38, 21], [26, -14, 26], [22, 4, 25]], 26);

  const gold = '#b98436', blue = '#1f3da6';
  for (const s of [-1, 1]) {
    const add = (g, color, x, y, z) => { const p = P(s * x, y, z); g.translate(p.x, p.y, p.z); parts.push({ bone: 'Head', geometry: g, color }); };
    const gem = (r, h, d) => { const g = new T.OctahedronGeometry(1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y > 0 ? 1 - y * .55 : 1; p.setXYZ(i, p.getX(i) * r * k * u, y * h * u, p.getZ(i) * d * u); } g.computeVertexNormals(); return g; };
    add(gem(4.6, 6, 3), gold, 78, 150, 10); add(gem(3, 4, 3), blue, 78, 150, 11.4);
    add(gem(1.6, 3.4, 1.6), gold, 78, 157, 10);
    add(gem(8, 13, 3.8), gold, 78, 171, 10); add(gem(5.7, 9.6, 4.2), blue, 78, 171.4, 11.4);
  }
  // sapphire bracelet on her right wrist
  {
    const p = at(159, 395, 0, false), d = at(150, 411, 0, false).sub(at(209, 310, 0, false)).normalize(), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), d), r = 14.4 * unit;
    const add = (g, color) => { g.applyQuaternion(q); g.translate(p.x, p.y, p.z); parts.push({ bone: 'RightForeArm', geometry: g, color }); };
    add(new T.TorusGeometry(r, 1.8 * unit, 6, 24).scale(1, 1, 2), gold);
    for (let i = 0; i < 8; i++) { const g = new T.OctahedronGeometry(3 * unit, 0), a = i / 8 * Math.PI * 2; g.translate(Math.cos(a) * (r + .3 * unit), Math.sin(a) * (r + .3 * unit), 0); add(g, blue); }
  }
  return parts;
};
// Everything beside the waist belongs to the body, not to the arm hanging next to it.
sheet.weightsAt = (x, y, w) => {
  const d = Math.abs(x - C);
  if (y < 268) {
    // keep the bodice corner under the arm on the chest when the arm goes up
    const arm = Object.entries(w).reduce((s, [n, v]) => s + (/Arm/.test(n) ? v : 0), 0), a = arm * (1 - step(214, 244, y) * step(88, 62, d));
    if (arm < .001 || arm - a < .001) return w;
    const rest = 1 - arm, o = Object.fromEntries(Object.entries(w).map(([n, v]) => [n, /Arm/.test(n) ? v * a / arm : rest > .02 ? v * (1 - a) / rest : 0]));
    if (rest <= .02) o.Spine2 = (o.Spine2 ?? 0) + 1 - a;
    return o;
  }
  if (d > 71 + (y - 266) * .3) return w;
  const keep = Object.entries(w).filter(([n]) => !/Arm/.test(n)), sum = keep.reduce((s, e) => s + e[1], 0);
  return sum > .02 ? Object.fromEntries(keep.map(([n, v]) => [n, v / sum])) : { Spine1: 1 };
};

export default { scale: 1.17, lid: '#dbada5', sheet, drawing };