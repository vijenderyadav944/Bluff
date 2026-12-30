// Raven: blue-black feathers, hooked beak, gold monocle, charcoal three-piece suit.
// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
// The drawing is composed from the raven card art (head), the fox suit (jacket, vest)
// and the raccoon sheet (trousers, shoes). Beak, monocle and chain are real geometry.
const W = 1536, H = 1024, S = H / 900, CX = 398, BX = 1138;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
// Piecewise linear lookup: [[x, y], ...]
const along = (list, v) => {
  if (v <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (v <= list[i][0]) return mix(list[i - 1][1], list[i][1], (v - list[i - 1][0]) / (list[i][0] - list[i - 1][0]));
  return list[list.length - 1][1];
};
const inPolygon = (p, x, y) => {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
  return on;
};
const random = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const luma = c => c[0] * .3 + c[1] * .59 + c[2] * .11;

// A picture with an inside mask, whose colours are spread outwards so edges never pick up the backdrop.
async function source(sharp, file, region) {
  let image = sharp(file).ensureAlpha();
  if (region) image = image.extract(region);
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, clear = data.some((v, i) => i % 4 === 3 && v < 10);
  const mask = new Uint8Array(w * h).fill(1);
  if (clear) for (let i = 0; i < w * h; i++) mask[i] = data[i * 4 + 3] > 200 ? 1 : 0;
  else {
    const stack = [], plain = i => { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; return Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 14; };
    const push = i => { if (mask[i] && plain(i)) { mask[i] = 0; stack.push(i); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) { const i = stack.pop(), x = i % w; if (x) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
  }
  const seen = new Uint8Array(w * h), queue = new Int32Array(w * h); let head = 0, tail = 0;
  const core = i => { const x = i % w; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = (i / w | 0) + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && !mask[Y * w + X]) return false; } return true; };
  for (let i = 0; i < w * h; i++) if (mask[i] && core(i)) { seen[i] = 1; queue[tail++] = i; }
  while (head < tail) { const i = queue[head++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j]) { seen[j] = 1; data.copyWithin(j * 4, i * 4, i * 4 + 3); queue[tail++] = j; } }
  const sample = (x, y) => {
    x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001);
    const X = x | 0, Y = y | 0, u = x - X, v = y - Y, out = [0, 0, 0];
    for (let c = 0; c < 3; c++) out[c] = mix(mix(data[(Y * w + X) * 4 + c], data[(Y * w + X + 1) * 4 + c], u), mix(data[((Y + 1) * w + X) * 4 + c], data[((Y + 1) * w + X + 1) * 4 + c], u), v);
    return out;
  };
  const inside = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1; };
  return { w, h, sample, inside };
}

/* ------------------------------- the head ------------------------------- */
// Head art is measured on a crop enlarged five times: x = (art - 90) * 5, y = art * 5.
const HEAD = .232, HEADTOP = 15 - 70 * HEAD;
const headY = y => (y - HEADTOP) / HEAD;
const axis = y => along([[60, 560], [250, 645], [400, 686], [500, 690], [900, 690], [1050, 648]], y);
// Distance from the centre line on the finished head -> on the art, whose left half is seen at an angle.
const unturn = d => along([[0, 0], [246, 290], [450, 640], [700, 1070]], d);
// Lower edge of the feathers: pointed locks over collar and shoulders.
const RUFF = [[-900, 0], [-900, 850], [60, 850], [112, 800], [150, 806], [166, 850], [215, 836], [238, 880], [288, 850], [318, 905], [352, 866], [392, 926], [420, 905], [468, 940], [492, 920], [534, 990], [566, 975], [604, 1016], [622, 1010], [650, 1052], [700, 1052], [700, 0]];
const BEAK = [[395, 575], [430, 575], [530, 588], [600, 545], [640, 495], [690, 478], [700, 478], [700, 935], [690, 935], [640, 870], [560, 770], [470, 672], [410, 625]];

function feathers(rows, seed, tone = 1) {
  const r = random(seed), out = [], defs = [];
  [[40, 38, 52], [48, 47, 66], [34, 31, 42], [56, 57, 78], [44, 38, 54]].forEach((c, i) => {
    const s = k => 'rgb(' + c.map(v => Math.round(clamp(v * k * tone, 0, 255))) + ')';
    defs.push('<linearGradient id="f' + i + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + s(.45) + '"/><stop offset=".6" stop-color="' + s(.95) + '"/><stop offset="1" stop-color="' + s(1.35) + '"/></linearGradient>');
  });
  for (const f of rows) {
    const L = f.length * (.8 + .5 * r()), B = f.width * (.8 + .4 * r()), a = f.angle + (r() - .5) * 18;
    out.push('<g transform="translate(' + f.x.toFixed(1) + ' ' + f.y.toFixed(1) + ') rotate(' + a.toFixed(1) + ')"><path d="M0 0C' + L * .25 + ' ' + -B + ' ' + L * .7 + ' ' + -B * .9 + ' ' + L + ' 0C' + L * .7 + ' ' + B * .9 + ' ' + L * .25 + ' ' + B + ' 0 0Z" fill="url(#f' + (r() * 5 | 0) + ')" stroke="rgb(15,13,20)" stroke-opacity=".55" stroke-width=".8"/><path d="M' + L * .3 + ' ' + -B * .45 + 'L' + L * .88 + ' ' + -B * .18 + '" stroke="rgb(112,116,148)" stroke-opacity="' + (.15 + .4 * r()).toFixed(2) + '" stroke-width="1" fill="none"/></g>');
  }
  return '<defs>' + defs.join('') + '</defs>' + out.join('');
}

async function drawing({ sharp, root }) {
  const art = await source(sharp, root + '/public/art/player3.webp');
  const suitFront = await source(sharp, root + '/assets/textures/incoming/01-fox-front.png');
  const suitBack = await source(sharp, root + '/assets/textures/incoming/01-fox-back.png');
  const legs = await source(sharp, root + '/assets/textures/incoming/00-raccoon-views.png');
  const rgb = new Float32Array(W * H * 3).fill(218), solid = new Uint8Array(W * H);
  const put = (x, y, c, a = 1) => { const i = y * W + x; for (let k = 0; k < 3; k++) rgb[i * 3 + k] = mix(rgb[i * 3 + k], c[k], a); solid[i] = 1; };
  const overlay = async (body, clip = () => true) => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '">' + body + '</svg>');
    const data = await sharp(svg).ensureAlpha().raw().toBuffer();
    for (let i = 0; i < W * H; i++) if (data[i * 4 + 3] && solid[i] && clip(i)) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = mix(rgb[i * 3 + k], data[i * 4 + k], data[i * 4 + 3] / 255);
  };

  /* cloth: keep the painted folds, change the dye */
  const cloth = (c, wine = 0) => {
    const l = Math.min(luma(c), 82 + luma(c) * .05), v = 17 + 36 * Math.pow(l / 48, .85);
    return [v * mix(.97, 1.3, wine), v * mix(.97, .72, wine), v * mix(1.2, .85, wine)];
  };

  /* trousers and shoes */
  for (const [cx, sx] of [[CX, 398], [BX, 1138]]) for (let y = 470; y < H; y++) for (let x = cx - 200; x < cx + 200; x++) {
    const u = sx + (x - cx) / 1.1, v = 550 + (y - 555) / .989;
    if (v < 490 || !legs.inside(u, v)) continue;
    const c = legs.sample(u, v), shoe = v > 928 ? step(12, 40, c[0] - c[2]) : 0, l = luma(c);
    put(x, y, cloth([l * .74, l * .74, l * .74]).map((q, k) => mix(q, [l * .55 + 4, l * .5 + 4, l * .53 + 6][k], shoe)));
  }

  /* jacket and vest */
  const Y = y => 232 + (y - 385) * .67, D0 = 126, K = .72;
  const vestEdge = y => along([[380, 44], [440, 44], [520, 37], [610, 31], [690, 36], [712, 40]], y);
  for (const [cx, sx, src, front] of [[CX, 474, suitFront, true], [BX, 471, suitBack, false]]) {
    const half = [];
    for (let y = 0; y < src.h; y++) { let d = 0; while (d < 240 && src.inside(sx - d - 1, y)) d++; half.push(d); }
    // Hair hides the top of the shoulders: use the cloth just below it instead.
    const hair = (x, y) => { const c = src.sample(x, y); return y < 415 && c[0] - c[2] > 52; };
    for (let y = 190; y < 560; y++) for (let x = cx - 330; x < cx + 330; x++) {
      const v = 385 + (y - 232) / .67, D = v < 515 ? D0 : half[Math.round(v)] ?? 0;
      const wide = along([[515, 170], [600, 153], [680, 156], [803, 178]], v), t = Math.abs(x - cx) / K;
      let d;
      if (t <= wide) d = v < 803 ? (t < 50 ? t / 1.111 : 45 + (t - 50) * (D - 45) / (wide - 50)) : -1;
      else { d = D0 + (t - wide) / 1.1; if (v >= 515) { d = D0 + (t - 170) / 1.1; if (d <= D + 3 || (v > 790 && d < 230)) d = -1; } }
      if (d < 0) continue;
      const own = front && d < 24 && v > 500 && x > cx;
      let u = own ? sx + d : sx - d;
      if ((u - 133) * -.47 + (v - 792) * .88 > 16) continue; // only a stub of the hand is needed
      const slope = 345 + (d - 48) * (386 - 345) / (156 - 48);
      let on = src.inside(u, v), w = v;
      if (d < 157 && v < 420) { on = v > slope; if (on) { let e = v; while (e < 430 && (hair(u, e) || !src.inside(u, e))) e++; if (e > v) w = e + 3 + (e - v) * .6; } }
      else if (v < 384 + (d - 157) * .8) on = false;
      if (!on) continue;
      let c = src.sample(u, w), l = luma(c);
      if (d < 90 && v < 425 && (l > 92 || c[0] - c[2] > 60)) { c = [70, 34, 54]; l = luma(c); } // scarf and fur
      const end = (u - 133) * -.47 + (v - 792) * .88 > -34;
      const cuff = end && d > 270 && l > 105 && c[1] > c[2] + 12 && c[0] - c[2] < 92 && c[1] / c[0] > .74, skin = end && d > 285 && !cuff && c[0] - c[2] > 70 && c[0] > 130;
      const vest = front && v > 380 && v < 712 && d < vestEdge(v) && v < along([[0, 688], [18, 712], [36, 698]], d) ? 1 : 0;
      put(x, y, cuff ? [l * .98, l * .94, l * .87] : skin ? [196, 186, 170] : cloth(c, vest * .6).map(q => q * (vest ? .82 : 1)));
    }
  }

  /* shirt, tie, pocket square, buttons */
  const wing = m => '<g transform="translate(' + CX + ' 0) scale(' + m + ' 1)">'
    + '<path d="M-2 252 L-36 206 L-54 212 C-52 240 -40 268 -31 283 L-4 256Z" fill="#15121a" opacity=".5" filter="url(#b3)"/>'
    + '<path d="M-1 249 L-38 200 L-52 206 C-51 234 -40 262 -32 277 C-24 266 -12 256 -1 249Z" fill="url(#collar)" stroke="#75695f" stroke-width="1"/>'
    + '<path d="M-6 250 C-16 257 -25 266 -31 274" stroke="#fff6e4" stroke-opacity=".6" stroke-width="1.6" fill="none"/></g>';
  const button = (x, y, r) => '<circle cx="' + x + '" cy="' + (y + 1.4) + '" r="' + (r + .8) + '" fill="#0d0a10" opacity=".6"/><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="url(#button)"/><circle cx="' + (x - 1) + '" cy="' + y + '" r=".8" fill="#1a1214"/><circle cx="' + (x + 1.2) + '" cy="' + y + '" r=".8" fill="#1a1214"/>';
  await overlay('<defs><filter id="b1"><feGaussianBlur stdDeviation="1"/></filter><filter id="b3"><feGaussianBlur stdDeviation="3"/></filter><filter id="b6"><feGaussianBlur stdDeviation="7"/></filter>'
    + '<linearGradient id="collar" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a99c8e"/><stop offset=".5" stop-color="#e2d8c8"/><stop offset="1" stop-color="#cbbfae"/></linearGradient>'
    + '<linearGradient id="shirt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d8379"/><stop offset=".25" stop-color="#d9cfc0"/><stop offset=".75" stop-color="#d9cfc0"/><stop offset="1" stop-color="#8d8379"/></linearGradient>'
    + '<linearGradient id="tie" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a1519"/><stop offset=".4" stop-color="#5e2d30"/><stop offset=".6" stop-color="#4b2328"/><stop offset="1" stop-color="#211015"/></linearGradient>'
    + '<radialGradient id="button" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#b08a52"/><stop offset=".6" stop-color="#6b4a2c"/><stop offset="1" stop-color="#2e1d14"/></radialGradient></defs>'
    // shirt front in the vest opening
    + '<path d="M' + (CX - 52) + ' 196 L' + (CX + 52) + ' 196 C' + (CX + 46) + ' 240 ' + (CX + 22) + ' 280 ' + CX + ' 302 C' + (CX - 22) + ' 280 ' + (CX - 46) + ' 240 ' + (CX - 52) + ' 196Z" fill="#0e0b12" opacity=".7" filter="url(#b3)"/>'
    + '<path d="M' + (CX - 46) + ' 196 L' + (CX + 46) + ' 196 C' + (CX + 41) + ' 238 ' + (CX + 20) + ' 276 ' + CX + ' 298 C' + (CX - 20) + ' 276 ' + (CX - 41) + ' 238 ' + (CX - 46) + ' 196Z" fill="url(#shirt)"/>'
    // tie
    + '<path d="M' + (CX - 8) + ' 262 L' + (CX + 8) + ' 262 C' + (CX + 12) + ' 276 ' + (CX + 13) + ' 284 ' + (CX + 11) + ' 288 L' + CX + ' 300 L' + (CX - 11) + ' 288 C' + (CX - 13) + ' 284 ' + (CX - 12) + ' 276 ' + (CX - 8) + ' 262Z" fill="url(#tie)" stroke="#170b0f" stroke-width="1"/>'
    + '<path d="M' + (CX - 14) + ' 243 C' + (CX - 6) + ' 240 ' + (CX + 6) + ' 240 ' + (CX + 14) + ' 243 L' + (CX + 9) + ' 264 C' + (CX + 4) + ' 267 ' + (CX - 4) + ' 267 ' + (CX - 9) + ' 264Z" fill="url(#tie)" stroke="#170b0f" stroke-width="1"/>'
    + '<path d="M' + (CX - 6) + ' 246 L' + (CX - 3) + ' 261 M' + (CX - 4) + ' 270 L' + (CX - 6) + ' 286" stroke="#9a5a56" stroke-opacity=".55" stroke-width="2" filter="url(#b1)" fill="none"/>'
    + wing(1) + wing(-1)
    // pocket square on the character's left breast
    + '<path d="M' + (CX + 66) + ' 301 L' + (CX + 102) + ' 296 L' + (CX + 102) + ' 300 L' + (CX + 66) + ' 305Z" fill="#17131b"/><path d="M' + (CX + 66) + ' 305 L' + (CX + 102) + ' 300" stroke="#6b6270" stroke-width="1" opacity=".7"/>'
    + '<path d="M' + (CX + 69) + ' 301 L' + (CX + 74) + ' 283 L' + (CX + 81) + ' 291 L' + (CX + 90) + ' 277 L' + (CX + 100) + ' 296Z" fill="url(#collar)" stroke="#6f6459" stroke-width=".8"/><path d="M' + (CX + 81) + ' 291 L' + (CX + 83) + ' 299 M' + (CX + 90) + ' 279 L' + (CX + 91) + ' 297" stroke="#8d8174" stroke-width="1.2" fill="none"/>'
    + [[4, 529], [4, 569], [4, 611], [5, 654]].map(([d, y]) => button(CX + d * .8, Y(y), 4.6)).join('') + button(CX - 36, Y(610), 5.4) + button(CX + 36, Y(610), 5.4)
    // shade below the jacket hem
    + [CX, BX].map(c => '<rect x="' + (c - 126) + '" y="513" width="252" height="13" fill="#08060a" opacity=".55" filter="url(#b3)"/>').join(''));

  /* head */
  const headMask = new Uint8Array(W * H), edgeOf = [];
  const place = (x, y, cx) => { const v = headY(y + .5), d = Math.abs(x + .5 - cx) / HEAD, u = axis(v) - unturn(d); return [u, v]; };
  for (let y = 8; y < 270; y++) for (const cx of [CX, BX]) for (let x = cx - 130; x < cx + 130; x++) {
    const [u, v] = place(x, y, cx);
    if (v < 60 || (v < 92 && Math.abs(u - axis(v)) < 60 && v < 86) || !art.inside(90 + u / 5, v / 5) || !inPolygon(RUFF, u, v)) continue;
    headMask[y * W + x] = 1;
  }
  for (let y = 0; y < H; y++) { let a = 1e9; for (let x = 0; x < W / 2; x++) if (headMask[y * W + x]) { a = x; break; } edgeOf.push(CX - a); }
  // soft shadow the feathers cast on the suit
  {
    const shade = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) if (headMask[i] && i + 7 * W < W * H) shade[i + 7 * W] = 255;
    const { data } = await sharp(Buffer.from(shade.map(v => v)), { raw: { width: W, height: H, channels: 1 } }).blur(6).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < W * H; i++) if (solid[i]) for (let k = 0; k < 3; k++) rgb[i * 3 + k] *= 1 - .72 * data[i] / 255;
  }
  const beakArea = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (headMask[i]) {
    const x = i % W, y = i / W | 0, front = x < W / 2;
    let [u, v] = place(x, y, front ? CX : BX);
    // slightly larger eyes read better across the table
    const near = 1 - .24 * (1 - step(35, 120, Math.hypot(u - 480, v - 482)));
    if (front) { u = 480 + (u - 480) * near; v = 482 + (v - 482) * near; }
    const c = art.sample(90 + u / 5, v / 5);
    if (front && inPolygon(BEAK, u, v)) { beakArea[i] = 1; put(x, y, [24, 21, 29]); continue; }
    if (!front) { put(x, y, [27, 24, 34]); continue; }
    // Tame the orange rim light, it would smear down the sides. Lift the blacks a little.
    const l = luma(c), eye = Math.hypot(u - 480, (v - 480) * 1.4) < 72, orange = step(24, 70, c[0] - c[2]);
    if (eye && orange > 0) { put(x, y, [c[0] * 1.12, c[1] * mix(1, 1.04, orange), c[2] * mix(1, .35, orange)]); continue; }
    const top = 1 - step(150, 260, v), glow = eye ? 0 : orange * mix(.93, 1, top), dim = [l * mix(.34, .27, top) + 12, l * mix(.28, .25, top) + 11, l * mix(.34, .34, top) + 15];
    const [R, G, B] = c.map((q, k) => mix(q, dim[k], glow) * 1.22 + 7), cool = 1 - orange;
    put(x, y, [R * mix(1, .84, cool), G * mix(1, .97, cool), B * mix(1, 1.08, cool) + 3]);
  }
  /* plumage behind the head and under the beak */
  const back = [], r = random(11);
  for (let y = 225; y > 8; y -= 9) { const w = edgeOf[y] > 0 && edgeOf[y] < 400 ? edgeOf[y] : 40; const n = Math.ceil(w / 8); for (let k = -n; k <= n; k++) { const d = k * 8 + (r() - .5) * 6 + (((y / 9) | 0) & 1) * 4; back.push({ x: BX + d, y: y + (r() - .5) * 6, angle: 90 - d * .42 * (1 - y / 420), length: 25, width: 6.5 }); } }
  await overlay(feathers(back, 5), i => headMask[i] && i % W > W / 2);
  const under = [];
  for (let y = 215; y > 95; y -= 8) for (let k = -7; k <= 7; k++) under.push({ x: CX + k * 7 + (r() - .5) * 5, y, angle: 90 - k * 5, length: 19, width: 4.6 });
  await overlay(feathers(under, 9, .72), i => beakArea[i]);
  // a little sheen on the crown and nape, darker towards the neck
  await overlay('<defs><radialGradient id="s"><stop offset="0" stop-color="#8f9ccc" stop-opacity=".22"/><stop offset="1" stop-color="#8f9ccc" stop-opacity="0"/></radialGradient></defs><ellipse cx="' + BX + '" cy="80" rx="75" ry="60" fill="url(#s)"/>', i => headMask[i]);

  const noise = random(3), out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { const n = solid[i] ? (noise() - .5) * 5 : 0; for (let k = 0; k < 3; k++) out[i * 3 + k] = solid[i] ? clamp(rgb[i * 3 + k] + n, 0, 255) : 218; }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

/* ---------------------------- beak and monocle --------------------------- */
const C = CX / S, EYE = [39.3, 96.5];
const surface = new Map(); // front depth of the finished body, noted while it is being built
const key = (x, y) => Math.round(x / 4) + ',' + Math.round(y / 4);
const rear = new Map(), girth = new Map(); // depth of the back, half width of the head per row
function depthAt(x, y, { z, front, head }) {
  if (!front) rear.set(key(x, y), Math.min(z, rear.get(key(x, y)) ?? 1e9));
  if (head > .3) girth.set(Math.round(y / 4), Math.max(Math.abs(x - C), girth.get(Math.round(y / 4)) ?? 0));
  if (front) surface.set(key(x, y), Math.max(z, surface.get(key(x, y)) ?? -1e9)); return z; }
const front = (x, y) => { let best = 0; for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) best = Math.max(best, surface.get(key(x + dx, y + dy)) ?? 0); return best; };

function extras({ T, at, unit, headScale }) {
  const list = [], u = unit * headScale;
  const shape = (rows, cols, point, paint) => {
    const g = new T.BufferGeometry(), p = [], c = [], index = [], q = new T.Color();
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const [x, y, z] = point(i / rows, j / cols * 2 - 1); p.push(...at(C + x, y, z)); q.set('rgb(' + paint(i / rows, j / cols * 2 - 1).map(v => Math.round(clamp(v, 0, 255))) + ')'); c.push(q.r, q.g, q.b);
      if (i < rows && j < cols) { const a = i * (cols + 1) + j, b = a + cols + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(index); g.computeVertexNormals();
    list.push({ bone: 'Head', geometry: g });
  };
  const spline = pts => { const v = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))); return t => v.getPoint(clamp(t)); };
  const base = front(C, 108);
  // [half width, y, z in front of the face]
  const ridge = spline([[0, 96, -16], [0, 101, 8], [0, 112, 32], [0, 134, 52], [0, 160, 60], [0, 186, 53]]);
  const lip = spline([[35, 122, -26], [31, 128, -4], [24, 137, 16], [16, 149, 33], [8.5, 165, 46], [.6, 187, 52]]);
  shape(18, 16, (t, a) => {
    const r = ridge(t), l = lip(t), q = Math.sin(a * Math.PI / 2), s = Math.sign(q) * Math.pow(Math.abs(q), 1.25), c = Math.pow(Math.cos(a * Math.PI / 2), .8);
    return [l.x * s, mix(l.y, r.y, c), base + mix(l.z, r.z, c)];
  }, (t, a) => {
    const d = Math.abs(a), shine = Math.exp(-(((a + .16) / .13) ** 2)) * step(.12, .4, t) * (1 - step(.8, 1, t)), v = 74 - 26 * d - 18 * step(.72, 1, t) + 74 * shine - 16 * Math.exp(-(((t - .2 - .05 * d) / .025) ** 2)) + 8 * (1 - step(.12, .2, t));
    const lipShade = 1 - .45 * step(.86, 1, d);
    return [v * lipShade, v * .97 * lipShade, v * 1.08 * lipShade + 2];
  });
  // underside of the upper beak and the lower beak
  shape(8, 2, (t, a) => { const l = lip(t); return [l.x * -a, l.y - 1, base + l.z - 1]; }, () => [26, 18, 22]);
  shape(10, 8, (t, a) => {
    const l = lip(t * .8), s = Math.sin(a * Math.PI / 2), c = Math.cos(a * Math.PI / 2), drop = 14 * Math.sqrt(1 - t);
    return [-l.x * .9 * s * (1 - t ** 5), l.y - .5 + drop * c, base + l.z - 2 - 5 * c - 3 * t];
  }, (t, a) => { const v = 46 - 14 * Math.abs(a); return [v, v * .96, v * 1.08]; });
  // nostrils
  for (const m of [-1, 1]) {
    const g = new T.SphereGeometry(1, 6, 5), r = ridge(.24), l = lip(.24);
    g.scale(2 * u, 2.6 * u, 5 * u); g.rotateX(.6); g.rotateY(m * .35);
    const p = at(C + m * l.x * .66, mix(l.y, r.y, .72), base + mix(l.z, r.z, .72)); g.translate(p.x, p.y, p.z);
    list.push({ bone: 'Head', geometry: g, color: '#0b090d' });
  }
  /* loose feathers over the seam between face and nape, so the outline is ruffled from every side */
  {
    const r = random(21), p = [], n = [], c = [], index = [], q = new T.Color(), mid = at(C, 105, 0), V = T.Vector3;
    const w = y => (girth.get(Math.round(y / 4)) ?? girth.get(Math.round(y / 4) - 1) ?? 0);
    const nape = (x, y) => { let b = 0; for (const e of [0, 4, -4]) b = Math.min(b, rear.get(key(x - e, y)) ?? 0); return b; };
    for (let y = 19; y < 186; y += y < 32 ? 4.5 : 9) for (const m of [-1, 1]) for (let f = y < 32 ? 4 : 64; f <= 134; f += y < 32 ? 14 : 12) {
      const crown = y < 32 && f < 60;
      const yy = y + (r() - .5) * 6, a = (f + (r() - .5) * 9) * Math.PI / 180, wide = Math.min(w(yy), 92);
      if (wide < 20) continue;
      const dx = m * wide * Math.sin(a) * .97, z = Math.abs(f - 90) < 17 ? Math.cos(a) * wide * .7 : a < Math.PI / 2 ? front(C + dx, yy) : nape(C + dx, yy);
      const root = at(C + dx, yy, z * .95), out = root.clone().sub(mid); out.y *= crown ? 1.3 : .6; out.normalize();
      const flow = new V(m * .25, -1, -.55 - .25 * r()); flow.addScaledVector(out, -flow.dot(out)).normalize();
      const side = new V().crossVectors(flow, out).normalize(), L = (19 + 9 * r()) * u, B = (crown ? 2.9 : 4.5 + 1.7 * r()) * u, start = p.length / 3;
      const blue = (crown ? 1 : f > 98 ? .6 : .7) + .6 * r(), rust = r() < .22 && f < 100 ? .6 : 0;
      for (const [t, b] of [[0, .5], [.4, 1], [.75, .7], [1, 0]]) for (const e of [-1, 1]) {
        const v = root.clone().addScaledVector(flow, L * t).addScaledVector(side, B * b * e).addScaledVector(out, (.6 + (crown ? 1.2 : 3.4) * t * t) * u);
        p.push(...v); n.push(...out.clone().addScaledVector(side, e * .5).normalize());
        const k = blue * (.55 + .75 * t) * (e < 0 ? .8 : 1.08), g = rust * step(.55, 1, t);
        q.set('rgb(' + [mix(36 * k, 98, g), mix(35 * k, 64, g), mix(68 * k, 50, g)].map(Math.round) + ')'); c.push(q.r, q.g, q.b);
      }
      for (let i = 0; i < 3; i++) { const s = start + i * 2; index.push(s, s + 1, s + 2); if (i < 2) index.push(s + 1, s + 3, s + 2); }
    }
    const g = new T.BufferGeometry();
    for (const [name, list] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(name, new T.Float32BufferAttribute(list, 3));
    g.setIndex(index); list.push({ bone: 'Head', geometry: g });
  }
  /* shirt cuffs over the joint between sleeve and hand */
  for (const [m, bone] of [[-1, 'RightForeArm'], [1, 'LeftForeArm']]) {
    const wrist = at(C + m * (C - 92), 443, 0, false), elbow = at(C + m * (C - 161), 331, 0, false), dir = wrist.clone().sub(elbow).normalize();
    const g = new T.LatheGeometry([[19, -9], [19.9, -1], [19.7, 4.5], [17.3, 5.5], [14.5, 4], [11, -2]].map(([a, b]) => new T.Vector2(a * unit, b * unit)), 16);
    const p = g.attributes.position, shade = [];
    for (let i = 0; i < p.count; i++) { const s = Math.hypot(p.getX(i), p.getZ(i)) < 16 * unit ? .3 : 1; shade.push(s, s, s); }
    g.setAttribute('color', new T.Float32BufferAttribute(shade, 3)); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir)); g.translate(wrist.x, wrist.y, wrist.z);
    list.push({ bone, geometry: g, color: '#d8cebf' });
  }
  /* monocle */
  const [ex, ey] = EYE, R = 18, turn = .3, z = Math.max(front(C + ex, ey), front(C + ex - 10, ey) - 4) + 6, centre = at(C + ex, ey + .5, z);
  const gold = (g, dark = .55) => {
    const n = g.attributes.normal, c = [];
    for (let i = 0; i < n.count; i++) { const v = dark + .75 * clamp(n.getY(i) * .6 + n.getZ(i) * .5 + .15); c.push(v, v * .97, v * .9); }
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); return g;
  };
  const ring = new T.TorusGeometry(R * u, 1.9 * u, 6, 32); ring.rotateY(turn); ring.computeVertexNormals(); ring.translate(centre.x, centre.y, centre.z);
  list.push({ bone: 'Head', geometry: gold(ring), color: '#f0b850' });
  // chain: from the rim, over the feathers, to the lapel
  const from = centre.clone().add(new T.Vector3(3 * u, -(R + 2) * u, 1 * u));
  const lapel = [C + 50, 262], to = at(lapel[0], lapel[1], front(...lapel) + 2, false);
  const clear = [[.2, 128], [.45, 165], [.7, 205]].map(([t, y]) => { const p = from.clone().lerp(to, t); p.z = Math.max(p.z, at(C + 42, y, front(C + 42, y) + 5, y < 172).z); return p; });
  const path = new T.CatmullRomCurve3([from, ...clear, to]), links = Math.round(path.getLength() / (4.4 * u));
  for (let i = 0; i <= links; i++) {
    const p = path.getPointAt(i / links), d = path.getTangentAt(i / links), g = new T.TorusGeometry(1.9 * u, .66 * u, 3, 6);
    g.scale(.72, 1.35, 1); g.rotateY(i & 1 ? 1.2 : -.35); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), d)); g.translate(p.x, p.y, p.z); g.computeVertexNormals();
    list.push({ bone: 'Head', geometry: gold(g, .6), color: '#e0a640' });
  }
  return list;
}

export default {
  scale: 1.18,
  lid: '#22202c',
  sheet: {
    center: CX / S, backCenter: BX / S, top: 13, floor: 884, height: 1.75,
    headScale: 1.12, handScale: 1.08, hand: '#302f42', split: 12,
    joints: {
      head: [350, 172], neck: [350, 206], shoulder: [234, 231], shoulderTop: [258, 194], armpit: [242, 281],
      elbow: [161, 331], wrist: [92, 443], hip: [300, 440], knee: [284, 643], ankle: [253, 822],
    },
    eyes: [[C - EYE[0], EYE[1]], [C + EYE[0], EYE[1]]], eyeSize: [15.3, 10.5],
    depth: { torso: .72, head: .88, arm: .95, leg: .92 },
    front: [[350, 84, 50, 9, 6], [350, 300, 70, 90, 6]],
    back: [[350, 90, 60, 55, 8]],
    depthAt, extras,
  },
  drawing,
};
