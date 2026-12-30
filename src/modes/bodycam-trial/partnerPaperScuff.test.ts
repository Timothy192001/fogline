import assert from 'node:assert/strict'
import { Builder, buildAsylum, type Sheet } from './asylum.ts'
import { paperScuff } from './partnerPaperScuff.ts'

function fixture(sheet: Sheet) {
  const position = new Float32Array(sheet.position), normal = new Float32Array(sheet.normal)
  const rest = position.slice(), flat = normal.slice()
  const motion = paperScuff(position, normal)!
  function settled() {
    assert.equal(motion.active, false)
    assert.deepEqual(position, rest)
    assert.deepEqual(normal, flat)
    assert.equal(motion.advance(1 / 60), false)
  }
  return { position, normal, rest, flat, motion, settled }
}

// At the origin, page 0's centre is nearer, but the short edge of the
// quarter-turned page 1 is only 1.5 mm away. Both are within reach.
const b = new Builder(() => 0)
const page = () => b.box('paper', [0, 0.004, 0], [0.21, 0.002, 0.297])
b.place([-0.13, 0, 0], 0, page)
b.place([0.15, 0, 0], Math.PI / 2, page)
const pair = b.sheets.get('paper')!
const boot = { x: 0, y: 0, z: 0 }

for (const hz of [30, 60]) {
  const { position, normal, rest, flat, motion, settled } = fixture(pair)
  motion.land(boot, 3.5)
  let peak = 0
  for (let frame = 1; frame <= Math.ceil(0.45 * hz); frame++) {
    motion.advance(1 / hz)
    const lift = position[73] - rest[73]
    assert.ok(lift >= 0 && lift <= 0.03000001)
    peak = Math.max(peak, lift)
    for (let v = 0; v < 48; v++) {
      const i = 3 * v
      const free = v >= 24 && !(v & 4)
      assert.equal(position[i], rest[i])
      assert.equal(position[i + 2], rest[i + 2])
      assert.ok(Math.abs(position[i + 1] - rest[i + 1] - (free ? lift : 0)) < 1e-8)
      if (!free) assert.deepEqual(normal.subarray(i, i + 3), flat.subarray(i, i + 3))
    }
    // The tilted top catches light from +X. Bottom faces stay opposed.
    if (lift > 0.001) {
      const top = 72 + 3 * 10
      assert.ok(normal[top] > 0)
      assert.ok(Math.abs(Math.hypot(...normal.subarray(top, top + 3)) - 1) < 1e-6)
      assert.equal(normal[top], -normal[top - 6])
    }
  }
  assert.ok(peak > 0.028)
  settled()
}

{
  const { motion, settled, position, rest } = fixture(pair)
  // Just beyond reach, past a corner (not an infinite edge), wrong floor.
  for (const at of [{ ...boot, x: -0.436 }, { x: -0.39, y: 0, z: 0.3 }, { ...boot, y: 3 }]) {
    motion.land(at, 2)
    settled()
  }
  motion.land(boot, 0)
  settled()
  motion.land({ ...boot, x: -0.434 }, 3)
  motion.advance(0.08)
  assert.ok(position[1] > rest[1] && position[1] < rest[1] + 0.006)
  motion.restore()
  settled()
}

// Repeated landings pick up the falling edge without stacking offsets.
// A miss in mid-flight must neither drop the page nor extend the motion.
for (const hz of [30, 60]) {
  const { motion, position, rest, settled } = fixture(pair)
  for (let step = 0; step < 10; step++) {
    const before = position.slice()
    motion.land(boot, 4)
    motion.advance(0)
    assert.deepEqual(position, before)
    for (let frame = 0; frame < hz / 5; frame++) {
      motion.advance(1 / hz)
      assert.ok(position[73] - rest[73] <= 0.03000001)
    }
    assert.ok(position[73] > rest[73])
  }
  motion.land({ ...boot, z: 2 }, 3)
  for (let frame = 0; frame < Math.ceil(hz / 4); frame++) motion.advance(1 / hz)
  settled()
  motion.land(boot, 1)
  motion.advance(0.08)
  motion.land({ ...boot, x: -0.235 }, 3)
  motion.advance(0.08)
  assert.deepEqual(position.subarray(72), rest.subarray(72))
  assert.ok(position[1] > rest[1])
  motion.restore()
  settled()
}

// Exercise the real packed batch, including arbitrary yaw and staggered Y.
// Cancel during a lift, then check every borrowed float for cumulative drift.
const { motion, position, rest, settled } = fixture(buildAsylum().get('paper')!)
for (let i = 0; i < rest.length; i += 72) {
  motion.land({ x: (rest[i] + rest[i + 12]) / 2, y: 0, z: (rest[i + 2] + rest[i + 14]) / 2 }, 2)
  motion.advance(0.08)
  assert.ok(position[i + 1] > rest[i + 1])
  assert.equal(position[i + 4], rest[i + 4])
  motion.restore()
  settled()
}
