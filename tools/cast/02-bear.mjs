// Points are pixels on a 900 px tall front/back drawing. See sculpt.mjs.
import path from 'node:path';
const { min, max, abs, sqrt, exp } = Math;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
const step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const X = 342;

const sheet = {
  center: X, backCenter: 1008, top: 35, floor: 875, height: 1.8,
  headScale: 1.24, handScale: 1.14, hand: '#7a4728', split: 14,
  joints: {
    head: [342, 176], neck: [342, 212], shoulder: [222, 248], shoulderTop: [246, 176], armpit: [220, 352],
    elbow: [150, 352], wrist: [97, 424], hip: [284, 440], knee: [268, 650], ankle: [247, 800],
  },
  eyes: [[319, 98], [377, 98]], eyeSize: [13, 8],
  depth: { torso: .78, head: .9, arm: .9, leg: .92 },
  front: [[342, 360, 95, 80, 16]],
};

// A round skull on a thick neck. Plain inflation gives the head a flat, boxy side.
const oval = (dx, dy, rx, ry, rz) => rz * sqrt(max(0, 1 - (dx / rx) ** 2 - (dy / ry) ** 2));
const join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * .25; };
const bump = (x, y, cx, cy, rx, ry, a, p = 1) => a * exp(-((((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) ** p));
sheet.depthAt = (x, y, { z, front, arm }) => {
  const own = (1 - step(186, 226, y)) * (1 - arm);
  if (own <= 0) return z;
  const dx = x - X, side = abs(dx);
  const skull = oval(dx, y - 112, 90, 74, front ? 64 : 76);
  const neck = step(112, 160, y) * oval(dx, 0, mix(93, 112, step(165, 210, y)), 1, front ? 56 : 58);
  const cheek = oval(side - 52, y - 136, 44, 40, front ? 40 : 30);
  const ear = min(abs(z), 15) * step(28, 44, side);
  let d = join(join(skull, neck, 22), join(cheek, ear, 8), 18);
  if (front) d += bump(x, y, 351, 139, 34, 25, 36, 1.3) + bump(x, y, 351, 131, 16, 12, 8) + bump(x, y, 350, 86, 50, 8, 5);
  d = min(d, abs(z) * 2.6); // both halves meet at the outline
  return mix(z, front ? d : -d, own);
};

// The painted rim light on the cheeks would run along the whole side of the head. Turn it back into fur.
async function drawing({ sharp, root }) {
  const { data, info } = await sharp(path.join(root, 'assets/textures/incoming/02-bear-views.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info, S = H / 900;
  for (let y = 0; y < 232 * S; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, r = data[i], g = data[i + 1], b = data[i + 2];
    if (min(r, g, b) > 190 || r - b < 34) continue; // backdrop, shirt whites, nose
    const front = x < W / 2, dx = abs(x / S - (front ? X : 1008)), Y = y / S;
    const warm = clamp((r - b - 34) / 40), pale = clamp((g / r - .74) / .08); // the shirt is paler than fur
    let w = front ? step(40, 62, dx) * step(78, 104, Y) : step(44, 70, dx);
    w = max(w, .55 * (1 - step(70, 96, Y)) * step(30, 50, dx)) * warm * (1 - pale * step(150, 172, Y));
    const n = (r * .3 + g * .59 + b * .11) / 255, k = .50 + .95 * min(n, .62);
    data[i] = mix(r, 152 * k, w); data[i + 1] = mix(g, 86 * k, w); data[i + 2] = mix(b, 48 * k, w);
  }
  return sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

export default { scale: 1.16, lid: '#6b3f24', sheet, drawing };
