// Lioness: the face comes from the portrait, the body from Meera's sheet, the back of the hair from the fox.
// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
import path from 'node:path';

const W = 1536, H = 1024, HALF = W / 2, CX = 404, BX = 1129; // drawing pixels
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const curve = (points, v) => {
  if (v <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (v <= points[i][0]) { const [a, p] = points[i - 1], [b, q] = points[i]; return mix(p, q, step(0, 1, (v - a) / (b - a)) * .5 + (v - a) / (b - a) * .5); }
  return points.at(-1)[1];
};

const HEAD = .58, SHIFT = 68; // portrait scale; how far the shoulders sit below Meera's
const headX = x => 585 + (x - CX) / HEAD, headY = y => 122 + (y - 14) / HEAD;

async function drawing({ sharp, root }) {
  const raw = async (image, channels = 3) => {
    const s = channels === 3 ? image.removeAlpha() : image.ensureAlpha();
    const { data, info } = await s.raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height, n: channels };
  };
  const pick = (im, x, y, out) => {
    x = clamp(x, 0, im.w - 1.001); y = clamp(y, 0, im.h - 1.001);
    const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = (Y * im.w + X) * im.n, r = im.w * im.n;
    for (let c = 0; c < im.n; c++) out[c] = mix(mix(im.data[i + c], im.data[i + im.n + c], u), mix(im.data[i + r + c], im.data[i + r + im.n + c], u), v);
    return out;
  };
  const mask = async (body, w = W, h = H, soft = 0) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect width="100%" height="100%" fill="#000"/>' + body + '</svg>';
    let s = sharp(Buffer.from(svg)).removeAlpha().extractChannel(0); if (soft) s = s.blur(soft);
    return (await s.raw().toBuffer({ resolveWithObject: true })).data;
  };
  const poly = p => '<path fill="#fff" d="M' + p.map(q => q.join(' ')).join('L') + 'Z"/>';
  const incoming = f => sharp(path.join(root, 'assets/textures/incoming', f));

  /* sources */
  const large = await sharp(path.join(root, 'public/art/player9.webp')).resize(800, null, { kernel: 'lanczos3' }).png().toBuffer();
  const plainArt = await raw(sharp(large), 4);
  const art = await raw(sharp(large).rotate(18, { background: { r: 0, g: 0, b: 0, alpha: 0 } }), 4);
  const meera = await raw(incoming('12-meera-views.png')), fox = await raw(incoming('01-fox-back.png'));

  /* take the painted earring off; a real one hangs there */
  {
    const patch = await mask(poly([[768, 326], [798, 326], [800, 350], [790, 372], [788, 400], [794, 420], [788, 440], [772, 449], [754, 442], [746, 424], [750, 406], [768, 397], [770, 360]]), art.w, art.h, 1.6);
    const from = Buffer.from(art.data);
    for (let y = 300; y < 470; y++) for (let x = 720; x < 820; x++) {
      const m = patch[y * art.w + x] / 255; if (!m) continue;
      const i = (y * art.w + x) * 4;
      for (let c = 0; c < 3; c++) { // blend the painting from the left, right, top and bottom of the hole
        let s = 0, n = 0;
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { let d = 1; while (d < 90 && patch[(y + dy * d) * art.w + x + dx * d] > 8) d++; const q = 1 / d ** 1.5; s += from[((y + dy * (d + 1)) * art.w + x + dx * (d + 1)) * 4 + c] * q; n += q; }
        art.data[i + c] = mix(from[i + c], s / n, m);
      }
    }
  }
  const keep = await mask(poly([[0, 0], [art.w, 0], [art.w, 700], [785, 712], [745, 722], [716, 690], [700, 640], [690, 604], [676, 576], [652, 590], [610, 612], [570, 596], [530, 572], [500, 548], [474, 536], [456, 552], [436, 566], [400, 571], [364, 564], [342, 545], [334, 524], [300, 508], [268, 498], [246, 487], [228, 472], [214, 452], [190, 440], [0, 430]]), art.w, art.h, 1);

  /* fur texture: the fine detail of the painted shoulder, tiled by mirroring */
  const P = 62, fine = new Float32Array(P * P), px = [0, 0, 0, 0], fur = [0, 0, 0]; let count = 0;
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    let s = 0, n = 0; const g = (X, Y) => { const i = ((Y + 512) * plainArt.w + X + 205) * 4; return plainArt.data[i] * .3 + plainArt.data[i + 1] * .6 + plainArt.data[i + 2] * .1; };
    for (let b = -6; b <= 6; b += 2) for (let a = -6; a <= 6; a += 2) { s += g(x + a, y + b); n++; }
    fine[y * P + x] = g(x, y) - s / n;
    pick(plainArt, x + 205, y + 512, px); for (let c = 0; c < 3; c++) fur[c] += px[c]; count++;
  }
  for (let c = 0; c < 3; c++) fur[c] = 0;
  count = 0;
  for (let y = 350; y < 420; y += 2) for (let x = 630; x < 720; x += 2) { pick(art, x, y, px); for (let c = 0; c < 3; c++) fur[c] += px[c]; count++; }
  for (let c = 0; c < 3; c++) fur[c] *= [1.02, 1.05, 1.2][c] / count;
  const grain = (x, y) => { const f = v => { v = Math.abs(Math.round(v)) % (2 * P); return v < P ? v : 2 * P - 1 - v; }; return fine[f(y) * P + f(x)]; };

  /* ---- body, front half ---- */
  const isRed = (r, g, b) => r > 60 && r - g > 62 && g < 92 && b < 96 && g - b < 22;
  const solid = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 3, d = meera.data; return !(Math.min(d[i], d[i + 1], d[i + 2]) > 196 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 14); };
  const skirtHalf = y => { let x = CX; while (x > 200 && solid(x, y)) x--; return CX - x - 2; };
  const gownHalf = y => curve([[446, 62], [500, 86], [560, 102], [640, 106], [760, 108], [860, 117], [940, 132]], y);
  const hem = x => 938 + 9 * Math.cos((x - CX) / 26) - 10 * ((x - CX) / 130) ** 2;
  const body = new Float32Array(HALF * H * 3), shape = new Uint8Array(HALF * H), cloth = new Uint8Array(HALF * H), hole = new Uint8Array(HALF * H);
  const WAIST = 378 + SHIFT, c3 = [0, 0, 0];
  for (let y = 180 + SHIFT; y < H; y++) for (let x = 0; x < HALF; x++) {
    const i = y * HALF + x, dx = x - CX;
    let sx = x, sy = y - SHIFT, gown = false;
    const half = gownHalf(y);
    if (y >= WAIST && Math.abs(dx) < (sy < 640 ? Math.max(half, skirtHalf(sy) + 16) : 142)) {
      if (Math.abs(dx) <= half && y < hem(x)) { sy = mix(380, 634, ((y - WAIST) / (940 - WAIST)) ** .8); sx = CX + dx * (skirtHalf(Math.round(sy)) - 3) / half; gown = true; }
      else { if (y < 905) continue; sy = y; }
    } else if (y >= 560 + SHIFT) continue;
    if (!solid(sx, sy)) continue;
    pick(meera, sx, sy, c3);
    const red = isRed(...c3); if (red && !gown && y >= WAIST) continue;
    shape[i] = 1; if (red || gown) cloth[i] = 1;
    body.set(c3, i * 3);
  }
  // Skin that was covered by straps, neckline shading or loose hair is filled in smoothly.
  const torsoTop = [], fill = (test) => {
    for (let i = 0; i < hole.length; i++) hole[i] = test(i % HALF, (i / HALF) | 0, i) ? 1 : 0;
    const cells = []; for (let i = 0; i < hole.length; i++) if (hole[i]) { cells.push(i); body.set([fur[0], fur[1], fur[2]], i * 3); }
    for (let n = 0; n < 500; n++) for (let q = 0; q < cells.length; q++) {
      const i = cells[n & 1 ? cells.length - 1 - q : q];
      for (let c = 0; c < 3; c++) { let s = 0, m = 0; for (const j of [i - 1, i + 1, i - HALF, i + HALF]) if (shape[j]) { s += body[j * 3 + c]; m++; } if (m) body[i * 3 + c] += 1.7 * (s / m - body[i * 3 + c]); }
    }
  };
  const skinMean = [0, 0, 0]; let skins = 0;
  for (let i = 0; i < shape.length; i++) if (shape[i] && !cloth[i] && i / HALF < 520 + SHIFT) { for (let c = 0; c < 3; c++) skinMean[c] += body[i * 3 + c]; skins++; }
  for (let c = 0; c < 3; c++) skinMean[c] /= skins;
  fill((x, y, i) => {
    if (!shape[i] || y > 380 + SHIFT || y < 196 + SHIFT) return false;
    if (Math.abs(x - CX) < 88 && y > 232) return true;
    for (let b = -5; b <= 5; b += 5) for (let a = -5; a <= 5; a += 5) if (cloth[i + a + b * HALF]) return true;
    return false;
  });

  /* gown: velvet with folds that fan out from the shoulder strap */
  const folds = async back => {
    const s = back ? -1 : 1, X = v => CX + s * (v - CX), o = [];
    const line = (x0, y0, mx, my, x1, y1, w, tone) => o.push('<path d="M' + X(x0) + ' ' + y0 + 'Q' + X(mx) + ' ' + my + ' ' + X(x1) + ' ' + y1 + '" fill="none" stroke-linecap="round" stroke="' + tone + '" stroke-width="' + w + '"/>');
    for (let k = 0; k < 9; k++) {
      const x0 = 466 + k * 3.6, y1 = 338 + k * 13;
      line(x0, 268, 440 - k * 1.5 + k * k * .3, 316 + k * 9, 318 + k * 2.4, y1, 5 - k * .15, '#4a4a4a');
      line(x0 + 2, 268, 443 - k * 1.5 + k * k * .3, 322 + k * 9, 318 + k * 2.4, y1 + 6.5, 3.4, '#b4b4b4');
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + HALF + '" height="' + H + '"><rect width="100%" height="100%" fill="#808080"/>' + o.join('') + '</svg>';
    return (await sharp(Buffer.from(svg)).removeAlpha().extractChannel(0).blur(1.5).raw().toBuffer());
  };
  const top = back => curve(back ? [[318, 322], [360, 322], [410, 306], [448, 282], [462, 262]] : [[318, 330], [350, 322], [395, 309], [435, 288], [455, 262]], 0) && (x => curve(back
    ? [[318, 326], [360, 322], [410, 306], [448, 282], [460, 250]] : [[318, 334], [350, 325], [395, 311], [435, 289], [456, 250]], x));
  const arms = x => curve([[250, 0]], x);
  const half = async back => {
    const out = new Uint8Array(HALF * H * 3), fold = await folds(false), neck = top(back);
    for (let y = 0; y < H; y++) for (let x = 0; x < HALF; x++) {
      const i = y * HALF + x; if (!shape[i]) continue;
      const dx = x - CX, wool = grain(x * 1.3, y * 1.3) * 1.1, low = y >= 905 && !cloth[i];
      let c;
      // bodice outline on the side of the bare shoulder and round the armhole under the strap
      const left = curve([[300, 324], [356, 325], [446, 342]], y), right = curve([[262, 506], [290, 497], [330, 487], [366, 484], [446, 466]], y);
      const bodice = y < WAIST + 1 && x > left - 3 && x < right + (y > 350 ? 4 : 0) && y > neck(x);
      if (bodice || (cloth[i] && y >= WAIST)) {
        let v;
        if (bodice) {
          const t = clamp((x - mix(left, right, .5)) / ((right - left) / 2), -1, 1);
          v = .78 + .3 * Math.sqrt(1 - t * t * .86) - .16 * t * t + .1 * Math.exp(-(((y - 352) / 26) ** 2)) - .1 * step(385, 440, y);
          v *= 1 + (fold[i] - 128) / 128 * .36 * (1 - .5 * step(400, 446, y));
          const lip = y - neck(x); if (lip < 7) v *= lip < 2 ? .72 : 1.18 - lip * .02;
        } else v = body[i * 3] / 150 * (1 - .22 * step(445, 480, y) * 0) * mix(1, .86, step(860, 940, y));
        const seam = Math.exp(-(((y - WAIST) / 3) ** 2)); v *= 1 - .3 * seam;
        v = v * (1 + wool / 130);
        v = clamp(v, .25, 1.5); const hi = Math.max(0, v - 1);
        c = [128 * v + 60 * hi, 19 * v + 34 * hi, 30 * v + 36 * hi];
      } else if (low) {
        c = [body[i * 3], body[i * 3 + 1], body[i * 3 + 2]];
        if (back) continue;
        if (c[1] < c[0] * .74 && c[2] > 50) c = c.map((v, k) => fur[k] * v / skinMean[k]);
      } else {
        c = [0, 1, 2].map(k => { const v = body[i * 3 + k] / skinMean[k]; return fur[k] * (1 + (v - 1) * .92) + wool * .9; });
        if (!back) { const w = .55 * Math.exp(-(((x - CX - 4) / 40) ** 2) - ((y - 282) / 26) ** 2); c = c.map((v, k) => mix(v, [222, 168, 116][k], w)); } // pale throat
        // real bangles go over the painted ones
        if (y > 440 + SHIFT && y < 492 + SHIFT && Math.abs(dx) > 200) c = fur.map(v => v * 1.03 + wool * .9);
        const shade = neck(x) - y; if (x > 330 && x < 480 && shade < 7 && shade > -3) c = c.map(v => v * mix(.72, 1, step(0, 7, shade)));
      }
      out.set(c.map(v => clamp(Math.round(v), 0, 255)), i * 3);
    }
    return out;
  };

  /* ---- head ---- */
  const headA = new Float32Array(HALF * H), headC = new Float32Array(HALF * H * 3), k1 = [0], keepIm = { data: keep, w: art.w, h: art.h, n: 1 };
  const crop = { data: null, w: art.w, h: art.h, n: 4 }; crop.data = art.data;
  for (let y = 0; y < 330; y++) for (let x = 0; x < HALF; x++) {
    let X = headX(x), Y = headY(y);
    if (X < 0 || X > art.w - 2) continue;
    // Turn the muzzle a little towards the viewer, and gather the long hair on the right above the shoulder.
    X -= 26 * Math.exp(-(((X - 540) / 88) ** 2) - ((Y - 425) / 62) ** 2);
    if (Y > 470) Y = 470 + (Y - 470) * mix(1, 1.9, step(655, 725, X));
    if (Y > art.h - 2) continue;
    pick(art, X, Y, px); pick(keepIm, X, Y, k1);
    const i = y * HALF + x; headA[i] = px[3] / 255 * k1[0] / 255;
    headC.set([px[0], px[1], px[2]], i * 3);
  }

  // The hair stops a little above the shoulders, so an arm never drags it.
  for (let x = 0; x < HALF; x++) if (Math.abs(x - CX) > 50) {
    let y = 200; while (y < H && !shape[y * HALF + x]) y++;
    for (y -= 9; y < 330; y++) headA[y * HALF + x] = 0;
  }

  for (let y = 256; y < 330; y++) for (let x = CX - 46; x < CX + 46; x++) headA[y * HALF + x] *= 1 - step(258, 290, y); // the neck fades into the chest
  for (let y = 0; y < 330; y++) for (let x = CX + 50; x < HALF; x++) if (y > 271 - ((x - 470) / 14) ** 2) headA[y * HALF + x] = 0;
  { // close pinholes between strands
    const open = new Uint8Array(HALF * 330), stack = [0]; open[0] = 1;
    while (stack.length) { const i = stack.pop(), x = i % HALF; for (const j of [x ? i - 1 : -1, x < HALF - 1 ? i + 1 : -1, i - HALF, i + HALF]) if (j >= 0 && j < open.length && !open[j] && headA[j] <= .5) { open[j] = 1; stack.push(j); } }
    for (let y = 1; y < 232; y++) for (let x = 1; x < HALF - 1; x++) { const i = y * HALF + x; if (open[i] || headA[i] > .5) continue; headA[i] = 1; for (let c = 0; c < 3; c++) headC[i * 3 + c] = (headC[(i - 1) * 3 + c] + headC[(i - HALF) * 3 + c]) / 2; }
  }

  /* ---- hair from behind ---- */
  const hairRun = y => [curve([[66, 455], [75, 415], [100, 392], [140, 366], [185, 326], [240, 308], [270, 318], [330, 307], [372, 326], [392, 372]], y), curve([[66, 490], [75, 530], [100, 552], [140, 580], [185, 622], [240, 636], [270, 628], [330, 640], [372, 612], [392, 560]], y)];
  const runs = []; let bottom = 0;
  for (let y = 0; y < 330; y++) { let a = -1, b = -1; for (let x = 0; x < HALF; x++) if (headA[y * HALF + x] > .5) { if (a < 0) a = x; b = x; } runs.push(a < 0 ? null : [a, b]); if (a >= 0) bottom = y; }
  const first = runs.findIndex(Boolean), smooth = y => { let a = 0, b = 0, n = 0; for (let d = -42; d <= 42; d++) { const r = runs[y + d]; if (r) { a += r[0]; b += r[1]; n++; } } return [a / n, b / n]; };
  const stats = (list) => { const m = [0, 0, 0], s = [0, 0, 0]; for (const p of list) for (let c = 0; c < 3; c++) m[c] += p[c] / list.length; for (const p of list) for (let c = 0; c < 3; c++) s[c] += (p[c] - m[c]) ** 2 / list.length; return { m, s: s.map(Math.sqrt) }; };
  const A = [], B = [];
  for (let y = 130; y < 480; y += 4) for (let x = 240; x < 420; x += 4) { pick(art, x, y, px); if (px[3] > 250) A.push(px.slice(0, 3)); }
  for (let y = 110; y < 380; y += 4) { const [a, b] = hairRun(y); for (let x = a + 12; x < b - 12; x += 4) B.push([...pick(fox, x, y, [0, 0, 0])]); }
  const want = stats(A), have = stats(B);
  const edge = Float32Array.from(headA.subarray(0, HALF * 330), v => v > .5 ? 1e3 : 0);
  for (let n = 0; n < 2; n++) for (let q = 0; q < edge.length; q++) {
    const i = n ? edge.length - 1 - q : q, s = n ? -1 : 1; if (!edge[i]) continue;
    edge[i] = Math.min(edge[i], (edge[i - s] ?? 0) + 1, (edge[i - s * HALF] ?? 0) + 1, (edge[i - s * HALF - 1] ?? 0) + 1.41, (edge[i - s * HALF + 1] ?? 0) + 1.41);
  }

  const out = Buffer.alloc(W * H * 3, 218), front = await half(false), rear = await half(true);
  const set = (x, y, c, a = 1) => { const i = (y * W + x) * 3; for (let k = 0; k < 3; k++) out[i + k] = clamp(Math.round(mix(out[i + k], c[k], a)), 0, 255); };
  for (let y = 0; y < H; y++) for (let x = 0; x < HALF; x++) {
    const i = y * HALF + x, bx = BX - (x - CX);
    if (shape[i]) {
      set(x, y, front.subarray(i * 3, i * 3 + 3));
      if (bx >= HALF && bx < W && !(y >= 905 && !cloth[i])) set(bx, y, rear.subarray(i * 3, i * 3 + 3));
    }
    const a = headA[i];
    if (a > .02 && (shape[i] || a > .5)) set(x, y, headC.subarray(i * 3, i * 3 + 3), shape[i] ? a : 1);
  }
  for (let y = 880; y < H; y++) for (let x = HALF; x < W; x++) { // heels
    const i = (y * W + x) * 3, d = meera.data; if (y < 905 || !solid(x, y)) continue;
    const g = y * HALF + CX - (x - BX); if (cloth[g]) continue; set(x, y, [d[i], d[i + 1], d[i + 2]]);
  }
  for (let y = first; y <= bottom; y++) for (let x = 0; x < HALF; x++) {
    if (headA[y * HALF + x] <= .5) continue;
    const bx = BX - (x - CX), [a, b] = smooth(y), s0 = (x - a) / (b - a), t = .04 + .92 * (s0 < 0 ? -s0 : s0 > 1 ? 2 - s0 : s0), fy = mix(72, 384, (y - first) / (bottom - first)), [p, q] = hairRun(fy);
    const u = mix(q, p, t), s = [0, 0, 0];
    for (let k = 0; k < 40; k++) { pick(fox, mix(u, (p + q) / 2, k / 40), fy, s); if (s[2] < 105) break; }
    // Near the outline the back repeats the front, so no seam shows from the side.
    const f = y * HALF + x, w = (1 - step(4, 16, edge[f])) * (y > 215 ? step(50, 80, Math.abs(x - CX)) : 1);
    for (let c = 0; c < 3; c++) s[c] = mix(want.m[c] + (s[c] - have.m[c]) * want.s[c] / have.s[c], headC[f * 3 + c], w);
    set(bx, y, s);
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

// Remembers how deep the sculpted surface is, so the jewellery can rest on it.
const surface = new Map(), cell = (x, y, front) => Math.round(x / 3) + ',' + Math.round(y / 3) + front;
const depthNear = (x, y, front) => {
  for (let r = 0; r < 6; r++) {
    let best = null;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const v = surface.get(cell(x + a * 3, y + b * 3, front)); if (v !== undefined && (best === null || Math.abs(v) > Math.abs(best))) best = v; }
    if (best !== null) return best;
  }
  return 0;
};

function extras({ T, at, unit, headScale }) {
  const parts = [], u = unit * headScale, gold = '#dc9628';
  const shine = (g, power = 1) => { // painted light: warm top, dark underside, small highlight
    const n = g.attributes.normal, c = new Float32Array(n.count * 3), l = new T.Vector3(-.35, .75, .55).normalize(), v = new T.Vector3();
    for (let i = 0; i < n.count; i++) {
      const d = v.fromBufferAttribute(n, i).dot(l), s = .38 + .62 * clamp(d * .5 + .5), h = Math.max(0, d) ** 9 * power;
      c.set([s + h * .5, s * mix(.86, 1, clamp(d)) + h * .8, s * mix(.6, 1, clamp(d)) + h * 1.8], i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); return g;
  };
  const bake = (g, m) => { g.applyMatrix4(m); g.computeVertexNormals(); return g; };

  /* chain necklace */
  const path = t => {
    const c = Math.cos(t), x = 355 + 39 * Math.sin(t), y = 243 + 33 * Math.max(0, c) ** 1.25, w = clamp(Math.abs(c) / .45);
    return at(x, y, c > 0 ? mix(4, depthNear(x, y, true) + 2.2, w) : mix(4, depthNear(x, y, false) - 2.2, w), false);
  };
  const span = 2.05, track = []; let far = 0;
  for (let i = 0; i <= 240; i++) { const p = path(mix(-span, span, i / 240)); if (i) far += p.distanceTo(track.at(-1).p); track.push({ p, far }); }
  const count = 21;
  for (let i = 0; i < count; i++) {
    const want = far * (i + .5) / count, j = clamp(track.findIndex(q => q.far >= want), 1, 239), p = track[j].p;
    const along = track[j + 1].p.clone().sub(track[j - 1].p).normalize(), out = p.clone().sub(at(355, 258, 0, false)).setY(.02).normalize();
    out.addScaledVector(along, -out.dot(along)).normalize();
    const side = out.clone().cross(along), m = new T.Matrix4().makeBasis(along, side, out);
    m.multiply(new T.Matrix4().makeRotationX(i % 2 ? 1.05 : -.25)).setPosition(p);
    const link = new T.TorusGeometry(4.5 * unit, 1.95 * unit, 5, 7).scale(1.55, 1, 1);
    parts.push({ bone: 'Spine2', geometry: shine(bake(link, m)), color: gold });
  }

  /* drop earring */
  const spot = (x, y, lift) => at(x, y, depthNear(x, y, true) + lift);
  const stud = spot(455, 125, 3), ball = spot(449, 165, 5); ball.z = Math.max(ball.z, stud.z);
  const place = (g, p) => g.translate(p.x, p.y, p.z);
  parts.push({ bone: 'Head', geometry: shine(place(new T.SphereGeometry(4 * u, 9, 7), stud), .5), color: '#2b2438' });
  parts.push({ bone: 'Head', geometry: shine(place(new T.TorusGeometry(4.3 * u, 1.3 * u, 5, 12), stud)), color: gold });
  for (const [t, r] of [[.36, 2.4], [.6, 2.4]]) parts.push({ bone: 'Head', geometry: shine(place(new T.TorusGeometry(r * u, .8 * u, 4, 8).scale(.7, 1.6, 1), stud.clone().lerp(ball, t))), color: gold });
  parts.push({ bone: 'Head', geometry: shine(place(new T.SphereGeometry(9 * u, 12, 9), ball), 1.4), color: gold });

  /* a bangle on each wrist */
  for (const s of [-1, 1]) {
    const a = at(355 + s * 146, 370, 0, false), b = at(355 + s * 205, 471, 0, false), d = b.clone().sub(a).normalize();
    const m = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), d)).setPosition(a.lerp(b, .9));
    parts.push({ bone: s < 0 ? 'RightForeArm' : 'LeftForeArm', geometry: shine(bake(new T.TorusGeometry(13.5 * unit, 2.7 * unit, 6, 14), m)), color: gold });
  }

  /* long waves behind the shoulders */
  const tones = ['#431c06', '#95500f', '#c67c24', '#edb551'].map(c => new T.Color(c));
  const tone = v => { v = clamp(v) * 2.999; const i = v | 0; return tones[i].clone().lerp(tones[Math.min(3, i + 1)], v - i); };
  const lock = (points, radius, flat, seed) => {
    const line = new T.CatmullRomCurve3(points.map(p => at(355 + p[0], p[1], p[2]))), N = 12, M = 10, pos = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = line.getPoint(t), d = line.getTangent(t), out = new T.Vector3(p.x, 0, p.z - .02).normalize();
      out.addScaledVector(d, -out.dot(d)).normalize(); const side = d.clone().cross(out);
      const r = radius * u * (.35 + .65 * step(0, .3, t)) * (1 - step(.55, 1, t) * .93);
      for (let j = 0; j <= M; j++) {
        const a = j / M * Math.PI * 2, ridge = 1 + .1 * Math.sin(a * 3 + seed);
        const q = p.clone().addScaledVector(side, Math.cos(a) * r * ridge).addScaledVector(out, Math.sin(a) * r * flat * ridge);
        pos.push(q.x, q.y, q.z);
        const c = tone(.42 + .14 * Math.sin(a) + (j % M % 2 ? .17 : -.17) + .12 * Math.sin(j * 1.9 + seed * 3) + .24 * Math.sin(t * 12 + seed * 2 + Math.cos(a)) - .35 * (1 - step(.05, .4, t)));
        col.push(c.r, c.g, c.b);
        if (i < N && j < M) { const k = i * (M + 1) + j; idx.push(k, k + 1, k + M + 1, k + 1, k + M + 2, k + M + 1); }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push({ bone: 'Head', geometry: g });
  };
  for (const s of [-1, 1]) {
    lock([[s * 74, 175, -14], [s * 92, 222, -26], [s * 78, 262, -38], [s * 92, 298, -44], [s * 80, 322, -46]], 19, .7, s + 2);
    lock([[s * 44, 180, -38], [s * 58, 230, -48], [s * 42, 280, -52], [s * 56, 325, -54], [s * 44, 350, -52]], 20, .6, s + 5);
  }
  lock([[-14, 180, -46], [8, 235, -54], [-12, 290, -56], [8, 338, -56], [-6, 362, -54]], 22, .55, 1);
  return parts;
}

const sheet = {
  center: 355, backCenter: 992, top: 13, floor: 875, height: 1.72, headScale: 1.04, handScale: .9, hand: '#cd8846', split: 46,
  joints: { head: [355, 212], neck: [355, 232], shoulder: [284, 268], shoulderTop: [295, 236], armpit: [285, 322], elbow: [209, 370], wrist: [150, 471], hip: [316, 455], knee: [300, 655], ankle: [272, 815] },
  eyes: [[305, 123], [383, 121]], eyeSize: [23, 11],
  depth: { torso: .72, head: .9, arm: .95, leg: .95 },
  front: [[340, 167, 31, 23, 34, 1.3], [334, 154, 14, 10, 9], [345, 191, 24, 12, 7]], back: [[355, 110, 80, 60, 16]],
  depthAt: (x, y, { z, front }) => { surface.set(cell(x, y, front), z); return z; },
  extras,
};
export default { scale: 1.17, lid: '#c47f3e', sheet, drawing };
