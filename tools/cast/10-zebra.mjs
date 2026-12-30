// Zebra: silver high-neck gown, striped arms, quiff, gold hoops and bangles. See sculpt.mjs for the point format.
// The drawing is made here: the portrait's face is unwrapped to a straight front view, the body is an A-pose
// donor repainted with striped fur and sequins.
import path from 'node:path';

const W = 1536, H = 1024, U = H / 900, CX = 404, BX = 1129, EYE = 158, DROP = 58;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [0, 1, 2].map(i => mix(a[i], b[i], t));
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => {
  const X = Math.floor(x), Y = Math.floor(y), u = step(0, 1, x - X), v = step(0, 1, y - Y);
  return mix(mix(hash(X, Y), hash(X + 1, Y), u), mix(hash(X, Y + 1), hash(X + 1, Y + 1), u), v);
};
const curve = (pts, y) => { // smooth interpolation through [y, value]
  if (y <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) return mix(pts[i - 1][1], pts[i][1], step(pts[i - 1][0], pts[i][0], y));
  return pts.at(-1)[1];
};
const within = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if (b > y !== q > y && x < (p - a) * (y - b) / (q - b) + a) c = !c; } return c; };

// Portrait pixel -> place on the straight face (origin between the eyes).
const LAND = [
  [[158.5, 138.5], [-37, 0]], [[232.5, 114], [37, 0]], [[140, 142], [-57, -3]], [[168, 140], [-19, 6]], [[208, 129], [16, 7]], [[250, 104], [57, -4]],
  [[182, 133], [-1, 14]], [[192, 152], [2, 36]], [[194, 163], [13, 48]], [[165, 173], [-14, 48]], [[159, 165], [-25, 42]], [[204, 163], [25, 44]],
  [[176, 193], [-13, 70]], [[203, 184], [14, 69]], [[225.7, 161.7], [40, 52]], [[194, 208], [0, 92]], [[217, 200], [27, 85]], [[273, 178], [55, 56]],
  [[288, 140], [66, 16]], [[293, 126], [67, 0]], [[138, 128], [-62, -12]], [[138, 152], [-63, 22]], [[146, 180], [-50, 55]], [[160, 196], [-31, 80]],
  [[185, 68], [-3, -60]], [[217, 60], [26, -66]], [[290, 5], [82, -126]], [[250, 57], [45, -74]], [[290, 77], [74, -58]], [[115, 28], [-80, -112]], [[105, 77], [-84, -62]],
  [[193, 3], [0, -138]], [[147, 13], [-44, -124]], [[253, 27], [40, -114]], [[75, 88], [-118, -38]], [[90, 125], [-106, -6]], [[127, 133], [-74, 2]],
  [[322, 87], [88, -44]], [[320, 137], [82, 6]],
];
const KEEP = [[194, 210], [206, 208.5], [220, 200], [247, 190], [270, 179], [272, 168], [272, 155], [280, 143], [289, 135], [294, 122], [293, 104], [292, 84], [303, 66], [310, 40], [306, 0], [60, 0], [60, 150], [126, 135], [139, 133], [137.5, 152], [142, 168], [147, 181], [160, 196.5], [176, 206]];
function plate(points) { // thin-plate spline: place on the face -> portrait pixel
  const n = points.length, k = r => r ? r * r * Math.log(r) : 0, A = [];
  for (let i = 0; i < n + 3; i++) A.push(new Float64Array(n + 5));
  points.forEach(([s, t], i) => {
    points.forEach(([, q], j) => { A[i][j] = k(Math.hypot(t[0] - q[0], t[1] - q[1])) + (i === j ? 30 : 0); });
    [1, t[0], t[1]].forEach((v, c) => { A[i][n + c] = v; A[n + c][i] = v; });
    A[i][n + 3] = s[0]; A[i][n + 4] = s[1];
  });
  for (let c = 0; c < n + 3; c++) {
    let p = c; for (let r = c; r < n + 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n + 3; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let j = c; j < n + 5; j++) A[r][j] -= f * A[c][j]; }
  }
  const w = A.map((r, i) => [r[n + 3] / r[i], r[n + 4] / r[i]]);
  return (x, y) => { const o = [0, 0]; for (let a = 0; a < 2; a++) { o[a] = w[n][a] + w[n + 1][a] * x + w[n + 2][a] * y; } points.forEach(([, q], i) => { const v = k(Math.hypot(x - q[0], y - q[1])); o[0] += w[i][0] * v; o[1] += w[i][1] * v; }); return o; };
}

const PALE = [188, 168, 158], DARK = [50, 39, 39], SILVER = [136, 128, 126];
// Fur strokes run along (dx, dy).
const strokes = (x, y, dx, dy) => { const a = x * dx + y * dy, b = -x * dy + y * dx; return .55 * noise(a * .13, b * .75) + .45 * noise(a * .3 + 40, b * 1.3); };
const fur = (dark, x, y, dx, dy, shade) => { const s = strokes(x, y, dx, dy); return mix3(PALE, DARK, dark).map(v => v * shade * (.84 + .32 * s) + dark * 10 * s); };
const band = v => step(-.18, .18, v); // stripe edge
const ARM = [[CX - 30, 262], [CX - 92, 284], [CX - 122, 330], [CX - 166, 410], [CX - 234, 526], [CX - 300, 640]];
function along(x, y) { // position along the arm and distance from its axis
  let best = 1e9, sum = 0, all = 0, pos = 0, X = 0, Y = 0;
  for (let i = 1; i < ARM.length; i++) {
    const [ax, ay] = ARM[i - 1], [bx, by] = ARM[i], l = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / l, dy = (by - ay) / l;
    const t = clamp((x - ax) * dx + (y - ay) * dy, 0, l), d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
    const w = 1 / (d + 3) ** 4; all += w; pos += w * (sum + t); X += w * dx; Y += w * dy;
    best = Math.min(best, d); sum += l;
  }
  const q = Math.hypot(X, Y);
  return [pos / all, best, X / q, Y / q];
}
const armFur = (x, y, shade) => { // x on the left half
  const [t, d, dx, dy] = along(x, y), wob = noise(x * .045, y * .045) * 13 + strokes(x, y, dx, dy) * 5;
  const s = Math.sin((t + wob - d * d * .012) / 39 * 2 * Math.PI) - .05 + .35 * (noise(t * .03, 7) - .5);
  const c = fur(band(s) * step(338, 328, t), x, y, dx, dy, shade);
  return mix3(c, [204, 188, 178], step(326, 338, t));
};
const sequins = (x, y, shade, edge = 0) => { // the pattern fades towards the outline, where the projection stretches it
  const keep = 1 - .85 * step(.5, .88, edge);
  const s = 4.4, wx = x + 3 * noise(x * .11, y * .11), wy = y + 3 * noise(x * .11 + 50, y * .11);
  const Y = Math.floor(wy / s * 1.1), k = (Y & 1) * .5, X = Math.floor(wx / s + k), r = hash(X, Y), q = hash(X + 9, Y + 31);
  const u = wx / s + k - X - .5, v = wy / s * 1.1 - Y - .5, dot = 1 - .3 * step(.2, .65, Math.hypot(u, v));
  let l = (.74 + .34 * r + .16 * noise(x * .07, y * .05)) * dot + .1;
  l = .92 + (l - .92) * keep * mix(1, .55, step(560, 700, y)); // under the table it can be plainer
  const glint = q > mix(.93, .97, step(560, 700, y)) ? dot * keep : 0; l += .6 * glint;
  return [SILVER[0] + 8 * r, SILVER[1] + 2 * r, SILVER[2] - 6 * (r - .5)].map((c, i) => c * l * shade + [26, 20, 10][i] * glint);
};
const WAIST = 380 + DROP;
const SKIRT = [[WAIST, 60], [WAIST + 60, 80], [WAIST + 120, 88], [WAIST + 260, 90], [800, 98], [972, 132]];

async function drawing({ sharp, root }) {
  const Z = 4, art = sharp(path.join(root, 'public/art/player10.webp')).ensureAlpha();
  const meta = await sharp(path.join(root, 'public/art/player10.webp')).metadata(), aw = meta.width * Z, ah = meta.height * Z;
  const src = await art.resize(aw, ah, { kernel: 'lanczos3' }).sharpen({ sigma: 2.2, m1: .6, m2: 1.6 }).raw().toBuffer();
  const donor = await sharp(path.join(root, 'assets/textures/incoming/12-meera-views.png')).removeAlpha().raw().toBuffer();
  const px = (x, y) => { const i = (clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)) * 3; return [donor[i], donor[i + 1], donor[i + 2]]; };
  const solid = (x, y) => { const [r, g, b] = px(x, y); return r - b > 26; };
  const lum = (x, y) => { let s = 0, n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (solid(x + i, y + j)) { const [r, g, b] = px(x + i, y + j); s += .4 * r + .5 * g + .1 * b; n++; } return n ? s / n : 0; };
  const face = plate(LAND);
  const front = new Float32Array(W * H * 4); // r g b, part: 0 none 1 body 2 head
  const put = (x, y, c, part) => { const i = (y * W + x) * 4; front[i] = c[0]; front[i + 1] = c[1]; front[i + 2] = c[2]; front[i + 3] = part; };
  // donor row for a body row: shifted down, legs squeezed
  const row = y => y < WAIST ? y - DROP : mix(380, 1000, (y - WAIST) / (1000 - WAIST));
  const donorHalf = y => curve([[380, 63], [440, 92], [520, 122], [600, 142], [650, 153]], y);

  for (let y = 200; y < 1002; y++) for (let x = 60; x < 750; x++) {
    const a = Math.abs(x - CX), X = CX - a, sy = row(y); // symmetric: the left half is the pattern
    const round = w => .62 + .4 * Math.sqrt(Math.max(0, 1 - (a / w) ** 2)) ;
    let colour = null;
    const half = curve(SKIRT, y);
    const slope = [[200, 41], [250, 41], [260, 46], [268, 58], [276, 76], [284, 92], [292, 107], [300, 117]], at = slope.findIndex(q => q[0] > y);
    const neck = at > 0 ? mix(slope[at - 1][1], slope[at][1], (y - slope[at - 1][0]) / (slope[at][0] - slope[at - 1][0])) : 0;
    if (y >= WAIST - 2) {
      const hem = 966 + 8 * Math.cos(a / 134 * 3) ;
      if (a < half && y < hem) {
        const u = (x - CX) / half, v = mix(392, 640, (y - WAIST) / (hem - WAIST)), l = mix(.94, lum(CX + u * donorHalf(v) * .96, v) / 62, step(WAIST, WAIST + 60, y));
        const pleat = 1 + .09 * Math.sin(u * 13 + 1.2 * Math.sin(y * .006)) * step(WAIST + 40, 820, y);
        colour = sequins(x, y, clamp(l, .6, 1.3) * pleat * (.44 + .62 * Math.sqrt(Math.max(0, 1 - (u / 1.1) ** 2))) * (y > hem - 5 ? .7 : 1), a / half);
      } else if (sy > 925 && solid(X, sy)) { const l = lum(X, sy) / 165; colour = [186 * l, 176 * l, 172 * l]; }
    }
    if (!colour && y < WAIST + 200 && (y >= 300 ? solid(X, sy) : a < neck)) {
      const skirt = X > 300 - (sy - 380) * .7; // the donor's wide skirt is not used
      
      if (y < WAIST || !skirt) {
        // halter gown: collar, then a curve from the neck to the armpit
        const cut = y < 262 ? 0 : y < 282 ? 46 : curve([[282, 40], [306, 50], [335, 70], [352, 86], [WAIST, 90]], y);
        const l = lum(X, Math.max(sy, 226)), body = curve([[262, 60], [340, 84], [WAIST - 40, 66], [WAIST, 63]], y);
        if (a < cut && y < WAIST + 2) {
          const bust = 1 + .1 * Math.exp(-(((a - 36) / 30) ** 2 + ((y - 326) / 26) ** 2)) - .12 * Math.exp(-(((a - 34) / 36) ** 2 + ((y - 366) / 12) ** 2));
          let s = (.44 + .62 * Math.sqrt(Math.max(0, 1 - (a / body / 1.1) ** 2))) * bust * 1.04 * (1 - .1 * step(370, 425, y));
          if (y < 282) s *= y < 265 || y > 279 ? .74 : 1.12;
          if (y >= 282) s *= mix(.78, 1, step(282, 290, y)) * mix(.72, 1, step(0, 5, cut - a));
          colour = sequins(x, y, s, y < 282 ? .4 : a / body);
        } else if (y < WAIST) {
          const s = mix(round(46) * .74, clamp((l || 158) / 158, .62, 1.12), step(256, 290, y + a * .2));
          colour = armFur(X, y, s * mix(.8, 1, step(0, 6, a - cut)));
        } else if (a > 130) colour = armFur(X, y, clamp(l / 158, .62, 1.12));
      }
    }
    if (colour) put(x, y, colour, 1);
  }

  const portrait = (x, y) => {
    const [sx, sy] = face(x, y); if (!within(KEEP, sx, sy)) return null;
    const fx = clamp(sx * Z - .5, 0, aw - 2), fy = clamp(sy * Z - .5, 0, ah - 2), X = Math.floor(fx), Y = Math.floor(fy), u = fx - X, v = fy - Y, o = [0, 0, 0, 0];
    for (const [i, j, w] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) { const p = ((Y + j) * aw + X + i) * 4; for (let c = 0; c < 4; c++) o[c] += src[p + c] * w; }
    return o[3] > 190 ? o : null;
  };
  // The far cheek is squeezed and rim-lit in the portrait: take the lower face from the near side.
  const headAt = (x, y) => {
    const own = portrait(x, y); if (x > 5 || y < 0) return own;
    const near = portrait(-x, y), e = mix(12, 0, step(-30, -12, x)), t = step(5, -5, x) * step(e, e + 14, y);
    if (!own || !near) return t > .5 ? near : own;
    return own.map((v, i) => mix(v, near[i], t));
  };
  for (let y = 4; y < 262; y++) for (let x = 270; x < 520; x++) { const c = headAt(x - CX, y - EYE); if (c) put(x, y, c, 2); }

  // Distance to the outline: the back view repeats the front near the edge, so stripes run on across the side.
  const rim = new Float32Array(W * H).fill(0);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < 768; x++) if (front[(y * W + x) * 4 + 3]) rim[y * W + x] = Math.min(rim[y * W + x - 1], rim[(y - 1) * W + x], rim[(y - 1) * W + x - 1] + .4) + 1;
  for (let y = H - 2; y > 0; y--) for (let x = 767; x > 0; x--) if (front[(y * W + x) * 4 + 3]) rim[y * W + x] = Math.min(rim[y * W + x], rim[y * W + x + 1] + 1, rim[(y + 1) * W + x] + 1, rim[(y + 1) * W + x + 1] + 1.4);
  const out = Buffer.alloc(W * H * 3, 218);
  const write = (x, y, c) => {
    c = c.map(v => clamp(v, 6, 250)); const lo = Math.min(...c), hi = Math.max(...c);
    if (lo > 184 && hi - lo < 18) { c[2] = Math.max(0, hi - 22); c[1] = Math.min(c[1], hi - 6); }
    out.set(c.map(Math.round), (y * W + x) * 3);
  };
  // The back of the gown is rarely seen: calmer sequins there keep the file small.
  const soften = (x, y, c) => {
    if (Math.max(...c) - Math.min(...c) > 26 || c[0] < 74) return c;
    const s = [0, 0, 0]; let n = 0;
    for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const q = ((y + j) * W + x + k) * 4; if (front[q + 3] === 1) { n++; for (let e = 0; e < 3; e++) s[e] += front[q + e]; } }
    return mix3(c, s.map(v => v / n), .6);
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < 768; x++) {
    const i = (y * W + x) * 4, part = front[i + 3]; if (!part) continue;
    const c = [front[i], front[i + 1], front[i + 2]], a0 = Math.abs(x - CX);
    write(x, y, c);
    // Back view: same outline mirrored; the face is replaced by the back of the head.
    const bx = BX - (x - CX), hx = CX - x, hy = y - EYE; // hx > 0 = right side of the back picture
    if (part === 1) { write(bx, y, y > 292 && a0 < 92 ? soften(x, y, c) : c); continue; }
    const a = Math.abs(hx), side = Math.sign(hx) || 1;
    const crest = 13 + 5 * noise(y * .2, 3) - 4 * step(20, 90, hy);
    const hair = step(-62, -80, hy + 8 * noise(x * .08, y * .08));
    const s = Math.sin((hy + a * .55 + noise(x * .05, y * .05) * 14) / 27 * 2 * Math.PI) - .1;
    let b = fur(band(s), bx, y, side * .5, .87, .74 + .28 * Math.sqrt(Math.max(0, 1 - (a / 84) ** 2)));
    const quiff = step(54, 66, hx) * step(14, 4, hy);
    b = mix3(b, c, Math.max(hair, quiff, step(mix(15, 26, step(-22, -40, hy)), 5, rim[y * W + x]) * step(70, 50, hy) * step(24, 40, a)));
    const ear = step(1.15, .9, Math.hypot((hx - 69) / 25, (hy + 91) / 32));
    const h = ((y - 16) * W + x + 36) * 4;
    if (front[h + 3] === 2) b = mix3(b, [front[h], front[h + 1], front[h + 2]], ear); // hair over the inner ear
    b = mix3(b, fur(.25 + .5 * step(-112, -124, hy), bx, y, .2, .98, .86), step(-42, -52, hx) * step(-58, -72, hy) * step(4, 9, rim[y * W + x]));
    const m = Math.sin((hy + a * .3) / 46 * 2 * Math.PI + 1.2), tuft = strokes(bx, y, .12 * side, .99);
    b = mix3(b, mix3(PALE, DARK, band(m + tuft * .5 - .1)).map(v => v * (.7 + .5 * tuft)), step(crest + 3, crest - 3, a) * step(-128, -112, hy));
    write(bx, y, b);
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

const GOLD = [[.16, .07, .015], [.62, .33, .06], [1, .78, .32]]; // linear shadow, body, shine
function gilt(g) { // the material is matte, so the metal's reflections are baked in
  g.computeVertexNormals();
  const n = g.attributes.normal, c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const v = n.getY(i) * .6 + n.getX(i) * -.35 + n.getZ(i) * .5, s = Math.pow(Math.max(0, v), 5), d = step(-.7, .5, v);
    c.set(mix3(mix3(GOLD[0], GOLD[1], d), GOLD[2], s), i * 3);
  }
  return c;
}
function extras({ T, at, unit, headScale }) {
  const list = [], px = unit / U, add = (bone, geometry, colours) => { geometry.setAttribute('color', new T.BufferAttribute(colours, 3)); list.push({ bone, geometry }); };
  const spot = (x, y, z, head) => at(x / U, y / U, z / U, head);
  for (const s of [-1, 1]) {
    const hoop = new T.TorusGeometry(21 * px * headScale, 3.1 * px * headScale, 10, 32); hoop.scale(.86, 1.08, 1); hoop.rotateY(s * .6);
    const at0 = spot(CX + s * 71, EYE + 38, 0, true); hoop.translate(at0.x, at0.y, at0.z);
    const stud = new T.SphereGeometry(5 * px * headScale, 10, 8), at1 = spot(CX + s * 66, EYE + 15, 3, true); stud.translate(at1.x, at1.y, at1.z); add('Head', stud, gilt(stud));
    add('Head', hoop, gilt(hoop));
    // bangles near the wrist
    const elbow = [CX + s * (CX - 238), 353 + DROP], wrist = [CX + s * (CX - 171), 468 + DROP], l = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
    const axis = new T.Vector3((wrist[0] - elbow[0]) / l, -(wrist[1] - elbow[1]) / l, 0), turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), axis);
    for (let i = 0; i < (s < 0 ? 4 : 2); i++) {
      const t = 1 - (1 + i * 7) / l, ring = new T.TorusGeometry((18.5 + i * .6) * px, 2.8 * px, 8, 28);
      ring.applyQuaternion(turn.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(.06 * (i % 2 ? 1 : -1), .05 * (i - 1), 0))));
      const c = spot(mix(elbow[0], wrist[0], t), mix(elbow[1], wrist[1], t), 0, false); ring.translate(c.x, c.y, c.z);
      add(s < 0 ? 'RightForeArm' : 'LeftForeArm', ring, gilt(ring));
    }
  }
  // cropped mane down the back of the head and neck
  const path3 = [[-124, 12], [-112, 34], [-84, 52], [-30, 62], [30, 60], [70, 52], [96, 42]];
  for (let y = -104, n = 0; y < 92; y += 3.6, n++) {
    const z = -curve(path3, y), slope = clamp((y + 124) / 60), dark = band(Math.sin(y / 46 * 2 * Math.PI + 1.2));
    for (const o of n % 2 ? [-7, 1] : [-1, 7]) {
      const long = 36 + 8 * hash(n, o), tuft = new T.ConeGeometry(10.5 * px * headScale, long * px * headScale, 6, 1, true);
      tuft.translate(0, long * .28 * px * headScale, 0); tuft.rotateZ(-o * .035); tuft.rotateX(-mix(1.5, 2.3, slope) + .16 * (hash(o, n) - .5));
      const c = spot(CX + o, EYE + y, z + 4, true); tuft.translate(c.x, c.y, c.z);
      const base = mix3([.46, .36, .3], [.035, .022, .022], dark), v = new Float32Array(tuft.attributes.position.count * 3);
      for (let i = 0; i < v.length / 3; i++) v.set(base.map(q => q * (tuft.attributes.uv.getY(i) > .5 ? 1.1 : .75)), i * 3);
      add('Head', tuft, v);
    }
  }
  return list;
}

const p = (x, y) => [+(x / U).toFixed(1), +(y / U).toFixed(1)];
const C = CX / U, E = EYE / U;
export default {
  scale: 1.17,
  lid: '#dbb7a7',
  sheet: {
    center: C, backCenter: BX / U, top: 16, floor: 879, height: 1.72, headScale: 1.04, handScale: .84, hand: '#d8cdc4', split: 46,
    joints: {
      head: p(CX, 244), neck: p(CX, 274), shoulder: p(323, 237 + DROP), shoulderTop: p(341, 200 + DROP), armpit: p(330, 298 + DROP),
      elbow: p(238, 353 + DROP), wrist: p(171, 468 + DROP), hip: p(360, 502), knee: p(345, 735), ankle: p(312, 922),
    },
    eyes: [p(CX - 38, EYE), p(CX + 37, EYE)], eyeSize: [18.5, 9.6],
    depth: { torso: .74, head: .86, arm: .95, leg: .66 },
    front: [[C, E + 50, 25, 27, 42, 1.4], [C, E + 41, 20, 13, 7], [C, 290, 52, 30, 8]],
    back: [[C, E - 20, 50, 70, 12]],
    depthAt: (x, y, { z, head }) => {
      if (head < .5) return z;
      const u = (x - C) * U, v = (y - E) * U, ear = step(-58, -78, v + (u - 60) * .5) * step(40, 52, u);
      return mix(z, z * .38 - 3, ear);
    },
    extras,
  },
  drawing,
};
