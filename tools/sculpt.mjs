// Builds a rigged 3D character from one front/back drawing (NN-name-views.png).
// The outline is inflated into a solid, the drawing is projected onto it, and the
// skeleton and hands are borrowed from an existing rigged model.
import sharp from 'sharp';
import * as T from 'three';
import { Document } from '@gltf-transform/core';
import { buildHands } from './hand.mjs';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const G = 3; // grid spacing in pixels

// Everything connected to the border that looks like the plain backdrop is outside.
function cutout(data, w, h) {
  const out = new Uint8Array(w * h), stack = [];
  const plain = i => { const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2]; return Math.min(r, g, b) > 196 && Math.max(r, g, b) - Math.min(r, g, b) < 12; };
  const push = i => { if (!out[i] && plain(i)) { out[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    if (x) push(i - 1); if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w);
  }
  return Float32Array.from(out, v => 1 - v);
}
function blur(src, w, h, r) {
  let a = src;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[clamp(y + dy * k, 0, h - 1) * w + clamp(x + dx * k, 0, w - 1)];
      b[y * w + x] = s / (2 * r + 1);
    }
    a = b;
  }
  return a;
}
// Distance to the outline, in pixels (two-pass chamfer).
function depthInside(mask, w, h) {
  const d = Float32Array.from(mask, v => v > .5 ? 1e6 : 0);
  const pass = (ys, xs, near) => { for (const y of ys) for (const x of xs) {
    let v = d[y * w + x];
    for (const [dx, dy, c] of near) { const X = x + dx, Y = y + dy; v = Math.min(v, (X < 0 || Y < 0 || X >= w || Y >= h ? 0 : d[Y * w + X]) + c); }
    d[y * w + x] = v;
  } };
  const xs = [...Array(w).keys()], ys = [...Array(h).keys()];
  pass(ys, xs, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]);
  pass(ys.reverse(), xs.slice().reverse(), [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]]);
  return d;
}

export async function sculpt(file, name, spec, rig) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info, S = H / 900; // specs are written on a 900 px tall sheet
  const px = p => [p[0] * S, p[1] * S];
  const cx = spec.center * S, bx = spec.backCenter * S, floor = spec.floor * S, k = spec.height / ((spec.floor - spec.top) * S);
  const mirror = p => [2 * cx - p[0], p[1]];
  const J = Object.fromEntries(Object.entries(spec.joints).map(([n, p]) => [n, px(p)])); // the character's right side
  const full = cutout(data, W, H);
  const inside = depthInside(full, W, H);

  /* outline without the drawn hands */
  const body = Float32Array.from(full);
  const half = W >> 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x >= half) { body[y * W + x] = 0; continue; }
    for (const m of [p => p, mirror]) {
      const a = m(J.elbow), b = m(J.wrist), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / l, dy = (b[1] - a[1]) / l;
      if ((x - b[0]) * dx + (y - b[1]) * dy > 0 && Math.sign(x - cx) === Math.sign(b[0] - cx) && Math.abs((x - b[0]) * dy - (y - b[1]) * dx) < 110 * S) body[y * W + x] = 0;
    }
  }
  const soft = blur(blur(body, W, H, 2), W, H, 1);

  /* inflate: solve a membrane over the outline; its square root is a round cross-section */
  const gw = Math.floor(half / G), gh = Math.floor(H / G);
  const f = new Float32Array(gw * gh), u = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const outline = soft[y * G * W + x * G] - .5;
    f[y * gw + x] = spec.profile?.(x * G / S, y * G / S, outline) ?? outline;
  }
  for (let n = 0; n < 900; n++) for (let y = 1; y < gh - 1; y++) for (let x = 1 + ((y + n) & 1); x < gw - 1; x += 2) {
    const i = y * gw + x;
    if (f[i] > 0) u[i] += 1.9 * ((u[i - 1] + u[i + 1] + u[i - gw] + u[i + gw] + 2 * G * G) / 4 - u[i]);
  }

  // First and last pixel of the solid stretch each pixel belongs to.
  const runs = new Int16Array(W * H * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W;) {
    if (full[y * W + x] < .5) { x++; continue; }
    const a = x; while (x < W && full[y * W + x] > .5) x++;
    for (let i = a; i < x; i++) { runs[(y * W + i) * 2] = a; runs[(y * W + i) * 2 + 1] = x; }
  }
  /* skin weights from the position on the drawing */
  const spine = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'];
  const hipY = J.hip[1], neckY = J.neck[1], headY = J.head[1];
  const spineY = [hipY - 6 * S, ...[.2, .42, .66].map(t => mix(hipY, neckY, t)), neckY, headY];
  const weights = (x, y) => { const w = skin0(x, y); return spec.weightsAt ? spec.weightsAt(x / S, y / S, w) : w; };
  const skin0 = (x, y) => {
    const w = {}, add = (n, v) => { if (v > .001) w[n] = (w[n] ?? 0) + v; };
    const right = x < cx, m = right ? p => p : mirror, side = right ? 'Right' : 'Left';
    const a = m(J.armpit), b = m(J.shoulderTop);
    let nx = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    let out = (x - a[0]) * nx + (y - a[1]) * ny;
    if (((right ? -1 : 1) * nx) < 0) out = -out;
    let arm = y > headY + 8 * S && y < J.wrist[1] + 40 * S ? step(-16 * S, 20 * S, out) * step(headY + 8 * S, headY + 30 * S, y) : 0;
    // Below the armpit, whatever is joined to the centre line is body or skirt, not arm.
    if (arm && y > a[1] + 8 * S) { const row = clamp(Math.round(y), 0, H - 1) * W, q = clamp(Math.round(x), 0, W - 1);
      for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) { const r = (row + clamp(q + d, 0, W - 1)) * 2; if (!runs[r + 1]) continue; if (runs[r] < cx && runs[r + 1] > cx) arm = 0; break; } }
    if (arm) {
      const s = m(J.shoulder), e = m(J.elbow), h = m(J.wrist), d1 = Math.hypot(e[0] - s[0], e[1] - s[1]), d2 = Math.hypot(h[0] - e[0], h[1] - e[1]);
      const dx = (e[0] - s[0]) / d1 + (h[0] - e[0]) / d2, dy = (e[1] - s[1]) / d1 + (h[1] - e[1]) / d2, q = Math.hypot(dx, dy);
      const fore = step(-20 * S, 20 * S, ((x - e[0]) * dx + (y - e[1]) * dy) / q);
      add(side + 'Arm', arm * (1 - fore)); add(side + 'ForeArm', arm * fore);
    }
    const rest = 1 - arm;
    const leg = rest * step(hipY - 22 * S, hipY + 58 * S, y);
    const left = step(-spec.split * S, spec.split * S, x - cx);
    for (const [sd, v] of [['Right', leg * (1 - left)], ['Left', leg * left]]) {
      const shin = step(J.knee[1] - 30 * S, J.knee[1] + 30 * S, y), foot = step(J.ankle[1] - 12 * S, J.ankle[1] + 14 * S, y);
      add(sd + 'UpLeg', v * (1 - shin)); add(sd + 'Leg', v * shin * (1 - foot)); add(sd + 'Foot', v * foot);
    }
    const trunk = rest - leg;
    if (trunk > .001) {
      let i = 0; while (i < 5 && y < spineY[i + 1]) i++;
      if (i === 5) add('Head', trunk);
      else { const t = i === 4 ? step(0, 1, (spineY[i] - y) / (spineY[i] - spineY[i + 1])) : clamp((spineY[i] - y) / (spineY[i] - spineY[i + 1])); add(spine[i], trunk * (1 - t)); add(spine[i + 1], trunk * t); }
    }
    return w;
  };

  /* surface */
  const pos = [], uv = [], joints = [], weight = [], colour = [], index = [];
  const boneIndex = new Map(rig.bones.map((b, i) => [b.name, i]));
  const hs = spec.headScale, pivot = J.head;
  const bump = (list, x, y) => (list ?? []).reduce((s, [mx, my, rx, ry, a, p = 1]) => s + a * S * Math.exp(-((((x / S - mx) / rx) ** 2 + ((y / S - my) / ry) ** 2) ** p)), 0);
  const warp = (x, y, z, w) => { const s = 1 + (hs - 1) * w; return [(cx + (x - cx) * s - cx) * k, (floor - (pivot[1] + (y - pivot[1]) * s)) * k, z * s * k]; };
  // Straight projection smears the outline down the sides. Read the outer half of each limb by
  // arc length instead, then stay a few pixels inside the outline.
  const field = blur(inside, W, H, Math.round(3 * S));
  const tops = new Int32Array(W).fill(-1);
  for (let x = 0; x < W; x++) for (let y = 0; y < J.head[1]; y++) if (full[y * W + x] > .5) { tops[x] = y; break; }
  // reach(px, py) is the depth of the surface at another point of the same side.
  const inner = (x, y, z, reach, head) => {
    const X = clamp(Math.round(x), 2, W - 3), Y = clamp(Math.round(y), 2, H - 3);
    let a = 0, b = 0, n = 0;
    for (let d = -5; d <= 5; d++) { const i = (clamp(Y + d, 0, H - 1) * W + X) * 2; if (runs[i + 1]) { a += runs[i]; b += runs[i + 1]; n++; } }
    if (n) {
      a /= n; b /= n;
      const r = (b - a) / 2, t = clamp(Math.min(x - a, b - x) / r);
      if (t < .5) {
        const left = x - a < b - x, zh = Math.max(4 * S, reach(left ? a + r / 2 : b - r / 2, y)), g = .31 * Math.min(1, z / zh) + .38 * t;
        x = left ? a + g * r : b - g * r;
      }
    }
    if (head > .5) {
      const top = tops[X], span = 34 * S, d = y - top;
      if (top >= 0 && d >= 0 && d < span) y = top + span * (.62 * Math.min(1, z / Math.max(4 * S, reach(X, top + span))) + .38 * d / span);
    }
    for (let k = 0; k < 6; k++) {
      const p = clamp(Math.round(x), 3, W - 4), q = clamp(Math.round(y), 3, H - 4), d = field[q * W + p], want = 5 * S;
      if (d >= want) break;
      let gx = field[q * W + p + 3] - field[q * W + p - 3], gy = field[(q + 3) * W + p] - field[(q - 3) * W + p];
      const l = Math.hypot(gx, gy); if (l < .01) break;
      x += gx / l * (want - d) * .7; y += gy / l * (want - d) * .7;
    }
    return [x / W, y / H];
  };
  const surface = (x, y, h, front, w = weights(x, y)) => {
    const head = w.Head ?? 0, sum = p => Object.entries(w).reduce((s, [n, v]) => s + (p.test(n) ? v : 0), 0);
    const arm = sum(/Arm/), leg = sum(/Leg|Foot/), torso = Math.max(0, 1 - head - arm - leg), root = Math.sqrt(Math.max(0, h));
    let z = root * (torso * spec.depth.torso + head * spec.depth.head + arm * spec.depth.arm + leg * spec.depth.leg);
    const near = Math.min(1, root / (9 * S));
    if (front) z += near * bump(spec.front, x, y) + near * 62 * S * step(J.ankle[1] - 4 * S, floor - 14 * S, y);
    else z = -z - near * bump(spec.back, x, y);
    if (spec.depthAt) z = spec.depthAt(x / S, y / S, { z: z / S, front, head, arm, leg, torso }) * S;
    return z;
  };
  const patch = 24, white = [patch * 1.5 / W, patch / 2 / H];
  const addWeights = w => {
    const top = Object.entries(w).sort((p, q) => q[1] - p[1]).slice(0, 4);
    const sum = top.reduce((s, e) => s + e[1], 0);
    for (let i = 0; i < 4; i++) {
      joints.push(top[i] ? boneIndex.get(top[i][0]) : 0);
      weight.push(top[i] ? top[i][1] / sum : 0);
    }
  };
  const vertex = (x, y, h, front) => {
    const w = weights(x, y), head = w.Head ?? 0, z = surface(x, y, h, front, w);
    pos.push(...warp(x, y, z, head));
    const xb = front ? x : bx - (x - cx);
    const reach = (qx, qy) => { const X = front ? qx : cx - (qx - bx); return Math.abs(surface(X, qy, u[clamp(Math.round(qy / G), 0, gh - 1) * gw + clamp(Math.round(X / G), 0, gw - 1)], front)); };
    const tint = spec.surfaceColor?.(x / S, y / S, z / S, front);
    uv.push(...(tint ? white : inner(xb, y, Math.abs(z), reach, head)));
    addWeights(w);
    if (tint) colour.push(tint.r, tint.g, tint.b);
    else colour.push(1, 1, 1);
    return pos.length / 3 - 1;
  };
  const rim = new Map(); // front vertex -> back vertex at the same place
  for (const front of [true, false]) {
    const cache = new Map();
    const node = (x, y) => { const key = y * gw + x; if (!cache.has(key)) cache.set(key, vertex(x * G, y * G, u[key], front)); return cache.get(key); };
    const edge = (x0, y0, x1, y1) => {
      const a = y0 * gw + x0, b = y1 * gw + x1, key = 'e' + Math.min(a, b) + '_' + Math.max(a, b);
      if (!cache.has(key)) { const t = f[a] / (f[a] - f[b]); cache.set(key, vertex(mix(x0, x1, t) * G, mix(y0, y1, t) * G, 0, front)); }
      const v = cache.get(key);
      if (front) rim.set(key, v); else rim.set(v, rim.get(key));
      return v;
    };
    for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw - 1; x++) {
      const c = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], on = c.map(([X, Y]) => f[Y * gw + X] > 0), poly = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3;
        if (on[i]) poly.push(node(...c[i]));
        if (on[i] !== on[j]) poly.push(edge(...c[i], ...c[j]));
      }
      for (let i = 1; i + 1 < poly.length; i++) index.push(...(front ? [poly[0], poly[i + 1], poly[i]] : [poly[0], poly[i], poly[i + 1]]));
    }
  }
  /* smooth normals across the front/back seam */
  const count = pos.length / 3, twin = new Int32Array(count).fill(-1), normal = new Float32Array(count * 3);
  for (const [b, a] of rim) if (typeof b === 'number') { twin[b] = a; twin[a] = b; }
  const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.slice(i, i + 3);
    A.fromArray(pos, a * 3); B.fromArray(pos, b * 3).sub(A); C.fromArray(pos, c * 3).sub(A); B.cross(C);
    for (const v of [a, b, c]) for (const t of [v, twin[v]]) if (t >= 0) { normal[t * 3] += B.x; normal[t * 3 + 1] += B.y; normal[t * 3 + 2] += B.z; }
  }

  /* skeleton: keep the donor's joint axes, move the joints */
  const at = (p, z = 0) => new T.Vector3((p[0] - cx) * k, (floor - p[1]) * k, z);
  const target = { Hips: at([cx, spineY[0]]), Spine: at([cx, spineY[1]]), Spine1: at([cx, spineY[2]]), Spine2: at([cx, spineY[3]]), Neck: at([cx, neckY]), Head: at([cx, headY]) };
  for (const [side, m] of [['Right', p => p], ['Left', mirror]]) {
    target[side + 'Shoulder'] = at(m([mix(cx, J.shoulder[0], .3), J.shoulder[1] - 6 * S]));
    for (const [bone, key] of [['Arm', 'shoulder'], ['ForeArm', 'elbow'], ['Hand', 'wrist'], ['UpLeg', 'hip'], ['Leg', 'knee'], ['Foot', 'ankle']]) target[side + bone] = at(m(J[key]));
  }
  const next = { Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', UpLeg: 'Leg', Leg: 'Foot' };
  const byName = new Map(rig.bones.map(b => [b.name, b]));
  const place = m => new T.Vector3().setFromMatrixPosition(m), swing = {};
  for (const side of ['Right', 'Left']) for (const [a, b] of Object.entries(next)) {
    const from = place(byName.get(side + b).world).sub(place(byName.get(side + a).world)).normalize();
    swing[side + a] = new T.Quaternion().setFromUnitVectors(from, target[side + b].clone().sub(target[side + a]).normalize());
  }
  const move = {}, world = new Map();
  for (const side of ['Right', 'Left']) {
    const wrist = place(byName.get(side + 'Hand').world), s = spec.handScale;
    move[side] = new T.Matrix4().compose(target[side + 'Hand'], swing[side + 'ForeArm'], new T.Vector3(s, s, s)).multiply(new T.Matrix4().makeTranslation(-wrist.x, -wrist.y, -wrist.z));
  }
  for (const b of rig.bones) {
    const q = new T.Quaternion(), p = new T.Vector3(), one = new T.Vector3(1, 1, 1);
    b.world.decompose(p, q, new T.Vector3());
    const hand = b.name.match(/^(Right|Left)Hand/);
    if (hand) { p.applyMatrix4(move[hand[1]]); q.premultiply(swing[hand[1] + 'ForeArm']); }
    else if (target[b.name]) { p.copy(target[b.name]); if (swing[b.name]) q.premultiply(swing[b.name]); }
    else { const parent = byName.get(b.parent); p.sub(place(parent.world)).add(place(world.get(b.parent))); }
    world.set(b.name, new T.Matrix4().compose(p, q, one));
  }

  const extraNormals = [];
  // Split the material boundary. Otherwise triangles sample a streak through
  // the atlas between the neutral swatch and the portrait.
  if (spec.surfaceColor) {
    const copies = new Map();
    const plain = i => uv[2*i] === white[0] && uv[2*i+1] === white[1];
    for (let i = 0; i < index.length; i += 3) {
      if (!plain(index[i]) && !plain(index[i+1]) && !plain(index[i+2])) continue;
      for (let j = i; j < i+3; j++) {
        const v = index[j];
        if (plain(v)) continue;
        if (!copies.has(v)) {
          copies.set(v, pos.length / 3);
          pos.push(...pos.slice(v*3, v*3+3));
          extraNormals.push(...A.fromArray(normal, v*3).normalize());
          weight.push(...weight.slice(v*4, v*4+4));
          joints.push(...joints.slice(v*4, v*4+4));
          uv.push(...white);
          colour.push(...new T.Color(spec.hand));
        }
        index[j] = copies.get(v);
      }
    }
  }

  /* Accessories can follow a single bone or deform with the body. */
  const toBind = (x, y, z = 0, onHead = true) => new T.Vector3(...warp(x * S, y * S, z * S, onHead ? 1 : 0));
  for (const { bone, geometry, color = '#ffffff' } of await spec.extras?.({ T, at: toBind, unit: k * S, headScale: hs }) ?? []) {
    const start = pos.length / 3, g = geometry, c = new T.Color(color);
    if (!g.attributes.normal) g.computeVertexNormals();
    for (let i = 0; i < g.attributes.position.count; i++) {
      pos.push(...A.fromBufferAttribute(g.attributes.position, i)); extraNormals.push(...B.fromBufferAttribute(g.attributes.normal, i));
      uv.push(...white);
      if (bone) {
        joints.push(boneIndex.get(bone), 0, 0, 0); weight.push(1, 0, 0, 0);
      } else {
        // Tailored details share the body's spine and limb weights at each vertex.
        addWeights(weights(cx + A.x / k, floor - A.y / k));
      }
      const t = g.attributes.color; colour.push(...(t ? [c.r * t.getX(i), c.g * t.getY(i), c.b * t.getZ(i)] : [c.r, c.g, c.b]));
    }
    index.push(...(g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i)).map(i => i + start));
  }
  const normals = new Float32Array(pos.length);
  for (let i = 0; i < count; i++) { A.fromArray(normal, i * 3).normalize(); A.toArray(normals, i * 3); }
  normals.set(extraNormals, count * 3);

  const rgb = new T.Color(spec.hand).getRGB({}, T.SRGBColorSpace);
  // Bring both drawings to the same colour where they meet, so the side seam disappears.
  const paint = Buffer.from(data), wide = [0, 1, 2].map(c => {
    const v = new Float32Array(W * H), m = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) if (inside[i] > 3 * S) { v[i] = data[i * 3 + c]; m[i] = 1; }
    const r = Math.round(5 * S), a = blur(blur(v, W, H, r), W, H, r), b = blur(blur(m, W, H, r), W, H, r);
    return a.map((q, i) => b[i] > .01 ? q / b[i] : -1);
  });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, d = inside[i];
    if (d <= 0 || d > 26 * S) continue;
    const t = Math.round(x < half ? bx - (x - cx) : cx - (x - bx));
    if (t < 0 || t >= W || (t < half) === (x < half)) continue;
    const j = y * W + t, w = .5 * (1 - step(6 * S, 26 * S, d));
    for (let c = 0; c < 3; c++) if (wide[c][i] >= 0 && wide[c][j] >= 0) paint[i * 3 + c] = clamp(data[i * 3 + c] + (wide[c][j] - wide[c][i]) * w, 0, 255);
  }
  // Spread the edge colours over the backdrop. The two outlines never match exactly.
  {
    const seen = new Uint8Array(W * H), queue = new Int32Array(W * H); let head = 0, tail = 0;
    for (let i = 0; i < W * H; i++) if (inside[i] > 4 * S) { seen[i] = 1; queue[tail++] = i; }
    while (head < tail) {
      const i = queue[head++], x = i % W;
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j]) { seen[j] = 1; paint.copyWithin(j * 3, i * 3, i * 3 + 3); queue[tail++] = j; }
    }
  }
  const square = (left, r, g, b) => ({ input: { create: { width: patch, height: patch, channels: 3, background: { r, g, b } } }, left, top: 0 });
  const image = await sharp(paint, { raw: { width: W, height: H, channels: 3 } })
    .composite([square(0, rgb.r * 255, rgb.g * 255, rgb.b * 255), square(patch, 255, 255, 255)]).png().toBuffer();

  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(name), skin = doc.createSkin(name), nodes = new Map(), inverse = [];
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  for (const b of rig.bones) nodes.set(b.name, doc.createNode(b.name));
  for (const b of rig.bones) {
    const w = world.get(b.name), local = b.parent ? world.get(b.parent).clone().invert().multiply(w) : w;
    const p = new T.Vector3(), q = new T.Quaternion(); local.decompose(p, q, new T.Vector3());
    nodes.get(b.name).setTranslation(p.toArray()).setRotation(q.toArray());
    (b.parent ? nodes.get(b.parent) : scene).addChild(nodes.get(b.name));
    skin.addJoint(nodes.get(b.name));
    inverse.push(...w.clone().invert().elements);
  }
  skin.setInverseBindMatrices(acc('MAT4', new Float32Array(inverse)));
  const material = doc.createMaterial(name).setBaseColorTexture(doc.createTexture(name).setImage(image).setMimeType('image/png')).setRoughnessFactor(.86).setMetallicFactor(0).setDoubleSided(true);
  const primitive = doc.createPrimitive().setMaterial(material).setIndices(acc('SCALAR', new Uint32Array(index)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', normals))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv))).setAttribute('COLOR_0', acc('VEC3', new Float32Array(colour)))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(joints))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(weight)));
  scene.addChild(doc.createNode('Body').setMesh(doc.createMesh('Body').addPrimitive(primitive)).setSkin(skin));
  addHands(doc, scene, skin, buildHands(rig.bones, name, spec.handScale, spec.hand), move);
  doc.getRoot().setDefaultScene(scene);
  const eye = p => { const q = px(p), v = warp(q[0], q[1], 0, 1); return [+v[0].toFixed(4), +v[1].toFixed(4)]; };
  return { doc, config: { eyes: spec.eyes.map(eye), eyeSize: spec.eyeSize.map(v => +(v * S * k * hs).toFixed(4)) } };
}

// Hands are their own mesh with painted vertices, so they need no texture.
export function addHands(doc, scene, skin, hands, move) {
  const buffer = doc.getRoot().listBuffers()[0], acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const material = doc.createMaterial('Hands').setRoughnessFactor(.78).setMetallicFactor(0), p = new T.Vector3();
  for (const [label, list] of [['Hands', hands.index], ['Claws', hands.sharp]]) {
    if (!list.length) continue;
    const used = [...new Set(list)], at = new Map(used.map((v, i) => [v, i])), n = used.length;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), J = new Uint16Array(n * 4), Q = new Float32Array(n * 4);
    used.forEach((id, i) => {
      const v = hands.vertices[id];
      p.fromArray(v.position); if (move) p.applyMatrix4(move[v.side]); p.toArray(P, i * 3);
      p.fromArray(v.normal); if (move) p.transformDirection(move[v.side]); p.toArray(N, i * 3);
      C.set(v.colour, i * 3); J.set(v.joints, i * 4); Q.set(v.weights, i * 4);
    });
    const primitive = doc.createPrimitive().setMaterial(material).setIndices(acc('SCALAR', Uint32Array.from(list, v => at.get(v))))
      .setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', N)).setAttribute('COLOR_0', acc('VEC3', C)).setAttribute('JOINTS_0', acc('VEC4', J)).setAttribute('WEIGHTS_0', acc('VEC4', Q));
    scene.addChild(doc.createNode(label).setMesh(doc.createMesh(label).addPrimitive(primitive)).setSkin(skin));
  }
}

// The parts of a rigged model that sculpted characters reuse.
export async function donor(bones, world, geometry, image) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const list = bones.map(b => ({ name: b.name.replace(/^mixamorig:?/, ''), parent: b.parent?.isBone ? b.parent.name.replace(/^mixamorig:?/, '') : null, world: world.get(b) }));
  const g = geometry, n = g.attributes.position.count;
  const wrists = Object.fromEntries(['Right', 'Left'].map(side => {
    const p = s => new T.Vector3().setFromMatrixPosition(list.find(b => b.name === side + s).world);
    return [side, { p: p('Hand'), d: p('HandMiddle1').sub(p('Hand')).normalize() }];
  }));
  const info2 = i => {
    let hand = 0, side = g.attributes.position.getX(i) < 0 ? 'Right' : 'Left';
    for (let j = 0; j < 4; j++) if (/Hand/.test(list[g.attributes.skinIndex.getComponent(i, j)].name)) hand += g.attributes.skinWeight.getComponent(i, j);
    const x = clamp(Math.floor(g.attributes.uv.getX(i) * info.width), 0, info.width - 1), y = clamp(Math.floor((1 - g.attributes.uv.getY(i)) * info.height), 0, info.height - 1);
    const o = (y * info.width + x) * 3, r = data[o] / 255, b = data[o + 2] / 255;
    const along = new T.Vector3().fromBufferAttribute(g.attributes.position, i).sub(wrists[side].p).dot(wrists[side].d);
    return { ok: hand > .3 && (along > .055 || (along > -.03 && r - b > .2)), side };
  };
  const all = Array.from({ length: n }, (_, i) => info2(i));
  return { bones: list, isHand: all.map(v => v.ok) };
}
