// Index zero is the viewer. Removing a disconnected seat can leave just
// one opponent, who belongs directly across the table in both cameras.
const halfArc = [0, 0, .68, .94, 1.10, 1.24];

export function seatAngle(index, opponents) {
  if (index === 0) return Math.PI;
  if (opponents === 1) return 0;
  return ((index - 1) / (opponents - 1) * 2 - 1) * halfArc[opponents];
}
