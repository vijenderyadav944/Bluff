const { test } = require('node:test');
const assert = require('node:assert/strict');

test('removing seats down to two players keeps the table centred', async () => {
  const { seatAngle } = await import('../public/seating.mjs');
  for (let opponents = 5; opponents >= 1; opponents--) {
    assert.equal(seatAngle(0, opponents), Math.PI);
    const angles = Array.from({ length: opponents }, (_, i) => seatAngle(i + 1, opponents));
    assert.ok(angles.every(Number.isFinite));
    assert.equal(new Set(angles).size, opponents);
    assert.ok(Math.abs(angles[0] + angles.at(-1)) < 1e-10);
  }
  assert.equal(seatAngle(1, 1), 0);
});
