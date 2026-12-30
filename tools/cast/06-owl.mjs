// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
// The drawing is composed here: the head and bow tie come from player6.webp, the suit from the
// fox drawing (reshaped and recoloured) and the legs from the raccoon drawing.
const W = 1536, H = 1024, U = H / 900, CX = 384, BX = 1152;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const curve = (pts, v) => { let i = 0; while (i < pts.length - 2 && v > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]]; return mix(a[1], b[1], step(a[0], b[0], v)); };
const ramp = (stops, t) => { let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const [a, b] = [stops[i], stops[i + 1]], q = clamp((t - a[0]) / (b[0] - a[0])); return [0, 1, 2].map(c => mix(a[1][c], b[1][c], q)); };
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const random = seed => () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };

const MUSTARD = [[-.1, [34, 15, 5]], [.2, [88, 45, 10]], [.5, [156, 88, 14]], [.8, [196, 120, 26]], [1.15, [232, 166, 62]]];
const BROWN = [[-.1, [24, 13, 9]], [.25, [62, 39, 27]], [.6, [98, 65, 45]], [1.1, [142, 102, 74]]];

/* head art: 4 px per pixel of player6.webp, cut at (60, 0) */
const HX = 640, HY = 15, HS = .3125, TOP = 12; // beak line, top of the tufts, scale onto the sheet
const headX = d => { const s = Math.sign(d), a = Math.abs(d), t = a - 200; if (t <= 0) return d; return s * (200 + (s < 0 ? t - .00041 * t * t : t + .00107 * t * t)); };
const headInv = d => { const s = Math.sign(d), e = Math.abs(d) - 200; if (e <= 0) return d; const k = s < 0 ? -.00041 : .00107; return s * (200 + (Math.sqrt(Math.max(0, 1 + 4 * k * e)) - 1) / (2 * k)); };
const place = (x, y) => [(CX + headX(x - HX) * HS) / U, (TOP + (y - HY) * HS) / U]; // head art -> 900 px sheet
const RINGS = [[487, 501, 88, 92], [793, 507, 81, 90]];
const LENSES = [[457, 472, 109, 108], [805, 476, 109, 108]]; // where the real ones sit: around the lids
const RUFF = 'M0,0H1160V700H1022L1006,748L978,735L950,778L918,752L890,814L846,772L825,834L762,792L738,822L692,822L638,870L590,802L540,844L456,792L432,830L386,772L345,810L292,738L240,782L206,738L186,768L152,716L112,738L60,730L0,700Z';
const BOW = 'M449,826L470,817L590,858H662L770,819L785,840L781,962L764,972L664,926L590,932L481,980L461,966Z';

async function drawing({ sharp, root }) {
  const art = root + '/public/art/', incoming = root + '/assets/textures/incoming/';
  const read = async (img, channels = 3) => { const s = channels === 4 ? img.ensureAlpha() : img.removeAlpha(); const { data, info } = await s.raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height, c: channels }; };
  const svg = (w, h, body) => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' + body + '</svg>');
  const matte = async (w, h, path) => (await read(sharp(svg(w, h, '<rect width="100%" height="100%" fill="#000"/><path fill="#fff" d="' + path + '"/>')))).d.filter((_, i) => i % 3 === 0);
  const get = (im, x, y, out) => { // bilinear
    x = clamp(x, 0, im.w - 1.01); y = clamp(y, 0, im.h - 1.01); const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = (Y * im.w + X) * im.c, r = im.w * im.c;
    for (let k = 0; k < im.c; k++) out[k] = (im.d[i + k] * (1 - u) + im.d[i + im.c + k] * u) * (1 - v) + (im.d[i + r + k] * (1 - u) + im.d[i + r + im.c + k] * u) * v;
    return out;
  };
  // Backdrop to alpha, with the edge colour spread outwards so no grey fringe survives.
  const cut = (im, keep = () => true) => {
    const { d, w, h } = im, out = new Uint8Array(w * h), stack = [], n = w * h;
    const plain = i => { const r = d[i * 3], g = d[i * 3 + 1], b = d[i * 3 + 2]; return Math.min(r, g, b) > 176 && Math.max(r, g, b) - Math.min(r, g, b) < 14; };
    const push = i => { if (!out[i] && plain(i)) { out[i] = 1; stack.push(i); } };
    for (let x = 0; x < w; x++) { push(x); push(n - w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) { const i = stack.pop(), x = i % w; if (x) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w); }
    for (let i = 0; i < n; i++) if (!keep(i % w, (i / w) | 0)) out[i] = 1;
    const dist = new Uint8Array(n);
    let edge = []; for (let i = 0; i < n; i++) if (out[i]) { dist[i] = 1; edge.push(i); }
    for (let k = 0; k < 3; k++) { const next = []; for (const i of edge) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && !dist[j]) { dist[j] = 1; next.push(j); } edge = next; }
    const data = Buffer.alloc(n * 4); let queue = [];
    for (let i = 0; i < n; i++) { data[i * 4 + 3] = out[i] ? 0 : 255; if (!dist[i]) { d.copy(data, i * 4, i * 3, i * 3 + 3); queue.push(i); } }
    const seen = Uint8Array.from(dist, v => v ? 0 : 1);
    for (let k = 0; k < 14; k++) { const next = []; for (const i of queue) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && !seen[j]) { seen[j] = 1; data.copy(data, j * 4, i * 4, i * 4 + 3); next.push(j); } queue = next; }
    return { d: data, w, h, c: 4 };
  };
  const sheet = new Float32Array(W * H * 4);
  const over = (i, r, g, b, a) => { const q = 1 - a; sheet[i] = sheet[i] * q + r * a; sheet[i + 1] = sheet[i + 1] * q + g * a; sheet[i + 2] = sheet[i + 2] * q + b * a; sheet[i + 3] = Math.max(sheet[i + 3], a); };

  /* ---- legs and shoes ---- */
  const legs = cut(await read(sharp(incoming + '00-raccoon-views.png')), (x, y) => y > 470);
  const p = [0, 0, 0, 0], weave = (x, y) => 1 + .09 * (noise(x, y) - .5) + .05 * Math.sin((x + ((y >> 3) & 1 ? y : -y)) * 1.6);
  const check = (x, y, sx) => 1 + .2 * Math.max(Math.exp(-((((x + sx * y * .09) % 34 + 34) % 34 - 17) ** 2) / .8), Math.exp(-(((y % 38) - 19) ** 2) / .8));
  for (const [mid, src] of [[CX, 394], [BX, 1137]]) for (let y = 486; y < 1010; y++) for (let x = mid - 220; x < mid + 220; x++) {
    get(legs, src + (x - mid) / 1.08, y, p); if (p[3] < 128) continue;
    const l = p[0] * .3 + p[1] * .59 + p[2] * .11;
    if (p[0] - p[2] < 34 && y < 950) { const c = ramp(BROWN, (l - 30) / 62), t = weave(x, y) * check(x - mid, y, x < mid ? 1 : -1); over((y * W + x) * 4, c[0] * t, c[1] * t, c[2] * t, 1); }
    else if (y > 900) over((y * W + x) * 4, p[0] * 1.08, p[1] * .98, p[2] * .85, 1);
  }

  /* ---- jacket, waistcoat and sleeves ---- */
  const lapel = [[370, 425], [446, 434], [533, 442], [587, 441], [654, 438], [702, 434], [760, 430], [800, 408], [830, 400]]; // y -> x of the jacket's front edge
  const lower = [[404, 802], [380, 803], [300, 797]];
  for (const [mid, file, sx] of [[CX, '01-fox-front.png', 478], [BX, '01-fox-back.png', 471]]) {
    const front = mid === CX, raw = await read(sharp(incoming + file)), im = cut(raw), q = [0, 0, 0, 0], soft = await read(sharp(incoming + file).blur(3.2));
    // Measure the torso and the gap beside it on every row (left half of the donor only).
    const E = [], M = [];
    for (let y = 0; y < im.h; y++) {
      const a = x => im.d[(y * im.w + x) * 4 + 3] > 128;
      if (y < 516) { E[y] = M[y] = sx - mix(321, 343, (y - 385) / 130); continue; }
      let x = sx - 30; while (x > 0 && a(x)) x--; E[y] = sx - x; let g = x; while (g > 0 && !a(g)) g--; M[y] = g > 5 ? sx - (g + x) / 2 : sx - x + 20;
    }
    const at = (v, y) => mix(v[clamp(y | 0, 0, im.h - 1)], v[clamp((y | 0) + 1, 0, im.h - 1)], y - (y | 0));
    const wide = (e, y) => y < 516 ? e * .66 + 40 : curve([[515, 129], [600, 119], [655, 121], [705, 127], [800, 137]], y);
    // Sleeve axis on the donor. The sleeves get fuller towards the elbow.
    const slope = d => 241 + Math.max(0, d - 122) * .55;
    for (let y = 222; y < 262; y++) for (let x = mid - 124; x < mid + 124; x++) over((y * W + x) * 4, 120, 68, 14, 1); // under the ruff
    const A = [330, 420], B = [140, 778], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ax = (B[0] - A[0]) / L, ay = (B[1] - A[1]) / L;
    for (let y = 241; y < 640; y++) for (let x = mid - 380; x < mid + 380; x++) {
      const acc = [0, 0, 0, 0]; if (y < slope(Math.abs(x - mid))) continue;
      for (const [ox, oy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
        const Y = 380 + (y + oy - 240) / .655, d = Math.abs(x + ox - mid), e = at(E, Y), w = wide(e, Y);
        let X = 0, yy = Y, ok = false, rim = step(.84, .97, d / w);
        if (d < w + .5 && (Y < 803 || (front && d < 64 && Y < 832))) { const u = d / w, k = clamp(w / (.95 * e), .75, 1.25); X = sx - e * (k * u + (1 - k) * u ** 3); ok = true; get(im, X, yy, q); if (q[3] < 128) ok = false; }
        if (!ok && d > w - 6) {
          X = sx - (d - 40) / .66;
          const t = (X - A[0]) * ax + (Y - A[1]) * ay, o = (X - A[0]) * -ay + (Y - A[1]) * ax, f = 1 + .32 * step(20, 150, t); rim = 1.1 * step(15, 34, Math.abs(o / f - 2)) * step(0, 60, t);
          X = A[0] + ax * t - ay * o / f; yy = A[1] + ay * t + ax * o / f;
          ok = t < L + 1 && (X < sx - at(M, yy) + 1 || yy < 516); if (ok) { get(im, X, yy, q); ok = q[3] > 128; }
        }
        if (!ok) continue;
        const r = q[0], g = q[1], b = q[2], lum = r * .3 + g * .59 + b * .11, b3 = get(soft, X, yy, p), smooth = p[0] * .3 + p[1] * .59 + p[2] * .11;
        let c;
        const cloth = b > g - 2 || lum < 46 || X < 260;
        if (!cloth) c = [r, g, b];
        else {
          const t = mix((mix(lum, Math.min(smooth, lum + 12), .5) - 22) / 50, .42, .8 * rim), edgeX = curve(lapel, yy);
          const isVest = front && X > edgeX && yy < 712, isLeg = yy > 806 || (front && X > edgeX - 2 && yy >= 690 && !(yy < 712 && isVest));
          c = ramp(isVest || isLeg ? BROWN : MUSTARD, isVest || isLeg || t < .55 ? t : .55 + (t - .55) * .55); const m = weave(x, y); c = c.map(v => v * m);
        }
        acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; acc[3]++;
      }
      if (acc[3] > 1) over((y * W + x) * 4, acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], 1);
    }
  }

  /* ---- shirt front, waistcoat neckline, pocket square ---- */
  const paint = async (body, blur = 0) => { const im = await read(blur ? sharp(svg(W, H, body)).blur(blur) : sharp(svg(W, H, body)), 4); for (let i = 0; i < W * H; i++) if (im.d[i * 4 + 3] && sheet[i * 4 + 3]) over(i * 4, im.d[i * 4], im.d[i * 4 + 1], im.d[i * 4 + 2], im.d[i * 4 + 3] / 255); };
  await paint('<defs><linearGradient id="s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#b39c84"/><stop offset=".45" stop-color="#e6d8c2"/><stop offset="1" stop-color="#d3c0a6"/></linearGradient></defs>'
    + '<path fill="#2c1a11" d="M334,236L340,290L384,339L428,290L434,236Z"/><path fill="url(#s)" d="M338,232L346,285L384,329L422,285L430,232Z"/>'
    + '<g stroke="#a48d74" stroke-width="1.3" fill="none"><path d="M384,270V326M374,270V314M394,270V314M364,270V303M404,270V303"/></g><g stroke="#f4ead9" stroke-width="1.2"><path d="M386,270V324M376,270V314M396,270V314M366,270V303M406,270V303"/></g>'
    + '<path fill="none" stroke="#8a5f43" stroke-width="2.2" d="M339,282L384,333L429,282"/><circle cx="384" cy="314" r="2.4" fill="#b98f55"/>', .5);
  await paint('<path fill="#5a3108" opacity=".7" d="M440,352L487,345L488,351L441,358Z"/><path fill="#cfb99d" d="M444,352L447,330L456,322L463,330L470,313L480,325L484,322L485,346Z"/><path fill="#f3e8d6" d="M447,350L450,333L456,325L461,349ZM464,348L466,331L470,317L476,346ZM478,345L480,328L484,325L484,344Z"/><path fill="#c68420" d="M440,351L488,344L488,347L440,354Z"/>', .6);

  /* ---- head ---- */
  const hw = 1160, hh = 1000, big = await read(sharp(await sharp(art + 'player6.webp').ensureAlpha().extract({ left: 60, top: 0, width: 290, height: 250 }).png().toBuffer()).resize(hw, hh, { kernel: 'lanczos3' }).sharpen({ sigma: 3, m1: .8, m2: 1.6 }), 4);
  { // Lift the painted spectacles off the face: real ones are added as geometry.
    const hole = new Uint8Array(hw * hh), list = [];
    for (let y = 380; y < 620; y++) for (let x = 370; x < 900; x++) {
      let on = Math.hypot(x - 584, y - 508) < 20 || Math.hypot(x - 704, y - 510) < 18;
      for (const [a, b, rx, ry] of RINGS) if (Math.abs(Math.hypot((x - a) / rx, (y - b) / ry) - 1) < .125) on = true;
      if (on) { hole[y * hw + x] = 1; list.push(y * hw + x); }
    }
    for (let c = 0; c < 3; c++) {
      const v = new Float32Array(hw * hh); for (let i = 0; i < v.length; i++) v[i] = big.d[i * 4 + c];
      for (let n = 0; n < 500; n++) for (const i of n & 1 ? list : list.slice().reverse()) v[i] += 1.7 * ((v[i - 1] + v[i + 1] + v[i - hw] + v[i + hw]) / 4 - v[i]);
      for (const i of list) big.d[i * 4 + c] = clamp(v[i] + 14 * (noise((i % hw) >> 2, (i / hw) >> 3) - .5), 0, 255);
    }
  }
  const ruff = await matte(hw, hh, RUFF), bow = await matte(hw, hh, BOW);
  const layer = (mask) => { // art -> sheet, averaged over 3 x 3 samples
    const out = new Float32Array(768 * 330 * 4), q = [0, 0, 0, 0];
    for (let y = 0; y < 330; y++) for (let x = 200; x < 568; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let k = 0; k < 9; k++) {
        const X = HX + headInv((x + (k % 3) / 3 + .17 - CX) / HS), Y = HY + (y + ((k / 3) | 0) / 3 + .17 - TOP) / HS;
        if (X < 0 || Y < 0 || X >= hw - 1 || Y >= hh - 1 || mask[(Y | 0) * hw + (X | 0)] < 128) continue;
        get(big, X, Y, q); if (q[3] < 150) continue;
        const gold = step(105, 190, q[0] - q[2]) * step(150, 215, q[0]) * (Y > 380 && Y < 520 && X > 350 && X < 910 ? 0 : 1); // orange rim light, not the irises
        r += q[0] * (1 - .2 * gold); g += q[1] * (1 - .31 * gold); b += mix(q[2], 78, .7 * gold); n++;
      }
      if (n) { const i = (y * 768 + x) * 4; out[i] = r / n; out[i + 1] = g / n; out[i + 2] = b / n; out[i + 3] = n / 9; }
    }
    return out;
  };
  const head = layer(ruff), tie = layer(bow);
  const flipped = new Float32Array(head.length);
  for (let y = 0; y < 330; y++) for (let x = 1; x < 768; x++) for (let c = 0; c < 4; c++) flipped[(y * 768 + x) * 4 + c] = head[(y * 768 + 768 - x) * 4 + c];
  { // Back of the head: rows of barred feathers inside the same outline. The tufts keep their painted feathers.
    const rnd = random(77), tones = ['#8a5a36', '#9c6c42', '#a97a4e', '#74492b', '#8f6340', '#b38657', '#7f5230'];
    let s = '<rect width="768" height="330" fill="#5f3d24"/>';
    const n1 = v => v.toFixed(1);
    for (let row = 32; row >= -1; row--) for (let n = -19; n <= 19; n++) {
      const y = 22 + row * 8.2 + (rnd() - .5) * 11, x = CX + n * 9.5 + (rnd() - .5) * 11, w = 5.5 + row * .12 + rnd() * 2.5, len = 24 + row * .55 + rnd() * 12;
      const a = -clamp((x - CX) * .3 * (1 - row / 60), -48, 48) + (rnd() - .5) * 26, tone = tones[(rnd() * tones.length) | 0], bend = (rnd() - .5) * 6;
      s += '<g transform="translate(' + n1(x) + ',' + n1(y) + ') rotate(' + n1(a) + ')"><path fill="#3d2414" opacity=".4" d="M0,-8C' + n1(w + 1.5) + ',0 ' + n1(w + 1) + ',' + n1(len * .6) + ' ' + n1(bend) + ',' + n1(len + 3) + 'C' + n1(-w - 1) + ',' + n1(len * .6) + ' ' + n1(-w - 1.5) + ',0 0,-8Z"/><path fill="' + tone + '" opacity=".9" d="M0,-8C' + n1(w) + ',0 ' + n1(w * .8) + ',' + n1(len * .6) + ' ' + n1(bend) + ',' + n1(len) + 'C' + n1(-w * .8) + ',' + n1(len * .6) + ' ' + n1(-w) + ',0 0,-8Z"/>'
        + (rnd() < .42 ? '<path fill="#3f2515" opacity="' + (.45 + rnd() * .35).toFixed(2) + '" d="M' + n1(-w * .55) + ',' + n1(len * .5) + 'Q' + n1(bend * .4) + ',' + n1(len * .34) + ' ' + n1(w * .55) + ',' + n1(len * .5) + 'Q' + n1(bend * .8) + ',' + n1(len * .82) + ' ' + n1(-w * .55) + ',' + n1(len * .5) + 'Z"/>' : '')
        + '<path stroke="#d3a873" stroke-width=".7" opacity="' + (.2 + rnd() * .3).toFixed(2) + '" fill="none" d="M' + n1(w * .3) + ',2Q' + n1(w * .5) + ',' + n1(len * .5) + ' ' + n1(bend) + ',' + n1(len * .92) + '"/></g>';
    }
    const plume = await read(sharp(svg(768, 330, s)).blur(.6));
    for (let y = 0; y < 330; y++) for (let x = 200; x < 568; x++) {
      const i = (y * 768 + x) * 4, j = (y * 768 + x) * 3; if (!flipped[i + 3]) continue;
      const dx = (x - CX) / 150, dy = (y - 150) / 125, tuft = step(6, -10, y - (95 - Math.max(0, Math.abs(x - CX) - 62) * .28)) * step(56, 74, Math.abs(x - CX));
      const rim = step(.72, 1.02, Math.hypot(dx, dy)), shade = 1.06 - .3 * step(.2, 1, dy) + .25 * step(.3, 1, -dy);
      for (let c = 0; c < 3; c++) { let v = plume.d[j + c] * shade; v = mix(v, flipped[i + c], Math.max(tuft, rim * .55 * step(230, 190, y))); flipped[i + c] = v; }
    }
  }
  // Contact shadow of the ruff on the suit, then the ruff itself.
  const shadow = async (mid, m) => {
    const a = Buffer.alloc(768 * 330); for (let i = 0; i < a.length; i++) a[i] = m[i * 4 + 3] * 255;
    const s = await sharp(a, { raw: { width: 768, height: 330, channels: 1 } }).blur(6).toColourspace('b-w').raw().toBuffer();
    for (let y = 8; y < 330; y++) for (let x = 200; x < 568; x++) { const i = (y * W + x + mid - CX) * 4; if (sheet[i + 3]) over(i, 30, 14, 6, s[(y - 8) * 768 + x] / 255 * .62); }
  };
  const lay = (mid, m) => { for (let y = 0; y < 330; y++) for (let x = 200; x < 568; x++) { const i = (y * 768 + x) * 4; if (m[i + 3] > .02) over((y * W + x + mid - CX) * 4, m[i], m[i + 1], m[i + 2], sheet[(y * W + x + mid - CX) * 4 + 3] ? m[i + 3] : m[i + 3] > .5 ? 1 : 0); } };
  await shadow(CX, tie); lay(CX, tie); await shadow(CX, head); lay(CX, head); await shadow(BX, flipped); lay(BX, flipped);

  const out = Buffer.alloc(W * H * 3, 218);
  for (let i = 0; i < W * H; i++) if (sheet[i * 4 + 3] > .5) {
    let [r, g, b] = [0, 1, 2].map(c => clamp(Math.round(sheet[i * 4 + c]), 0, 255));
    if (Math.min(r, g, b) > 185 && Math.max(r, g, b) - Math.min(r, g, b) < 18) b = Math.max(0, r - 20); // never mistake cloth for backdrop
    out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = b;
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

/* ------------------------------ solid ------------------------------ */
const cx = CX / U, eyes = [place(457, 455), place(805, 460)], faceY = place(0, 480)[1];
// Owls have a flat, dished face. A known shape also tells the spectacles and beak where to sit.
const face = (x, y) => 96 * Math.sqrt(Math.max(.05, 1 - .5 * ((x - cx) / 112) ** 2 - .42 * ((y - faceY) / 92) ** 2));

const sheet = {
  center: cx, backCenter: BX / U, top: 11, floor: 884, height: 1.72, headScale: 1.1, handScale: 1.04, hand: '#b98146', split: 12,
  joints: { head: [cx, 218], neck: [cx, 242], shoulder: [208, 240], shoulderTop: [216, 196], armpit: [225, 300], elbow: [150, 343], wrist: [106, 444], hip: [288, 440], knee: [272, 640], ankle: [245, 822] },
  eyes, eyeSize: [27, 17], depth: { torso: .8, head: .9, arm: .92, leg: .92 },
  front: [[cx, 330, 70, 80, 8]], back: [],
  // Pixels a hair outside the jacket's outline would otherwise count as sleeve and get dragged along.
  weightsAt(x, y, w) {
    if (y < 301 || y > 520 || Math.abs(x - cx) > 112.5 + (y - 299) * .28 || !(w.RightArm || w.LeftArm || w.RightForeArm || w.LeftForeArm)) return w;
    const out = {}, add = (n, v) => { if (v > .001) out[n] = (out[n] ?? 0) + v; }, hip = sheet.joints.hip[1], neck = sheet.joints.neck[1];
    const leg = step(hip - 22, hip + 58, y), names = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'], ys = [hip - 6, mix(hip, neck, .2), mix(hip, neck, .42), mix(hip, neck, .66), neck];
    add(x < cx ? 'RightUpLeg' : 'LeftUpLeg', leg);
    let i = 0; while (i < 3 && y < ys[i + 1]) i++;
    const t = clamp((ys[i] - y) / (ys[i] - ys[i + 1])); add(names[i], (1 - leg) * (1 - t)); add(names[i + 1], (1 - leg) * t);
    return out;
  },
  // Wire spectacles and a hooked beak.
  extras({ T, at }) {
    const mesh = (rows, cols, point, shade) => { // closed tubes: rows of rings
      const pos = [], col = [], index = [];
      for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) {
        const [x, y, z] = point(i / rows, j / cols * Math.PI * 2), v = at(x, y, z), s = shade(i / rows, j / cols * Math.PI * 2); pos.push(v.x, v.y, v.z); col.push(s, s, s);
        if (i < rows) { const a = i * cols + j, b = i * cols + (j + 1) % cols; index.push(a, b, a + cols, b, b + cols, a + cols); }
      }
      const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3)).setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
    };
    const wire = (path, rows, r) => mesh(rows, 7, (t, a) => {
      const p = path(t), n = path(t + .002), d = [0, 1, 2].map(i => n[i] - p[i]), l = Math.hypot(...d), [dx, dy] = [d[0] / l, d[1] / l], q = Math.hypot(dx, dy) || 1;
      return [p[0] - dy / q * r * Math.cos(a), p[1] + dx / q * r * Math.cos(a), p[2] + r * Math.sin(a)];
    }, (t, a) => .75 + .45 * Math.sin(a));
    const gold = '#c98d2c', out = [], rims = LENSES.map(([a, b, rx, ry]) => { const [x, y] = place(a, b), k = HS / U, s = Math.sign(x - cx), zi = face(x - s * rx * k, y) + 7, zo = face(x + s * rx * k, y) + 7; return { x, y, rx: rx * k, ry: ry * k, s, zi, zo, z: u => mix(zi, zo, (u + 1) / 2) }; });
    for (const r of rims) {
      out.push(wire(t => [r.x + r.rx * Math.cos(t * 2 * Math.PI), r.y + r.ry * Math.sin(t * 2 * Math.PI), r.z(r.s * Math.cos(t * 2 * Math.PI))], 40, 1.35));
      out.push(wire(t => [r.x + r.s * (r.rx + 34 * t), r.y - 4 - 5 * t, r.zo - 52 * t * t - 2 * t], 8, 1.15));
    }
    const [l, r] = rims, xa = l.x + l.rx, xb = r.x - r.rx;
    out.push(wire(t => [mix(xa, xb, t), mix(l.y, r.y, t) - 3 - 9 * Math.sin(Math.PI * t), mix(l.zi, r.zi, t) + 5 * Math.sin(Math.PI * t)], 12, 1.35));
    const y0 = place(0, 488)[1], y1 = place(0, 728)[1], base = face(cx, mix(y0, y1, .4));
    const beak = mesh(16, 14, (t, a) => {
      const w = curve([[0, 6.5], [.2, 9], [.42, 11.4], [.62, 9.4], [.84, 4.2], [1, .3]], t), ridge = 2 + 25 * Math.sin(Math.PI * (.08 + .62 * t)) - 5 * t ** 4, back = mix(-8, ridge - 2, t ** 2.2);
      const c = Math.cos(a), s = Math.sin(a);
      return [cx + w * Math.sign(c) * Math.abs(c) ** 1.15, mix(y0, y1, t) , base + mix((ridge + back) / 2, ridge, 0) + (ridge - back) / 2 * s];
    }, (t, a) => .6 + .7 * Math.max(0, Math.sin(a)) ** 3 + 2.6 * Math.exp(-(((t - .36) / .2) ** 2) - ((a - 1.3) / .3) ** 2));
    // Loose feathers over the sides and the crown, where a front/back drawing has no detail.
    const rnd = random(4242), pos = [], col = [], normal = [], index = [];
    const tones = ['#7a4c2c', '#8a5932', '#986740', '#663c23', '#815132', '#a2744a'].map(c => new T.Color(c)), bar = new T.Color('#3b2213');
    const feather = (surface, u, v, len, w, twist) => { // surface(u, v) -> pixels, v runs towards the tip
      const start = pos.length / 3, tone = tones[(rnd() * tones.length) | 0], dark = rnd() < .55;
      const P = (a, b, lift) => { const p = surface(a, b), q = surface(a + 2, b), r = surface(a, b + 2), e = [0, 1, 2].map(i => q[i] - p[i]), f = [0, 1, 2].map(i => r[i] - p[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = (Math.hypot(...n) || 1) * surface.sign; return [p.map((c, i) => c + n[i] / l * lift), n.map(c => c / l)]; };
      const rows = [[0, [0], -1.5], [.36, [-1, 0, 1], .8], [.7, [-.8, 0, .8], 1.8], [1, [0], 2.2]];
      rows.forEach(([q, side, lift], i) => { for (const s of side) {
        const [p, n] = P(u + s * w + twist * q, v + len * (q - (s && i === 1 ? .04 : 0)), lift + (s ? -.9 : .5)), m = at(...p); pos.push(m.x, m.y, m.z); normal.push(n[0], -n[1], n[2]);
        const c = tone.clone().multiplyScalar([.55, .85, 1, 1.25][i] * (s ? .9 : 1.05)); if (dark && i === 2) c.lerp(bar, s ? .55 : .85); col.push(c.r, c.g, c.b);
      } });
      for (const f of [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 5], [2, 5, 3], [3, 5, 6], [4, 7, 5], [5, 7, 6]]) index.push(...(surface.flip ? [f[0], f[2], f[1]] : f).map(i => start + i));
    };
    const round = z => Math.sqrt(1 - Math.min(.97, Math.abs(z) / 98) ** 2);
    for (const s of [-1, 1]) {
      const wide = s < 0 ? [[80, 114], [120, 129], [145, 133], [180, 132], [215, 127], [240, 121]] : [[80, 97], [96, 103], [120, 116], [145, 126], [170, 130], [195, 120], [240, 115]];
      const flank = (z, y) => [cx + s * curve(wide, y) * round(z), y, z]; flank.sign = s < 0 ? 1 : -1; flank.flip = s > 0;
      for (let row = 8; row >= 0; row--) for (let n = 0; n < 6; n++) feather(flank, 14 - (n + (row & 1) * .5) * 14 + (rnd() - .5) * 5, 88 + row * 13 + (rnd() - .5) * 6, 25 + rnd() * 8, 7 + rnd() * 1.5, -4 + (rnd() - .5) * 7);
    }
    const crown = (x, back) => { const z = 24 - back; return [cx + x, 37.5 + (x > 0 ? .0048 : .0025) * x * x + curve([[0, 0], [30, 5], [44, 12], [58, 24], [66, 36], [73, 48], [84, 74]], Math.abs(z)), z]; }; crown.sign = -1; crown.flip = true;
    for (let row = 6; row >= 0; row--) for (let n = 0; n < 8; n++) feather(crown, (n - 4 + (row & 1) * .5) * 13 + (rnd() - .5) * 4, row * 12 + (rnd() - .5) * 5, 22 + rnd() * 7, 7 + rnd() * 1.5, (rnd() - .5) * 7);
    const plumage = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3)).setAttribute('color', new T.Float32BufferAttribute(col, 3)).setAttribute('normal', new T.Float32BufferAttribute(normal, 3)); plumage.setIndex(index);
    // Shirt cuffs hide the joint between sleeve and hand.
    const cuffs = [-1, 1].map(s => {
      const [ex, ey] = sheet.joints.elbow, [wx, wy] = sheet.joints.wrist, l = Math.hypot(wx - ex, wy - ey), dx = (wx - ex) / l, dy = (wy - ey) / l;
      const profile = [[-9, 19], [6, 19.2], [7.5, 18], [6.5, 14.5], [4, 0]], pos = [], col = [], index = [];
      profile.forEach(([q, r], i) => { for (let j = 0; j < 18; j++) {
        const a = j / 18 * 2 * Math.PI, X = wx + dx * q - dy * r * Math.cos(a), Y = wy + dy * q + dx * r * Math.cos(a), v = at(s < 0 ? X : 2 * cx - X, Y, r * .95 * Math.sin(a), false), c = [1, 1, 1, .5, .2][i]; pos.push(v.x, v.y, v.z); col.push(c, c, c);
        if (i < 4) { const p = i * 18 + j, n = i * 18 + (j + 1) % 18; index.push(...(s < 0 ? [p, p + 18, n, n, p + 18, n + 18] : [p, n, p + 18, n, n + 18, p + 18])); }
      } });
      const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3)).setAttribute('color', new T.Float32BufferAttribute(col, 3)); geometry.setIndex(index); geometry.computeVertexNormals();
      return { bone: (s < 0 ? 'Right' : 'Left') + 'ForeArm', geometry, color: '#e3d3bb' };
    });
    return [...cuffs, { bone: 'Head', geometry: plumage }, ...out.map(geometry => ({ bone: 'Head', geometry, color: gold })), { bone: 'Head', geometry: beak, color: '#34303a' }];
  },
  depthAt(x, y, { z, front, head }) {
    if (front && y < 235) {
      const r = Math.hypot((x - cx) / 100, (y - faceY) / 78);
      z = mix(z, face(x, y), step(1, .55, r) * step(235, 205, y));
    }
    return z;
  },
};
export default { scale: 1.17, lid: '#c98d5a', sheet, drawing };
