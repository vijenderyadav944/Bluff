// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
// The drawing is composed here: head, shirt collar and tie knot come from the player portrait, trousers and
// shoes from the raccoon sheet, cloth folds from the fox suit. The suit itself is painted by the code below.
const W = 1536, H = 1024, S = H / 900, CX = 350, BX = 1000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const lift = v => 255 * (clamp(v, 0, 255) / 255) ** .72;
const PLUM = [60, 37, 57], FUR = [48, 43, 53], STRIPE = [153, 109, 94];

const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
function blur(src, w, h, r) {
  let a = src;
  for (const [n, m, sn, sm] of [[h, w, w, 1], [w, h, 1, w]]) {
    const b = new Float32Array(w * h);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[i * sn + clamp(k, 0, m - 1) * sm];
      for (let j = 0; j < m; j++) { b[i * sn + j * sm] = s / (2 * r + 1); s += a[i * sn + Math.min(m - 1, j + r + 1) * sm] - a[i * sn + Math.max(0, j - r) * sm]; }
    }
    a = b;
  }
  return a;
}

// sculpt.mjs reads the outer half of every solid stretch by arc length. Undo that, so stripes stay straight in 3D.
function surface(solid) {
  const first = new Float32Array(W * H), last = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W;) {
    if (!solid[y * W + x]) { x++; continue; }
    const a = x; while (x < W && solid[y * W + x]) x++;
    for (let i = a; i < x; i++) { first[y * W + i] = a; last[y * W + i] = x; }
  }
  return (px, py) => {
    let a = 0, b = 0, n = 0;
    for (let k = -5; k <= 5; k++) { const i = clamp(py + k, 0, H - 1) * W + px; if (last[i]) { a += first[i]; b += last[i]; n++; } }
    if (!n) return px;
    a /= n; b /= n;
    const r = (b - a) / 2, t = clamp(Math.min(px - a, b - px) / r);
    if (t >= .5) return px;
    const s = (1 - Math.cos(2.0944 * t)) * r;
    return px - a < b - px ? a + s : b - s;
  };
}

// Outline of the suit for one half, as offsets from the centre line.
const SUIT = 'M0 194L43 194C58 203 80 209 100 217C118 222 131 239 139 262C152 290 170 315 186 338L243 412L213 437L147 368C128 352 110 338 99 331C98 356 91 376 90 398C91 428 101 462 106 502L0 506Z';
const both = (c, d, attr = '') => '<path transform="translate(' + c + ' 0)" d="' + d + '" ' + attr + '/><path transform="translate(' + c + ' 0) scale(-1 1)" d="' + d + '" ' + attr + '/>';
// Arm: shoulder, elbow, wrist.
const ARM = [[100, 246], [168, 352], [236, 440]];
const along = (d, y) => {
  let best = null;
  for (let i = 0; i < 2; i++) {
    const [a, b] = [ARM[i], ARM[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    const t = ((d - a[0]) * ux + (y - a[1]) * uy) / l, n = (d - a[0]) * uy - (y - a[1]) * ux;
    if (!best || t > 0) best = { t: i + t, n };
  }
  return best;
};

// The arm narrows inside the modelled cuff, so its end stays hidden in the wrist.
const cuffHalf = t => mix(19.5, 10, step(97, 100, t));
const inCuff = (d, y) => {
  const [a, b] = [ARM[1], ARM[2]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
  const t = (d - a[0]) * ux + (y - a[1]) * uy, n = (d - a[0]) * uy - (y - a[1]) * ux;
  return d > 150 && t > 84 && t < 124 && Math.abs(n) < cuffHalf(t);
};

async function drawing({ sharp, root }) {
  const art = root + '/public/art/player7.webp', incoming = root + '/assets/textures/incoming/';
  const render = async inner => (await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 1350 900">' + inner + '</svg>')).ensureAlpha().raw().toBuffer());
  const mask = async inner => { const d = await render(inner); return Float32Array.from({ length: W * H }, (_, i) => d[i * 4 + 3] / 255); };
  const load = async (input, channels) => { const { data, info } = await input.raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height, n: info.channels }; };
  const sample = (im, x, y, c) => {
    x = clamp(x, 0, im.w - 1.001); y = clamp(y, 0, im.h - 1.001);
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = (j * im.w + i) * im.n + c, r = im.w * im.n;
    return mix(mix(im.data[o], im.data[o + im.n], u), mix(im.data[o + r], im.data[o + r + im.n], u), v);
  };
  const Z = 4, face = await load(sharp(art).ensureAlpha().resize(400 * Z, 398 * Z, { kernel: 'lanczos3', fit: 'fill' }).sharpen({ sigma: 3, m1: .4, m2: 1.4 }));
  const fox = await load(sharp(incoming + '01-fox-back.png').removeAlpha());
  const racoon = await load(sharp(incoming + '00-raccoon-views.png').removeAlpha());
  const lum = (im, i) => .3 * im.data[i * im.n] + .59 * im.data[i * im.n + 1] + .11 * im.data[i * im.n + 2];

  // Light and dark of a painted surface, relative to its surroundings.
  const relief = (im, ok, r) => {
    const v = new Float32Array(im.w * im.h), m = new Float32Array(im.w * im.h);
    for (let i = 0; i < m.length; i++) if (ok(i)) { v[i] = lum(im, i); m[i] = 1; }
    const a = blur(blur(v, im.w, im.h, r), im.w, im.h, r), b = blur(blur(m, im.w, im.h, r), im.w, im.h, r);
    return { w: im.w, h: im.h, n: 1, data: Float32Array.from(v, (q, i) => m[i] && b[i] > .02 ? clamp(q / (a[i] / b[i]), .55, 1.3) : 1) };
  };
  const cloth = relief(fox, i => { const [r, g, b] = [0, 1, 2].map(c => fox.data[i * 3 + c]); return r - g > 14 && b - g > 6 && r < 170; }, 34);
  const plain = i => { const [r, g, b] = [0, 1, 2].map(c => racoon.data[i * 3 + c]); return Math.min(r, g, b) > 185 && Math.max(r, g, b) - Math.min(r, g, b) < 14; };
  const coat = relief(racoon, i => !plain(i), 14);

  const px = new Float32Array(W * H * 3).fill(218), alpha = new Uint8Array(W * H);
  const put = (i, c, a = 1) => { for (let k = 0; k < 3; k++) px[i * 3 + k] = alpha[i] ? mix(px[i * 3 + k], c[k], a) : c[k]; if (a > .5 || alpha[i]) alpha[i] = 1; };
  const each = f => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f(y * W + x, (x + .5) / S, (y + .5) / S); };
  const overlay = async inner => { const d = await render(inner); for (let i = 0; i < W * H; i++) { const a = d[i * 4 + 3] / 255; if (a && alpha[i]) put(i, [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], a); } };
  const stripe = (v, gap, wide = .62) => { const q = Math.abs(v / gap - Math.round(v / gap)) * gap; return 1 - step(wide * .55, wide * 1.5, q); };
  const brush = (x, y) => .93 + .14 * noise(x * .35, y * .12) + .06 * (noise(x * 1.1, y * .9) - .5);

  /* trousers and shoes */
  {
    const solid = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) solid[i] = plain(i) ? 0 : 1;
    const tight = blur(solid, W, H, 1);
    for (let y = Math.round(455 * S); y < H; y++) for (const [from, to] of [[0, 768], [768, W]]) for (let x = from; x < to;) {
      if (tight[y * W + x] < .7) { x++; continue; }
      const a = x; while (x < to && tight[y * W + x] >= .7) x++;
      const wide = x - a; if (wide < 6) continue;
      const cx = (from ? BX : CX) * S;
      if ((a + x) / 2 < cx - 150 * S || (a + x) / 2 > cx + 150 * S || a < cx - 130 * S && y < 520 * S) continue;
      for (let q = a; q < x; q++) {
        const i = y * W + q, r = racoon.data[i * 3], b = racoon.data[i * 3 + 2], d = coat.data[i], X = q / S, Y = y / S;
        const edge = Math.min(q - a, x - 1 - q) / S;
        if (Y > 806 && r - b > 26 || Y > 836) { const l = clamp(lum(racoon, i) / 85, .3, 2.4); put(i, [58 * l, 40 * l, 40 * l]); continue; }
        const t = (q - a) / wide, s = stripe((t - .5) * 96, 12, .7) * .5 * (.7 + .5 * noise(X * .3, Y * .07));
        const l = d ** 1.3 * (.8 + .2 * step(0, 14, edge)) * brush(X, Y);
        put(i, PLUM.map((v, k) => mix(v * .92 * l, STRIPE[k] * .82 * l, s)));
      }
    }
  }

  /* jacket */
  const suit = await mask(both(CX, SUIT) + both(BX, SUIT)), soft = blur(blur(suit, W, H, 9), W, H, 7);
  const solid = Uint8Array.from(suit, v => v > .5);
  each((i, x, y) => { if (inCuff(Math.abs(x - (x > 675 ? BX : CX)), y)) solid[i] = 1; });
  const place = surface(solid);
  const LAPEL = { r: 'M34 200C34 262 14 332 -42 378C18 356 66 300 90 229L62 243L56 206Z', collar: 'M34 196L52 200L74 236L62 244L36 250Z' };
  const lapels = {
    left: await mask('<path transform="translate(' + CX + ' 0) scale(-1 1)" d="' + LAPEL.r + '"/>'),
    right: await mask('<path transform="translate(' + CX + ' 0)" d="' + LAPEL.r + '"/>'),
    collar: await mask(both(CX, LAPEL.collar)),
  };
  // Where each pixel sits on the cloth: distance across the stripes, and whether it is sleeve.
  const across = new Float32Array(W * H).fill(1e5), sleeve = new Uint8Array(W * H), spot = new Float32Array(W * H);
  const seamAt = y => 84 + 15 * clamp((y - 214) / 117) ** .7;
  const chest = y => y < 331 ? 99 : 99 - 9 * step(331, 398, y) + 16 * step(398, 502, y);
  const round = (v, r) => r * Math.asin(clamp(v / r, -1, 1));
  each((i, tx, y) => {
    if (suit[i] < .5) return;
    const x = spot[i] = (place(i % W, Math.floor(i / W)) + .5) / S, d = Math.abs(x - (x > 675 ? BX : CX)), arm = along(d, y);
    sleeve[i] = y < 331 ? d > seamAt(y) : d > 99 + (y - 331) * .3 && arm.t > .6;
    across[i] = sleeve[i] ? round(arm.n, 42) : round(d, chest(y) * 1.12) - 6;
  });
  each((i, tx, y) => {
    if (suit[i] < .5) return;
    const x = spot[i], c = x > 675 ? BX : CX, s = Math.sign(x - c) || 1, d = Math.abs(x - c), arm = along(d, y);
    let grad = 0, l, v;
    for (const [a, b] of [[i - 1, i + 1], [i - W, i + W]]) if (sleeve[a] === sleeve[i] && sleeve[b] === sleeve[i] && across[a] < 1e4 && across[b] < 1e4) grad = Math.hypot(grad, (across[b] - across[a]) / 2 * S);
    const line = stripe(across[i], 12, clamp(.62 * grad, .62, 2)) * clamp(1.6 - grad * .28) * (y < 335 ? .35 + .65 * step(1, 6, Math.abs(d - seamAt(y))) : 1)
      * (sleeve[i] ? mix(1, .15 + .85 * step(.1, .5, arm.t), step(4, 14, arm.n)) : 1); // stripes fade over the top of the shoulder
    if (sleeve[i]) {
      // The fox sleeve runs from (204, 262) to (84, 458) on a 1000 px tall sheet.
      const t = arm.t, axis = [[204, 262], [142, 362], [84, 458]], k = t < 1 ? 0 : 1, f = t - k;
      const p = [mix(axis[k][0], axis[k + 1][0], f), mix(axis[k][1], axis[k + 1][1], f)], g = [axis[k + 1][0] - axis[k][0], axis[k + 1][1] - axis[k][1]], q = Math.hypot(...g);
      const n = -arm.n * mix(.85, .75, clamp(t / 2));
      v = sample(cloth, (p[0] + n * g[1] / q) * 1.659, (p[1] - n * g[0] / q) * 1.659, 0);
      l = (.86 + .14 * step(-26, 6, arm.n)) * v ** 1.25;
    } else {
      const fw = y < 331 ? 82 : 82 - 22 * step(331, 392, y) + 42 * step(392, 502, y);
      const fy = mix(268, 482, clamp((y - 214) / 288)), off = clamp(d / chest(y), .06, 1) * fw * .72;
      v = sample(cloth, (283.5 + off * s) * 1.659, fy * 1.659, 0);
      // Leave out the fox's own pocket flaps.
      v = mix(v, sample(cloth, (283.5 + off * .5 * s) * 1.659, (fy - 60) * 1.659, 0), step(368, 380, fy) * step(434, 422, fy) * step(38, 46, off));
      l = v ** 1.2;
    }
    const sew = y < 335 ? 1 - .36 * Math.exp(-(((d - seamAt(y)) / 1.6) ** 2)) : 1;
    l = Math.max(y < 300 ? .82 : .64, l) * mix(.68, 1.06, step(.45, .97, soft[i])) * brush(x, y) * sew;
    put(i, PLUM.map((q, k) => mix(q * l, STRIPE[k] * (.4 + .6 * l), line * .55 * (.65 + .5 * noise(x * .2, y * .2)))));
  });

  /* shirt, tie, front edges */
  await overlay('<defs><linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#a8958a"/><stop offset=".4" stop-color="#e4d6c6"/><stop offset=".6" stop-color="#ddcfc0"/><stop offset="1" stop-color="#9c8a82"/></linearGradient>'
    + '<linearGradient id="t" x1="0" x2="1"><stop offset="0" stop-color="#8a5414"/><stop offset=".35" stop-color="#e8ac3e"/><stop offset=".55" stop-color="#d0902c"/><stop offset="1" stop-color="#74430f"/></linearGradient><filter id="b"><feGaussianBlur stdDeviation="2.4"/></filter></defs>'
    + '<g transform="translate(350 0)"><path d="M-36 194L36 194C34 262 14 332 -2 346C-14 332 -34 262 -36 194Z" fill="url(#s)"/>'
    + '<path d="M-9 236C-14 270 -17 300 -16 345L18 345C19 300 16 270 11 236Z" fill="#3a2420" opacity=".45" filter="url(#b)"/>'
    + '<path d="M-6 230C-10 262 -14 296 -14 345L15 345C15 296 11 262 7 230Z" fill="url(#t)"/>'
    + '<path d="M-3 234C-6 262 -7 290 -6 330M4 236C7 262 9 290 8 330" stroke="#7a4a12" stroke-width="1.4" fill="none" opacity=".55"/><path d="M0 238C-1 262 -2 290 -2 320" stroke="#ffdf8c" stroke-width="2" fill="none" opacity=".45"/></g>');
  const fold = ({ left, right, collar }) => [[left, -1], [right, 1], [collar, 0]];
  for (const [m, side] of fold(lapels)) {
    const shadow = blur(blur(m, W, H, 4), W, H, 3);
    each((i, x, y) => {
      if (x > 675 || !alpha[i]) return;
      const j = Math.max(0, i - 3 * W), d = Math.abs(x - CX);
      if (m[i] < .98) { if (shadow[j] > .02 && y > 200) for (let k = 0; k < 3; k++) px[i * 3 + k] *= 1 - .62 * clamp(shadow[j] * 1.5); if (m[i] < .02) return; }
      const e = side < 0 ? CX - x : side > 0 ? x - CX : d, inner = blurEdge(shadow[i]);
      const line = side ? stripe(e * .86 - (y - 230) * -.5 + 2, 10.5) : stripe(e * -.55 + (y - 200) * .84, 10);
      const l = (side ? 1.12 : 1.02) * mix(.74, 1.05, inner) * brush(x, y) * sample(cloth, (296 + e * .28) * 1.659, (300 + (y - 200) * .5) * 1.659, 0);
      put(i, PLUM.map((q, k) => mix(q * l, STRIPE[k] * (.45 + .55 * l), line * .55)), m[i]);
    });
  }
  function blurEdge(v) { return step(.35, .95, v); }
  const warm = 'fill="none" stroke="#c98a5e" stroke-linecap="round"', dark = 'fill="none" stroke="#1d0f1c" stroke-linecap="round"';
  const button = (x, y) => '<circle cx="' + x + '" cy="' + (y + 1.6) + '" r="5.4" fill="#160a14" opacity=".55"/><circle cx="' + x + '" cy="' + y + '" r="4.6" fill="#a06a22"/><circle cx="' + (x - .8) + '" cy="' + (y - 1) + '" r="3.2" fill="#e0a848"/><circle cx="' + (x - 1.4) + '" cy="' + (y - 1.8) + '" r="1.1" fill="#ffe7a8"/>';
  await overlay('<defs><filter id="b"><feGaussianBlur stdDeviation="1.6"/></filter></defs>'
    + '<g transform="translate(350 0)">'
    + '<g ' + warm + ' stroke-width="1.1" opacity=".6"><path d="M-90 229C-66 300 -28 344 -6 362M90 229C66 300 18 356 -42 378M90 229L63 243M-90 229L-63 243M52 200L74 236M-52 200L-74 236"/></g>'
    + '<g ' + dark + ' stroke-width="1.6" opacity=".7"><path d="M62 245L38 252M-62 245L-38 252M74 237L62 244M-74 237L-62 244"/></g>'
    + '<path d="M-42 379C-44 420 -44 460 -43 505" ' + dark + ' stroke-width="5" opacity=".5" filter="url(#b)"/><path d="M-42 379C-44 420 -44 460 -43 505" ' + dark + ' stroke-width="1.5"/><path d="M-40.4 381C-42.2 420 -42.2 460 -41.2 505" ' + warm + ' stroke-width="1" opacity=".5"/>'
    + [385, 418, 451].map(y => button(-28, y) + button(30, y)).join('')
    // breast pocket
    + '<path d="M52 304L86 297L87 304L53 311Z" fill="#4d2b44"/><path d="M52 304L86 297" ' + dark + ' stroke-width="1.6"/><path d="M53 311L87 304" ' + warm + ' stroke-width=".8" opacity=".5"/></g>'
    // back: seams and vent
    + '<g transform="translate(1000 0)"><path d="M0 206L0 504" ' + dark + ' stroke-width="1.5" opacity=".75"/><path d="M1.6 210L1.6 504" ' + warm + ' stroke-width=".8" opacity=".3"/>'
    + '<path d="M-54 201C-30 214 30 214 54 201L50 194L-50 194Z" fill="#6a3e5b"/><path d="M-54 201C-30 214 30 214 54 201" ' + dark + ' stroke-width="2" opacity=".7"/></g>'
    );

  /* cuffs and wrists */
  {
    const [a, b] = [ARM[1], ARM[2]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    each((i, x, y) => {
      const back = x > 675, c = back ? BX : CX, d = Math.abs(x - c), t = (d - a[0]) * ux + (y - a[1]) * uy, n = (d - a[0]) * uy - (y - a[1]) * ux;
      if (t < 84 || t > 128 || d < 150) return;
      const end = 90 + .01 * n * n;
      if (t > end && t < 124 && Math.abs(n) < cuffHalf(t)) {
        const m = (.72 + .28 * (1 - (n / 20) ** 2)) * mix(.55, 1, step(end, end + 4, t)) * (.94 + .1 * noise(x * .4, y * .4));
        const inside = step(98, 101, t); // in the shade of the cuff
        put(i, [226, 208, 188].map((v, k) => mix(v, FUR[k] * .5, inside) * m));
      } else if (t >= 124 && Math.abs(n) < 11) {
        const m = (.86 + .3 * noise(n * .9, t * .16));
        put(i, FUR.map(v => v * m));
      }
    });
  }

  /* neck, shirt collar and tie knot from the portrait */
  const neck = await mask(both(CX, 'M0 168L36 168L34 200L0 212Z') + both(BX, 'M0 168L40 168L43 197L0 204Z'));
  each((i, x, y) => { if (neck[i] > .5) { const m = .62 * (.85 + .3 * noise(x * .8, y * .15)); put(i, FUR.map(v => v * m)); } });
  await overlay('<path d="M957 192C975 201 1025 201 1043 192L1041 185C1025 192 975 192 959 185Z" fill="#cdbbaa"/>');
  const paste = async (poly, map, tone, feather) => {
    const m = await mask('<path d="' + poly + '"/>'), e = feather ? blur(m, W, H, feather) : m;
    each((i, x, y) => {
      const w = feather ? m[i] * step(.5, .9, e[i]) : m[i]; if (w < .02) return;
      const [u, v] = map(x, y);
      put(i, tone([0, 1, 2].map(c => sample(face, u * Z, v * Z, c)), u, v), w);
    });
  };
  // portrait (222, 205) -> sheet (350, 213)
  const cs = .72, cp = (u, v) => (350 + (u - 222) * cs).toFixed(1) + ' ' + (213 + (v - 205) * cs).toFixed(1);
  await paste('M' + [[152, 163], [160, 199], [181, 239], [201, 219], [206, 222], [214, 232], [237, 232], [241, 219], [257, 237], [269, 172], [244, 204], [202, 204]].map(p => cp(...p)).join('L') + 'Z',
    (x, y) => [222 + (x - 350) / cs, 205 + (y - 213) / cs], c => c.map(lift));
  {
    // pocket square: portrait (307..345, 268..303) -> breast pocket
    const k = .82, q = (u, v) => (419 + (u - 326) * k).toFixed(1) + ' ' + (300.5 + (v - 297) * k).toFixed(1);
    await paste('M' + [[309, 299], [316, 286], [329, 269], [334, 268], [336, 276], [342, 274], [343, 293]].map(p => q(...p)).join('L') + 'Z',
      (x, y) => [326 + (x - 419) / k, 297 + (y - 300.5) / k], c => c.map(lift));
  }

  /* head */
  const turn = 3.6 * Math.PI / 180, ox = 227, oy = 100, top = 113;
  // sheet -> portrait. The head is turned a little, so its narrow side is widened.
  const toArt = (dx, dy) => {
    const low = step(-36, -12, dy), a = Math.abs(dx), r = dx > 0 ? mix(1, .8, low) : mix(1, 1.14, low);
    if (a > 45) dx = Math.sign(dx) * (45 + (a - 45) * r);
    return [ox + dx * Math.cos(turn) - dy * Math.sin(turn), oy + dx * Math.sin(turn) + dy * Math.cos(turn)];
  };
  const jaw = 'M100 -20L345 -20L345 60L304 78L304 125L296 141L281 155L266 167L253 180L240 190L225 193L206 190L192 182L178 174L163 164L151 153L143 142L130 130L128 80L100 60Z';
  const jawMask = await load(sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1592" viewBox="0 0 400 398"><path d="' + jaw + '"/></svg>')).ensureAlpha());
  const head = new Float32Array(W * H);
  each((i, x, y) => {
    if (y > 230) return;
    const back = x > 675, dx = back ? BX - x : x - CX, [u, v] = toArt(dx, y - top);
    if (u < 0 || v < 0 || u > 399 || v > 397) return;
    head[i] = sample(face, u * Z, v * Z, 3) / 255 * sample(jawMask, u * Z, v * Z, 3) / 255;
  });
  {
    const s = blur(blur(Float32Array.from(head, v => v > .6 ? 1 : 0), W, H, 4), W, H, 3);
    for (let i = 0; i < W * H; i++) head[i] = s[i] > .5 ? 1 : 0;
  }
  const deep = blur(blur(Float32Array.from(head, v => v > .6 ? 1 : 0), W, H, 13), W, H, 9);
  const under = blur(blur(head, W, H, 6), W, H, 4);
  const pelt = (dx, dy, i) => {
    const d = sample(coat, 1138 + clamp(dx, -80, 80) * -.95, 48 + clamp((dy + top - 14) / 180) * 120, 0);
    const ear = step(-48, -62, dy) * step(48, 62, Math.abs(dx));
    const m = mix(d ** 1.4, .92 + .2 * noise(dx * .5, dy * .2), ear) * mix(.84, 1.08, step(.5, 1, deep[i])) * (.92 + .16 * noise(dx * .9 + 90, dy * .16 + 90));
    return FUR.map(q => q * m);
  };
  each((i, x, y) => { if (alpha[i] && head[i] <= .6 && y > 185 && y < 240) { const m = 1 - .5 * clamp(under[i - 4 * W] * 1.6); for (let k = 0; k < 3; k++) px[i * 3 + k] *= m; } });
  each((i, x, y) => {
    if (head[i] <= .6) return;
    const back = x > 675, dx = back ? BX - x : x - CX, dy = y - top, [u, v] = toArt(dx, dy);
    const near = 1 - step(.6, .97, deep[i]);
    if (!back) {
      const chin = 1 + .7 * step(149, 174, v); // the portrait's chin is lost in shadow
      let c = [0, 1, 2].map(k => lift(sample(face, u * Z, v * Z, k)) * chin + 4);
      // The portrait has a strong yellow light from the left. Calm it to a warm sheen.
      const l = .3 * c[0] + .59 * c[1] + .11 * c[2], glow = step(20, 70, c[0] - c[2]) * Math.max(near, step(48, 30, v), step(182, 170, u) * step(84, 76, v), step(166, 150, u) * step(130, 118, v));
      const calm = 62 + (l - 62) * .42;
      c = c.map((q, k) => mix(q, calm * [1.08, .97, 1.03][k], glow * .88));
      const cool = step(34, 16, c[0] - c[2]); // keep the coat black, not brown
      c = [c[0] * (1 - .07 * cool), c[1], c[2] * (1 + .07 * cool)];
      // Fade the portrait's raking light before the side projection. The ear
      // tips and outer cheek take their colour from the same coat as the back.
      const side = step(48, 74, Math.abs(dx)) * step(64, 92, y);
      const p = pelt(dx, dy, i), w = Math.max(side, .95 * step(.1, .85, near));
      const amber = step(38, 98, c[0]-c[2]) * step(122, 106, y);
      // Let the separate whisker geometry catch the light on both cheeks.
      const pads = step(18,33,Math.abs(dx))*step(129,148,y)*step(180,166,y);
      const ear = bump(Math.abs(dx)-79,y-45,14,17);
      put(i, c.map((q, k) => {
        const shade = mix(q * mix(.81, 1.1, amber), p[k], w);
        return mix(shade, p[k]*1.12, pads*.78)+ear*[35,15,12][k];
      }));
    } else {
      put(i, pelt(dx, dy, i));
    }
  });

  const out = Buffer.alloc(W * H * 3, 218);
  for (let i = 0; i < W * H; i++) if (alpha[i]) for (let k = 0; k < 3; k++) out[i * 3 + k] = clamp(Math.round(px[i * 3 + k]), 0, 255);
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

// The brow, paired whisker pads and bridge project independently of the skull.
const bump = (x, y, w, h) => Math.exp(-((x/w)**2 + (y/h)**2));
function skull(d, y, front) {
  const crown = Math.sqrt(Math.max(0, 1-(d/84)**2-((y-107)/93)**2));
  const neck = 43 * Math.sqrt(Math.max(0, 1-(d/41)**2)) * step(128,186,y);
  if (!front) return Math.max(77*crown,neck);
  const bridge = 13*bump(d,y-132,20,34);
  const brow = 6*bump(d-34,y-91,29,11) - 4*bump(d-36,y-105,19,9);
  const muzzle = 27*bump(d-16,y-159,25,23) + 12*bump(d,y-146,14,13);
  const chin = 24*bump(d,y-184,29,17);
  return Math.max(65*crown,neck) + bridge + brow + muzzle + chin;
}
const depthAt = (x, y, { z, front, arm }) => {
  const d = Math.abs(x - CX);
  if (y < 206 && arm < .5) {
    const ear = step(43, 69, d) * step(85, 54, y);
    const cup = 12 + 4*ear - (front ? 12*bump(d-80,y-44,13,18) : 0);
    const volume = mix(skull(d,y,front),cup,ear);
    const depth = Math.min(Math.abs(z)*1.6, Math.max(volume,Math.abs(z)*.42));
    z = mix(z, front ? depth : -depth, 1-step(168,205,y));
  }
  if (arm > .5 && y > 400) z *= 1 - .3 * step(96, 101, (d - 168) * .611 + (y - 352) * .791);
  return z;
};
// Below the armpit the side of the jacket belongs to the body and the sleeve to the arm.
const weightsAt = (x, y, w) => {
  const d = Math.abs(x - CX), arms = Object.keys(w).filter(n => /Arm/.test(n)), sum = arms.reduce((s, n) => s + w[n], 0);
  if (!sum || y < 285 || d > 104) return w;
  const keep = 1 - step(285, 330, y) * step(104, 90, d), out = { ...w };
  for (const n of arms) out[n] *= keep;
  const rest = 1 - sum, extra = sum * (1 - keep);
  if (rest > .01) for (const n of Object.keys(w)) { if (!/Arm/.test(n)) out[n] *= (rest + extra) / rest; }
  else out.Spine2 = (out.Spine2 ?? 0) + extra;
  return out;
};
const sheet = {
  center: CX, backCenter: BX, top: 14, floor: 884, height: 1.78, headScale: 1.16, handScale: 1.1, hand: '#443942', split: 12,
  joints: {
    head: [350, 180], neck: [350, 208], shoulder: [252, 244], shoulderTop: [270, 206], armpit: [252, 332],
    elbow: [182, 352], wrist: [114, 440], hip: [304, 432], knee: [290, 640], ankle: [262, 822],
  },
  eyes: [[313.5, 105], [387, 105]], eyeSize: [15.5, 9.5],
  depth: { torso: .74, head: .9, arm: .95, leg: .92 },
  front: [
    [350, 160, 33, 25, 32, 1.3], [350, 146, 15, 12, 9], [350, 92, 52, 9, 5], [350, 310, 70, 70, 8], [350, 188, 24, 12, 15],
  ],
  back: [[350, 90, 60, 55, 8]],
  depthAt, weightsAt,
  extras: ({ T, at }) => {
    const list = [];
    for (const s of [-1, 1]) {
      for (let i=0; i<4; i++) {
        const y = 149+i*5;
        const root = skull(26,y,true);
        const path = new T.CatmullRomCurve3([
          at(CX+s*26,y,root-4), at(CX+s*40,y-4,root+1),
          at(CX+s*58,y-6+i*2,root-6), at(CX+s*(85-i*4),y-2+i*4,root-18),
        ]);
        const hair = new T.TubeGeometry(path,10,.0009,4);
        const p = hair.attributes.position;
        for (let j=0; j<=10; j++) {
          const center = path.getPointAt(j/10);
          for (let k=0; k<=4; k++) {
            const n = j*5+k;
            const v = new T.Vector3().fromBufferAttribute(p,n).lerp(center,.95*(j/10)**2);
            p.setXYZ(n,v.x,v.y,v.z);
          }
        }
        list.push({bone:'Head',geometry:hair,color:'#ac9582'});
      }
      // Stiff shirt cuffs with gold links.
      const way = new T.Vector3(s * .611, -.791, 0), turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way);
      const cuff = new T.LatheGeometry([[.97, 0], [1.03, .12], [1.04, .85], [1.01, .97], [.96, 1], [.92, .97], [.9, .8], [.86, .3], [.5, 0]].map(p => new T.Vector2(...p)), 28);
      const link = new T.SphereGeometry(.0058, 10, 8).scale(1, 1, .6).translate(s * -.006, .024, .0388);
      for (const [geometry, color] of [[cuff.scale(.0425, .04, .0375), '#dccbb8'], [link, '#d99a34']]) {
        geometry.applyQuaternion(turn).translate(s * .4829 - way.x * .03, .9084 - way.y * .03, 0);
        list.push({ bone: s < 0 ? 'RightForeArm' : 'LeftForeArm', geometry, color });
      }
    }
    const a = new T.Vector3(-.5606, .8386, -.0005), b = new T.Vector3(-.5916, .8095, .0052), ring = new T.TorusGeometry(.0136, .0028, 8, 24);
    ring.scale(1, 1, 1.5);
    ring.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), b.clone().sub(a).normalize()));
    ring.translate(...a.lerp(b, .55).toArray());
    list.push({ bone: 'RightHandRing1', geometry: ring, color: '#e0a23a' });
    return list;
  },
};
export default { scale: 1.18, lid: '#40363f', sheet, drawing };
