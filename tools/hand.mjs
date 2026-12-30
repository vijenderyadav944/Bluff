// Models a pair of hands around the finger joints of a rig: soft shapes are blended
// into one skin, then given pads, knuckles, claws or nails, and the character's own colours.
import * as T from 'three';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
// skin: back of the hand. pad: palm side. claw: length in metres (0 = none). nail: polish on a flat nail.
const STYLES = {
  raccoon: { skin: '#5f5049', pad: '#3a2d2a', tip: '#1c1614', claw: .010, thick: .94 },
  fox: { skin: '#b8562a', pad: '#5a3226', tip: '#5b1420', claw: .008, thick: .92, wrist: .029, sock: '#3a211b' },
  bear: { skin: '#67391f', pad: '#3b2219', tip: '#1d1310', claw: .017, thick: 1.24, shaggy: 1, wrist: .036 },
  raven: { skin: '#23222b', pad: '#17161c', tip: '#0c0c10', claw: .018, thick: .94, scales: 1 },
  leopard: { skin: '#dcc6a8', pad: '#b98d7c', tip: '#6e1a22', claw: .009, thick: 1.04, spots: '#4a3324' },
  ram: { skin: '#a8784c', pad: '#6d4a33', tip: '#3a271b', claw: .006, thick: 1.12, blunt: 1 },
  owl: { skin: '#b98146', pad: '#7d5a37', tip: '#1c1512', claw: .017, thick: 1, spots: '#5a371d', scales: 1 },
  panther: { skin: '#2b2730', pad: '#1b171d', tip: '#0d0b0e', claw: .010, thick: 1.06 },
  rabbit: { skin: '#e6d3c4', pad: '#d9a69c', tip: '#5d2338', claw: .006, thick: 1.08 },
  lioness: { skin: '#cf8f45', pad: '#9a6038', tip: '#7a1c22', claw: .009, thick: 1.04 },
  zebra: { skin: '#d8cdc4', pad: '#4b4146', tip: '#1d1a1f', claw: .006, thick: 1.04, stripes: '#29252b' },
  doe: { skin: '#94562f', pad: '#6d4130', tip: '#3d1626', claw: .006, thick: .98 },
  meera: { skin: '#c98552', pad: '#d8986a', tip: '#a3172a', nail: 1, claw: .004, thick: .95, wrist: .0245 },
};
const linear = hex => new T.Color(hex);
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const noise = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const soft = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = v => { v -= Math.floor(v); return v * v * (3 - 2 * v); }, u = f(x), v = f(y), w = f(z);
  let r = 0;
  for (let i = 0; i < 8; i++) { const a = i & 1, b = i >> 1 & 1, c = i >> 2; r += noise(X + a, Y + b, Z + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w); }
  return r;
};

export function buildHands(bones, name, scale = 1, skin) {
  const style = { ...(STYLES[name] ?? STYLES.raccoon) };
  if (skin) style.skin = skin; // matched to the drawn arms
  const thick = style.thick / scale;
  const at = Object.fromEntries(bones.map(b => [b.name, new T.Vector3().setFromMatrixPosition(b.world)]));
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));
  const vertices = [], index = [], sharp = []; // claws are kept apart so they survive simplification
  for (const side of ['Right', 'Left']) {
    const s = side === 'Right' ? -1 : 1, J = n => at[side + 'Hand' + n];
    const wrist = at[side + 'Hand'], along = J('Middle1').clone().sub(wrist).normalize();
    const across = J('Index1').clone().sub(J('Pinky1')); across.addScaledVector(along, -across.dot(along)).normalize();
    const palm = along.clone().cross(across).multiplyScalar(s).normalize();
    const span = J('Index1').distanceTo(J('Pinky1')), size = J('Middle1').distanceTo(wrist);
    const parts = [], claws = [], knuckles = [];
    // part: capsule a-b with radii ra-rb, squashed along the palm normal, owned by a bone
    const part = (a, b, ra, rb, bone, flat = 1) => parts.push({ a, d: b.clone().sub(a), l: b.distanceToSquared(a), ra: ra * thick, rb: rb * thick, bone: boneIndex.get(side + bone), flat });
    const tipOf = (p2, p3) => p3.clone().add(p3.clone().sub(p2).multiplyScalar(.82));
    const cut = wrist.clone().addScaledVector(along, -.055);
    const cuff = style.wrist ?? .031;
    part(cut, wrist.clone().addScaledVector(along, .004), cuff, cuff * .9, 'Hand', 1.16);
    FINGERS.forEach((f, i) => {
      const p1 = J(f + 1), p2 = J(f + 2), p3 = J(f + 3), tip = tipOf(p2, p3), r = [.0112, .0118, .011, .0095][i];
      const root = wrist.clone().addScaledVector(along, size * .16).addScaledVector(across, span * [.3, .1, -.1, -.28][i]);
      part(root, p1, .0165, .0142, 'Hand', 1.12);
      part(p1, p2, r * 1.12, r, 'Hand' + f + 1); part(p2, p3, r * 1.02, r * .93, 'Hand' + f + 2); part(p3, tip, r * .95, r * .78, 'Hand' + f + 3);
      knuckles.push([p1, r * 1.5], [p2, r * 1.1], [p3, r]);
      claws.push([tip, tip.clone().sub(p3).normalize(), r, 'Hand' + f + 3]);
    });
    {
      const p1 = J('Thumb1'), p2 = J('Thumb2'), p3 = J('Thumb3'), tip = tipOf(p2, p3);
      part(wrist.clone().addScaledVector(along, size * .1).addScaledVector(across, span * .2), p2, .0165, .0148, 'HandThumb1', 1.05);
      part(p1, p2, .0165, .0138, 'HandThumb1'); part(p2, p3, .0135, .0122, 'HandThumb2'); part(p3, tip, .0122, .0095, 'HandThumb3');
      knuckles.push([p2, .016], [p3, .013]);
      claws.push([tip, tip.clone().sub(p3).normalize(), .0118, 'HandThumb3']);
    }
    // heel of the hand and the soft pads
    const pads = [[size * .28, .26, .0165], [size * .3, -.26, .0155], [size * .86, .3, .0105], [size * .9, 0, .0105], [size * .84, -.3, .0098]]
      .map(([l, c, r]) => ({ p: wrist.clone().addScaledVector(along, l).addScaledVector(across, span * c).addScaledVector(palm, .0095 * thick), r: r * thick }));
    const q = new T.Vector3();
    const segment = (P, p, x, y, z) => {
      let dx = x - P.a.x, dy = y - P.a.y, dz = z - P.a.z;
      const t = clamp((dx * P.d.x + dy * P.d.y + dz * P.d.z) / P.l);
      dx -= P.d.x * t; dy -= P.d.y * t; dz -= P.d.z * t;
      if (P.flat !== 1) { const n = (dx * palm.x + dy * palm.y + dz * palm.z) * (P.flat - 1); dx += palm.x * n; dy += palm.y * n; dz += palm.z * n; }
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - (P.ra + (P.rb - P.ra) * t);
    };
    const field = (x, y, z) => {
      // The palm blends widely, the fingers only at their joints, so they never web together.
      let hand = 9, digits = 9, chain = 9, last = -1;
      parts.forEach((P, i) => {
        const d = segment(P, null, x, y, z);
        if (P.flat !== 1) hand = smin(hand, d, .013 * thick);
        else {
          const group = i < 17 ? Math.floor((i - 1) / 4) : 9;
          if (group !== last) { digits = Math.min(digits, chain); chain = 9; last = group; }
          chain = smin(chain, d, .004 * thick);
        }
      });
      digits = Math.min(digits, chain);
      for (const p of pads) hand = smin(hand, Math.hypot(x - p.p.x, y - p.p.y, z - p.p.z) - p.r, .009 * thick);
      let d = smin(hand, digits, .0085 * thick);
      for (const [k, r] of knuckles) { // small bump on the back of each joint
        const l = Math.hypot(x - k.x + palm.x * r * .62 * thick, y - k.y + palm.y * r * .62 * thick, z - k.z + palm.z * r * .62 * thick) - r * .62 * thick;
        d = smin(d, l, .005 * thick);
      }
      if (style.shaggy) d -= .0012 * soft(x * 260, y * 260, z * 260);
      return d;
    };
    /* surface nets */
    const h = .0038 / Math.sqrt(scale), box = new T.Box3();
    for (const P of parts) for (const e of [P.a, P.a.clone().add(P.d)]) { box.expandByPoint(e.clone().addScalar(.056 * thick)); box.expandByPoint(e.clone().addScalar(-.056 * thick)); }
    const n = ['x', 'y', 'z'].map(k => Math.ceil((box.max[k] - box.min[k]) / h) + 1), grid = new Float32Array(n[0] * n[1] * n[2]);
    const id = (i, j, k) => (k * n[1] + j) * n[0] + i, o = box.min;
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) grid[id(i, j, k)] = field(o.x + i * h, o.y + j * h, o.z + k * h);
    const cell = new Map(), normal = new T.Vector3(), base = linear(style.skin), pad = linear(style.pad), dark = linear(style.tip), spots = style.spots && linear(style.spots), stripes = style.stripes && linear(style.stripes), sock = style.sock && linear(style.sock);
    const grad = (x, y, z) => { const e = .0012; return normal.set(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)).normalize(); };
    const arm = boneIndex.get(side + 'ForeArm');
    const skinOf = (x, y, z) => {
      const w = new Map();
      for (const P of parts) { const v = Math.exp(-Math.max(-.004, segment(P, null, x, y, z)) / (.0032 * thick)); w.set(P.bone, Math.max(w.get(P.bone) ?? 0, v)); }
      // The wrist belongs to the forearm, so it stays in the sleeve when the hand bends.
      const back = -((x - wrist.x) * along.x + (y - wrist.y) * along.y + (z - wrist.z) * along.z), f = clamp((back + .016) / .046), turn = f * f * (3 - 2 * f);
      if (turn) { for (const [b, v] of w) w.set(b, v * (1 - turn)); w.set(arm, turn * Math.max(1, ...w.values())); }
      const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, e) => a + e[1], 0);
      return [[0, 1, 2, 3].map(i => top[i]?.[0] ?? 0), [0, 1, 2, 3].map(i => (top[i]?.[1] ?? 0) / sum)];
    };
    const add = (x, y, z) => {
      const g = grad(x, y, z).clone(), [joints, weights] = skinOf(x, y, z);
      // How open the surface is a few millimetres out: creases and gaps between fingers go darker.
      let open = 0; for (const r of [.004, .009, .016]) open += clamp(field(x + g.x * r, y + g.y * r, z + g.z * r) / r) / 3;
      q.set(x, y, z).sub(wrist);
      const l = q.dot(along) / size, c = q.dot(across) / span, front = clamp(g.dot(palm) * 1.6 - .25), colour = base.clone();
      if (sock) colour.lerp(sock, clamp((l - .35) * 1.1) * .85);
      const grain = soft(x * 420, y * 420, z * 420) * .5 + soft(x * 900, y * 170, z * 900) * .5;
      colour.multiplyScalar(.70 + .60 * grain);
      if (spots) { const v = soft(x * 95 + 7, y * 95, z * 95); if (v > .6) colour.lerp(spots, clamp((v - .6) * 9) * (1 - front) * .85); }
      if (stripes) { const v = Math.sin(l * 13 + 1.3 * soft(x * 60, y * 60, z * 60)); colour.lerp(stripes, clamp(v * 3 - .6) * .9); }
      if (style.scales) colour.multiplyScalar(.82 + .3 * Math.abs(Math.sin(l * 34 + soft(x * 120, y * 120, z * 120))));
      colour.lerp(pad.clone().multiplyScalar(.9 + .2 * grain), front * .8);
      for (const [k, r] of knuckles) { const d = Math.hypot(x - k.x, y - k.y, z - k.z); if (d < r * 1.7 * thick) colour.multiplyScalar(1 - .09 * (1 - front) * (1 - d / (r * 1.7 * thick))); }
      const shade = 1 - open; // creases go warm, not black, so pale hands stay fleshy
      colour.r *= 1.04 - .44 * shade; colour.g *= 1.04 - .58 * shade; colour.b *= 1.04 - .64 * shade;
      vertices.push({ side, position: [x, y, z], normal: g.toArray(), joints, weights, colour: colour.toArray() });
      return vertices.length - 1;
    };
    for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
      let mask = 0, cx = 0, cy = 0, cz = 0, count = 0; const v = [];
      for (let c = 0; c < 8; c++) { v[c] = grid[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; if (v[c] < 0) mask |= 1 << c; }
      if (!mask || mask === 255) continue;
      for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) { const e = a | b; if ((v[a] < 0) !== (v[e] < 0)) { const t = v[a] / (v[a] - v[e]); cx += (a & 1) + (b === 1 ? t : 0); cy += (a >> 1 & 1) + (b === 2 ? t : 0); cz += (a >> 2) + (b === 4 ? t : 0); count++; } }
      cell.set(id(i, j, k), add(o.x + (i + cx / count) * h, o.y + (j + cy / count) * h, o.z + (k + cz / count) * h));
    }
    const quad = (a, b, c, d, flip) => { const v = [a, b, c, d].map(e => cell.get(e)); if (v.some(e => e === undefined)) return; index.push(...(flip ? [v[0], v[2], v[1], v[0], v[3], v[2]] : [v[0], v[1], v[2], v[0], v[2], v[3]])); };
    for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
      const v = grid[id(i, j, k)] < 0;
      if (v !== grid[id(i + 1, j, k)] < 0) quad(id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k), !v);
      if (v !== grid[id(i, j + 1, k)] < 0) quad(id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1), !v);
      if (v !== grid[id(i, j, k + 1)] < 0) quad(id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k), !v);
    }
    /* claws, or flat polished nails */
    if (style.claw) for (const [tip, dir, r, bone] of claws) {
      const R = r * thick, up = palm.clone().multiplyScalar(-1).addScaledVector(dir, palm.dot(dir)).normalize(), wide = dir.clone().cross(up);
      const g = style.nail ? new T.SphereGeometry(1, 10, 6) : new T.CylinderGeometry(.03, 1, 1, 8, 4).translate(0, .5, 0) /* ConeGeometry drops faces when it has several height segments */;
      const pos = g.attributes.position, start = vertices.length, L = style.claw;
      const place = new T.Matrix4().makeBasis(wide, dir, up);
      if (!style.nail) for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); pos.setZ(i, pos.getZ(i) * .8 - (style.blunt ? 0 : y * y * .9)); }
      g.scale(...(style.nail ? [R * .62, R * .95 + L, R * .2] : [R * (style.blunt ? .72 : .6), R * .8 + L, R * .62]));
      g.applyMatrix4(place).translate(...tip.clone().addScaledVector(dir, style.nail ? R * .1 : R * .1).addScaledVector(up, style.nail ? R * .62 : R * .22).toArray());
      g.computeVertexNormals();
      const b = boneIndex.get(side + bone);
      for (let i = 0; i < pos.count; i++) vertices.push({ side, position: [pos.getX(i), pos.getY(i), pos.getZ(i)], normal: [0, 1, 2].map(a => g.attributes.normal.getComponent(i, a)), joints: [b, 0, 0, 0], weights: [1, 0, 0, 0], colour: dark.toArray() });
      sharp.push(...Array.from(g.index.array, i => i + start));
    }
  }
  return { vertices, index, sharp };
}
