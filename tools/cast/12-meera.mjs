// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
// The head, neck and limbs get their own depth profiles. Hair, ears, jhumkas and bangles are real geometry.
import { Color } from 'three';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const { exp, abs, sqrt, sin, cos, min, max, hypot, PI } = Math;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const curve = keys => v => {
  let i = 0; while (i < keys.length - 2 && v > keys[i + 1][0]) i++;
  const slope = j => (keys[min(j + 1, keys.length - 1)][1] - keys[max(j - 1, 0)][1]) / (keys[min(j + 1, keys.length - 1)][0] - keys[max(j - 1, 0)][0]);
  const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = clamp((v - x0) / h);
  return y0 + t * t * (3 - 2 * t) * (y1 - y0) + h * t * (1 - t) * ((1 - t) * slope(i) - t * slope(i + 1));
};
const CX = 355;

/* outline, row by row for the head, trunk and legs, and across the arm */
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { data, info } = await sharp(path.join(root, 'assets/textures/incoming/12-meera-views.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const S = info.height / 900;
// The same softened outline that sculpt.mjs cuts along, so the profiles below reach zero exactly at its rim.
const W = info.width >> 1, H = info.height;
let mask = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * info.width + x) * 3, lo = min(data[o], data[o + 1], data[o + 2]), hi = max(data[o], data[o + 1], data[o + 2]); mask[y * W + x] = lo > 196 && hi - lo < 12 ? 0 : 1; }
for (const [r, dx, dy] of [[2, 1, 0], [2, 0, 1], [1, 1, 0], [1, 0, 1]]) {
  const next = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += mask[clamp(y + dy * k, 0, H - 1) * W + clamp(x + dx * k, 0, W - 1)]; next[y * W + x] = s / (2 * r + 1); }
  mask = next;
}
const solidAt = (x, y) => { x = clamp(x * S, 0, W - 1.001); y = clamp(y * S, 0, H - 1.001); const i = Math.floor(x), j = Math.floor(y), o = j * W + i; return mix(mix(mask[o], mask[o + 1], x - i), mix(mask[o + W], mask[o + W + 1], x - i), y - j); };
const run = (x, y, dx, dy, far = 200) => { let d = 0; const v = q => solidAt(x + dx * q, y + dy * q); while (d < far && v(d) > .5) d += .5; if (d && d < far) { const a = v(d - .5), b = v(d); d -= .5 * (.5 - b) / (a - b); } return d; };
const table = (n, f) => { // evened out over a few samples, read with interpolation
  const raw = Array.from({ length: n }, (_, i) => f(i));
  const even = raw.map((_, i) => { let s = 0, c = 0; for (let d = -1; d <= 1; d++) if (raw[i + d] > 0) { s += raw[i + d]; c++; } return c ? s / c : 0; });
  return v => { v = clamp(v, 0, n - 1.001); const i = Math.floor(v); return mix(even[i], even[i + 1], v - i); };
};
const trunk = [-1, 1].map(s => table(578, y => run(CX, y, s, 0)));
const reachOf = (dx, y) => trunk[dx < 0 ? 0 : 1](y);
// Round cross-section that leaves the rim on a slope. A true circle starts vertical and shows the grid as ridges.
const tube = (q, r) => { const e = r - abs(q); return e <= 0 ? 0 : sqrt(e * (r + abs(q)) * e / (e + 3) * (r + 3) / r); };
const legMid = y => y < 625 ? mix(312, 298, (y - 578) / 47) : mix(298, 272, (y - 625) / 180);
const legSide = [-1, 1].map(s => table(290, i => run(legMid(i + 570), max(582, i + 570), s, 0, 60)));
const legDepth = (dx, y) => { // cross-section of a leg
  const x = CX - abs(dx), m = legMid(y), a = m - legSide[0](y - 570), b = m + legSide[1](y - 570), r = (b - a) / 2;
  return .96 * tube(x - (a + b) / 2, r);
};
const bones = [[[284, 208], [209, 310]], [[209, 310], [150, 411]]].map(([a, b]) => {
  const l = hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-d[1], d[0]];
  return { a, l, d, n, side: [-1, 1].map(s => table(Math.ceil(l) + 14, i => run(a[0] + d[0] * i, a[1] + d[1] * i, n[0] * s, n[1] * s, 40))) };
});
const armDepth = (dx, y) => { // cross-section of an arm, and how far down the arm it is
  const x = CX - abs(dx), at = bones.map(({ a, l, d, n, side }) => {
    const s = (x - a[0]) * d[0] + (y - a[1]) * d[1], q = (x - a[0]) * n[0] + (y - a[1]) * n[1], lo = -side[0](s), hi = side[1](s), r = (hi - lo) / 2;
    return [s, .95 * tube(q - (lo + hi) / 2, r), l];
  });
  return { z: mix(at[0][1], at[1][1], step(-16, 16, (at[0][0] - at[0][2] + at[1][0]) / 2)), along: at[0][0] };
};

/* head */
const facePf = curve([[14, 0], [30, 22], [48, 41], [64, 49], [80, 51], [94, 48.5], [110, 49], [128, 49], [140, 47.5], [148, 43], [153, 32], [159, 8], [166, 0]]);
const faceWide = curve([[30, 40], [55, 46], [90, 46], [110, 44], [125, 40], [135, 35], [143, 29], [150, 23], [158, 18], [166, 16]]);
const hairPf = curve([[13, 0], [16, 9], [22, 18], [32, 29], [44, 36], [64, 32], [90, 24], [120, 18], [150, 10], [184, 6]]);
const neckPf = curve([[130, 0], [142, 14], [152, 21], [165, 22], [190, 23], [200, 23]]);
const backPf = curve([[13, 0], [16, 13], [22, 27], [32, 42], [46, 55], [64, 64], [88, 66], [108, 61], [128, 50], [145, 38], [160, 29], [176, 25], [200, 25]]);
const dome = (v, r) => sqrt(max(0, 1 - (v / r) ** 2));
const bell = (v, r) => exp(-((v / r) ** 2));
const headDepth = (x, y, front) => {
  const dx = x - CX, t = reachOf(dx, y) ? min(1, abs(dx) / reachOf(dx, y)) : 1, round = sqrt(max(0, 1 - t * t));
  if (!front) return -max(0, backPf(y)) * round;
  const p = [max(0, facePf(y)) * dome(dx, faceWide(y)), max(0, hairPf(y)) * round, max(0, neckPf(y)) * dome(dx, 28)];
  let z = p.reduce((s, v) => s + v ** 5, 0) ** .2;
  const bridge = clamp((y - 86) / 27), tip = 1 - step(112, 121, y);
  z += 8.2 * bridge ** 1.2 * tip * bell(dx, 4.4 + 1.8 * bridge) + 3 * bell(abs(dx) - 6, 3.4) * bell(y - 113, 4.5);
  z += 3.2 * bell(dx, 13) * bell(y - 128, 5.5) - 1.2 * bell(dx, 11) * bell(y - 137.5, 3) + 2.6 * bell(dx, 11) * bell(y - 145, 5);
  z += -2.2 * bell(abs(dx) - 19, 10) * bell(y - 95, 8) + .8 * bell(dx, 34) * bell(y - 82, 5) + 1.6 * bell(abs(dx) - 23, 9) * bell(y - 111, 9);
  return z * step(0, .25, round);
};

// The source sheet supplies the face, arms and shoes. Construct the fitted
// suit in bind space so its edges follow the torso when the player leans.
const radius = curve([[190,70],[220,73],[252,72],[270,69],[296,59],[320,54],[340,55],[372,69],[398,78],[422,80],[445,81],[486,82],[530,84],[560,86],[586,88]]);
const gap = curve([[437,0],[444,4],[458,6],[500,12],[554,17],[590,23]]);
const frontDepth = curve([[165,23],[180,29],[200,41],[225,50],[252,52],[285,46],[324,40],[360,42],[400,48],[435,44]]);
const backDepth = curve([[165,25],[180,29],[210,42],[245,46],[285,42],[325,39],[350,42],[391,53],[422,57],[445,53]]);
function profile(x, y, original) {
  const d = abs(x - CX);
  // The inner forearm passes within 115 units of the centre at elbow height.
  if (y < 292 || y > 584 || d > (y < 390 ? 104 : 144)) return original;
  // Outer edge and the inner thigh are independent contours below the hips.
  const edge = min(radius(y) - d, y < 437 ? 50 : d - gap(y));
  return mix(original, clamp(edge, -.5, .5), step(292, 310, y) * (1 - step(575, 584, y)));
}
function trunkZ(dx, y, front) {
  const u = abs(dx), r = radius(y), cross = tube(dx, r) / r;
  let z = (front ? frontDepth : backDepth)(y) * cross;
  if (front) {
    z += 15 * bell(u - 32, 26) * bell(y - 249, 30) * cross;
    z -= 2 * bell(dx, 4) * bell(y - 344, 4);
  }
  const inner = gap(y), thigh = (r - inner) / 2;
  const depth = tube(u - inner - thigh, thigh) * mix(1.34, 1, step(420, 580, y));
  return (front ? 1 : -1) * mix(z, depth, step(397, 456, y));
}
const gold = new Color('#efb956'), wine = new Color('#82162a'), garnet = new Color('#a52234');
const skinTone = new Color('#dc905b');
const neckline = x => 218 + .036 * (x - 41) ** 2;
const strap = y => 23 + .44 * (y - 175);
const belt = t => 380 - 14 * t * t;
const hem = t => 446 - 58 * t ** 1.3;
function surfaceColor(x, y, z, front) {
  const dx = x - CX, u = abs(dx), t = min(1, u / radius(y));
  if (y < 169 || y > 598) return null;
  const skin = skinTone.clone().multiplyScalar(.89 + .11 * bell(dx, 63) - .1 * bell(y - 286, 9) - .16 * bell(dx, 4) * bell(y - 344, 4));
  if (u > radius(y) + (y > 263 ? 3 : -6)) return skinTone;
  const top = front ? min(253, neckline(u)) : 263;
  const tie = abs(u - (front ? strap(y) : 24 + .24 * (y - 175)));
  const lower = belt(t), bottom = hem(t);
  if (y <= (front ? 231 : 265) && tie < 4.6) return tie > 3.1 ? gold : wine;
  if ((y >= top && y < 279) || (y >= lower && y <= bottom)) {
    if (abs(y - lower) < 2 || abs(y - 277) < 1.6) return gold;
    return wine.clone().lerp(garnet, .32 + .25 * cos(dx * .25 + y * .08));
  }
  return skin;
}

// Piping and embroidered leaf sprays are narrow, skinned 3D seams, so they
// remain sharp when the texture atlas is reduced for the browser.
function finery(T, at, unit, list) {
  const chain = '#ffd179', shade = '#ad6122';
  const line = (points, r, color = chain) => {
    const path = new T.CatmullRomCurve3(points);
    list.push({ geometry: new T.TubeGeometry(path, points.length * 2, r * unit, 5), color });
  };
  const bead = (p, r, color) => {
    const g = new T.SphereGeometry(r * unit, 10, 8);
    g.translate(...p); list.push({ geometry:g, color });
  };
  const seq = (n, f) => Array.from({ length:n + 1 }, (_, i) => f(i / n));
  const on = (dx, y, lift = 1.6) => at(CX + dx, y, trunkZ(dx, y, true) + lift, false);
  line(seq(24, t => {
    const x = 76 * (t - .5);
    return on(x, 212 - 29 * (x / 38) ** 2, 2);
  }), .86);
  bead(on(0, 213, 3), 5.5, shade);
  bead(on(0, 213, 4), 5, chain);
  bead(on(0, 213, 7), 2.7, '#ab1626');
  for (const s of [-1, 1]) {
    const surface = (x, y) => on(x * s, y);
    line(seq(20, t => surface(62*t, min(253, neckline(62*t)))), 1.35);
    line(seq(16, t => surface(62*t, 277)), 1.4);
    for (const shift of [-3,3]) line(seq(10, t => {
      const y = 181 + 38*t;
      return surface(strap(y)+shift, y);
    }), .8);
    line(seq(16, t => {
      const y = belt(t*.93);
      return surface(t*.93*radius(y), y);
    }), 1.5);
    for (const [x, y, size] of [[33,272,1],[15,272,.54],[51,272,.65],[20,408,.64],[44,393,.45]]) {
      const floral = (a,b) => surface(x+a*size,y-b*size);
      line([floral(0,0),floral(-1,15),floral(0,29)], .92*size);
      for (const dir of [-1,1]) for (let i = 0; i < 3; i++) {
        const h = 4 + 8*i, w = dir * (9 - 1.5*i);
        line([floral(0,h),floral(w*.65,h+2),floral(w,h+6),floral(w*.46,h+5),floral(0,h)], 1.1*size);
      }
      bead(floral(0,31), 2.1*size, chain);
    }
  }
  bead(on(0,264,2),4.4,chain);
  bead(on(0,264,5),2.4,'#8b1426');
}

/* hair shell: strands run from the parting to the nape */
const hairline = [[388, 850], [352, 720], [318, 625], [318, 520], [368, 462], [404, 405], [414, 335], [455, 316], [520, 322], [600, 304], [642, 350], [690, 415], [735, 485], [758, 560], [752, 640], [724, 720], [672, 850]]
  .map(([x, y]) => [(x / 5 + 300) / S, y / 5 / S]);
hairline.push([hairline.at(-1)[0], 260], [hairline[0][0], 260]);
const insideFace = (x, y) => { // signed distance, positive on the face
  let d = 1e9, odd = false;
  hairline.forEach(([ax, ay], i) => {
    const [bx, by] = hairline[(i + 1) % hairline.length], ux = bx - ax, uy = by - ay, t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy));
    d = min(d, hypot(x - ax - ux * t, y - ay - uy * t));
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / uy * ux) odd = !odd;
  });
  return odd ? d : -d;
};
// Sculpt the side part and loose waves in locks with tapered tips. The crown
// turns with the head, while the long locks below the nape follow the spine.
function waves(T, at, unit, list) {
  const dark = new Color('#1d1114'), light = new Color('#6b4030');
  function lock(points, width, head, offset) {
    const path = new T.CatmullRomCurve3(points.map(([x,y,z]) => at(CX+x,y,z,head)));
    const n = points.length*4, sides = 12;
    const g = new T.TubeGeometry(path, n, 1, sides);
    const p = g.attributes.position, col = [];
    for (let i=0; i<=n; i++) {
      const t = i/n, center = path.getPointAt(t);
      const r = width * unit * (.12 + .88 * sin(PI*t) ** .44);
      for (let j=0; j<=sides; j++) {
        const v = new T.Vector3().fromBufferAttribute(p, i*(sides+1)+j).sub(center);
        const angle = j*2*PI/sides + offset + t*1.9;
        v.multiplyScalar(r*(1 + .09*cos(4*angle))).add(center);
        p.setXYZ(i*(sides+1)+j, ...v);
        const glint = .34 + .18*cos(5*angle) + .19*sin(angle*3) + .23*cos(13*t+offset);
        col.push(...dark.clone().lerp(light,clamp(glint)));
      }
    }
    g.setAttribute('color',new T.Float32BufferAttribute(col,3));
    g.computeVertexNormals();
    list.push({geometry:g, bone:head?'Head':null});
  }
  lock([[21,52,39],[2,36,45],[-26,42,44],[-39,70,40],[-54,89,25],[-59,117,6],[-46,152,-9]],16,true,0);
  lock([[16,38,24],[-9,30,30],[-46,50,20],[-63,92,1],[-52,121,-18],[-60,157,-29],[-49,176,-42]],18,true,1);
  lock([[18,44,32],[37,56,38],[49,88,22],[53,114,-3],[43,146,-20]],12,true,2);
  for (const s of [-1,1]) {
    for (let i=0; i<5; i++) {
      const x = s*(8+i*10), z = -72+i*6;
      lock([[x*.7,88,-48],[x,135,z],[x+7,179,z-2],[x-5,212,z-5],[x+6,247,z-10],[x-6,279,z-8],[x+4,315-9*i,z+5]],17,false,i);
    }
  }
}

function hair({ T, at }) {
  const C = [356, 84, -6], N = 70, M = 19;
  const V3 = (...p) => new T.Vector3(...p), part = V3(20, -68, 12).normalize(), nape = V3(-1, 52, -40).normalize();
  const axis = part.clone().sub(nape).normalize(), back = V3(-.12, 0, -1), u = back.clone().addScaledVector(axis, -back.dot(axis)).normalize(), v = axis.clone().cross(u);
  const hairEnd = curve([[125, 80], [146, 61], [160, 50], [172, 38], [182, 20], [186, 4]]);
  const solid = (x, y, z) => { const dx = x - CX; if (y > 146) return y < 186 && abs(dx) < hairEnd(y) && (z > 0 ? z < 14 * dome(dx, hairEnd(y)) : z > -max(backPf(y), 26) * dome(dx, hairEnd(y))); return y > 13 && abs(dx) < reachOf(dx, y) && (z > 0 ? z < headDepth(x, y, true) : z > headDepth(x, y, false)); };
  const ray = d => { let a = 20, b = 130; for (let r = 130; r > 20; r -= 2) if (solid(C[0] + d.x * r, C[1] + d.y * r, C[2] + d.z * r)) { a = r; b = r + 2; break; } for (let i = 0; i < 12; i++) { const r = (a + b) / 2; solid(C[0] + d.x * r, C[1] + d.y * r, C[2] + d.z * r) ? a = r : b = r; } return a; };
  const dir = (i, j) => {
    const th = PI * j / M, c = cos(th), ph = 2 * PI * (i + .5 + .9 * sin(th)) / N, d = V3();
    if (c > 0) d.addScaledVector(part, c).addScaledVector(u, c * .72 * cos(ph)); else d.addScaledVector(nape, -c);
    return d.addScaledVector(u, sin(th) * cos(ph)).addScaledVector(v, sin(th) * sin(ph)).normalize();
  };
  const D = [], R = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) { const d = dir(i, j); D.push(d); R.push(ray(d)); }
  let soft = R;
  for (let n = 0; n < 7; n++) soft = soft.map((_, q) => { const j = Math.floor(q / N), i = q % N; let s = 0, c = 0; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const J = j + b; if (J < 0 || J > M) continue; s += soft[J * N + (i + a + N) % N]; c++; } return s / c; });
  const pos = [], col = [], hide = [], dark = new T.Color('#1f1716'), light = new T.Color('#665048');
  D.forEach((d, q) => {
    const i = q % N, j = Math.floor(q / N), l = j / M, a = 2 * PI * i / N, pole = sin(PI * clamp(l, .03, .97)) ** .6;
    const wave = .5 * sin(a * 9 + 1.8 * sin(l * 5)) + .5 * sin(a * 16 + 2 + 1.4 * sin(l * 4 + 1));
    const x0 = C[0] + d.x * R[q], y0 = C[1] + d.y * R[q], z0 = C[2] + d.z * R[q];
    const face = z0 > 0 ? insideFace(x0, y0) : -20;
    const full = max(R[q] + 2, soft[q] + 2.6) + 1.15 * wave * pole - 1.6 * bell(l, .05) + .8 * bell(l - .16, .1);
    const r = mix(max(full, R[q] + 2.8), R[q] - 4, step(-6, 3, face));
    pos.push(...at(C[0] + d.x * r, C[1] + d.y * r, C[2] + d.z * r));
    hide.push(face > 5);
    const shine = clamp(.34 + .34 * wave + .22 * sin(a * 27 + 1)) * (.55 + .45 * bell(l - .3, .22));
    const c = dark.clone().lerp(light, shine * .8);
    col.push(c.r, c.g, c.b);
  });
  const index = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const a = j * N + i, b = j * N + (i + 1) % N, c = a + N, e = b + N;
    for (const t of [[a, c, b], [b, c, e]]) if (!t.every(q => hide[q])) index.push(...t);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(index);
  // Point the faces outward whichever way the axes ended up.
  g.computeVertexNormals();
  const mid = at(...C); let s = 0; const P = new T.Vector3(), Q = new T.Vector3();
  for (let i = 0; i < D.length; i += 7) s += P.fromBufferAttribute(g.attributes.position, i).sub(mid).dot(Q.fromBufferAttribute(g.attributes.normal, i));
  if (s < 0) { for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]; g.setIndex(index); g.computeVertexNormals(); }
  return g;
}
const paint = (T, g, pick) => { // vertex colours from a function of position and normal
  const c = [], p = new T.Vector3(), n = new T.Vector3(); g.computeVertexNormals();
  for (let i = 0; i < g.attributes.position.count; i++) c.push(...pick(p.fromBufferAttribute(g.attributes.position, i), n.fromBufferAttribute(g.attributes.normal, i)).toArray());
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); return g;
};

export default {
  scale: 1.19,
  lid: '#cc8250',
  sheet: {
    center: CX, backCenter: 992, top: 14, floor: 875, height: 1.7,
    headScale: 1.23, handScale: .83, hand: '#da8d55', split: 12,
    joints: {
      head: [355, 146], neck: [355, 170], shoulder: [284, 208], shoulderTop: [286, 178], armpit: [288, 264],
      elbow: [209, 310], wrist: [150, 411], hip: [316, 400], knee: [298, 625], ankle: [272, 805],
    },
    eyes: [[337.2, 94.6], [374.8, 92.8]],
    eyeSize: [10, 5.2],
    depth: { torso: .72, head: .95, arm: .95, leg: .95 },
    profile, surfaceColor,
    depthAt(x, y, { z, front, arm }) {
      if (z === 0) return 0; // the rim, shared by both halves
      const dx = x - CX;
      if (y < 200 && arm < .5) {
        // Under the hair the skull sits a little deeper, so it never shows through.
        const under = y < 150 ? (front ? step(4, 12, -insideFace(x, y)) : 1) : 0, h = headDepth(x, y, front);
        z = mix(h - Math.sign(h) * min(abs(h) * .5, 3) * under, z, step(172, 200, y));
      }
      const own = Math.sign(z);
      if (arm > .5) { const a = armDepth(dx, y); z = mix(z, own * max(a.z, abs(z) * .8), step(62, 92, a.along)); }
      else if (y > 169 && y < 600) {
        const target = trunkZ(dx, y, front);
        z = mix(z, target, step(169, 197, y) * (1 - step(578, 600, y)) * (1 - step(62, 76, abs(dx)) * (1 - step(250, 272, y))));
      } else if (y >= 600) z = mix(z, own * max(legDepth(dx, y), abs(z) * .3), 1 - step(770, 800, y));
      return z;
    },
    weightsAt(x, y, w) {
      // Keep thigh vertices out of the forearm envelope just below the hips.
      if (y < 340 || y > 458 || abs(x - CX) > 103) return w;
      const leg = step(367, 453, y), left = step(-12, 12, x - CX);
      const spine = 1 - step(354, 394, y);
      return { Spine: spine, Hips: (1 - spine) * (1 - leg), LeftUpLeg: left * leg, RightUpLeg: (1 - left) * leg };
    },
    extras({ T, at, unit, headScale }) {
      const u = unit * headScale, list = [{ bone: 'Head', geometry: hair({ T, at }) }];
      const gold = [new T.Color('#6e4312'), new T.Color('#e0a63c'), new T.Color('#ffe08c')];
      const shade = k => k < .5 ? gold[0].clone().lerp(gold[1], k * 2) : gold[1].clone().lerp(gold[2], k * 2 - 1);
      const skin = new T.Color('#d98f5a'), deep = new T.Color('#8a4c2c');
      for (const s of [-1, 1]) {
        const ear = new T.SphereGeometry(1, 10, 7);
        paint(T, ear, p => deep.clone().lerp(skin, step(.25, .75, hypot(p.y, p.z))));
        ear.scale(3.4 * u, 10.5 * u, 6.2 * u); ear.rotateZ(-s * .16); ear.rotateY(-s * .35);
        const e = at(CX + s * 46, 109, 13); ear.translate(e.x, e.y, e.z);
        list.push({ bone: 'Head', geometry: ear });
        // jhumka: stud, dome and beaded rim, turned on a lathe
        const bellShape = new T.LatheGeometry([[0, 0], [1.6, .2], [1.8, 2], [1.2, 3], [4.5, 4.4], [8, 8], [9.6, 12.6], [10.8, 13.6], [10.8, 15.6], [9, 16.8], [0, 14]].map(([r, h]) => new T.Vector2(r * u, -h * u)), 14);
        paint(T, bellShape, (p, n) => { const h = -p.y / u, a = Math.atan2(p.x, p.z); return shade(clamp(.5 + .3 * n.y + .1 * sin(a * 7) * step(4, 6, h) - (h > 11.8 && h < 13.2 ? .35 : 0) + (h > 13.2 ? .15 + .2 * cos(a * 14) : 0))); });
        const d = at(CX + s * 47, 121, 17); bellShape.translate(d.x, d.y, d.z);
        list.push({ bone: 'Head', geometry: bellShape });
        const stud = new T.SphereGeometry(3.2 * u, 8, 5); paint(T, stud, (p, n) => shade(.55 + .4 * n.y));
        stud.translate(d.x, d.y + 1.5 * u, d.z + .5 * u); list.push({ bone: 'Head', geometry: stud });
        // bangle over the wrist seam
        const a = at(CX + s * 146, 310, 0, false), b = at(CX + s * 205, 411, 0, false), along = b.clone().sub(a).normalize();
        const ring = new T.LatheGeometry([[10.8, -5], [13.6, -4], [13.6, -1], [12.2, 0], [13.6, 1], [13.6, 4], [10.8, 5]].map(([r, h]) => new T.Vector2(r * unit, h * unit)), 18);
        paint(T, ring, p => shade(abs(p.y) < .5 * unit ? .15 : .62));
        ring.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along));
        const c = b.clone().addScaledVector(along, 3 * unit); ring.translate(c.x, c.y, c.z);
        const wrist = new T.SphereGeometry(1, 10, 6); paint(T, wrist, () => skin); wrist.scale(10.6 * unit, 9 * unit, 10.2 * unit);
        wrist.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along)); wrist.translate(c.x, c.y, c.z);
        list.push({ bone: (s < 0 ? 'Right' : 'Left') + 'ForeArm', geometry: wrist });
        list.push({ bone: (s < 0 ? 'Right' : 'Left') + 'ForeArm', geometry: ring });
      }
      finery(T, at, unit, list);
      waves(T, at, unit, list);
      return list;
    },
  },
};
