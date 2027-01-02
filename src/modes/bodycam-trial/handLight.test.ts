import assert from 'node:assert/strict'
import { standing, type Figure, type Vec } from './bounce.ts'
import { HAND_LIGHT, arriving, handFill } from './handLight.ts'

function aim(x: number, z: number, yaw: number, pitch = 0, figures: Figure[] = []) {
  const way: Vec = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
  const hands: Vec = [x + 0.3 * way[0], 1.31 + 0.3 * way[1], z + 0.3 * way[2]]
  return arriving([x, 1.3, z], way, hands, figures)
}
const level = (...at: Parameters<typeof aim>) => Math.max(...handFill(aim(...at), 1))
const right = -Math.PI / 2

// Close plaster floods the hands. The open ward leaves them a dark shape.
const ward = level(0, -7, 0), hall = level(0, 0, 0), wall = level(1.2, -1.5, right)
assert.ok(ward < 0.5 && ward > HAND_LIGHT.floor, `ward ${ward}`)
assert.ok(hall < 0.8, `hall ${hall}`)
assert.ok(wall > 2 * hall && wall > 2.5 * ward, `wall ${wall}`)

// Lit about as well anywhere across the hall, as the beam on the wall is
// metered up close, and with no jump on the way over.
let last = level(-1.68, -1.5, right)
for (let x = -1.63; x <= 1.68; x += 0.05) {
  const next = level(x, -1.5, right)
  assert.ok(next > 1.5 * hall && Math.abs(next - last) < 0.12, `${last} to ${next} at ${x}`)
  last = next
}

// A body in the beam lights the hands, though the hall behind it is far darker.
assert.ok(level(0, 0, 0, 0, [{ x: 0, z: -1 }]) > 1.4 * hall)

// The light comes from the surface: ahead down the hall, below when aimed there.
assert.ok(aim(0, 0, 0).from[2] < -0.95)
assert.ok(aim(1.2, -1.5, right).from[0] > 0.95)
assert.ok(aim(0, 0, 0, -1.3).from[1] < -0.8)

// The lamp cutting out leaves only the hall's own dark.
assert.ok(Math.abs(Math.max(...handFill(aim(1.2, -1.5, right), 0)) - HAND_LIGHT.floor) < 1e-9)
assert.deepEqual(handFill({ color: [0, 0, 0], from: [0, 0, -1] }, 1).map(c => c > 0 && c <= HAND_LIGHT.floor), [true, true, true])

// Every aim, even with a body against the lens, stays finite and in range.
for (let yaw = 0; yaw < 6.3; yaw += 0.21) {
  for (const pitch of [-1.48, -0.7, 0, 0.7, 1.48]) {
    for (const [x, z] of [[-1.68, -7.2], [0, 0], [1.68, 4.2]]) {
      for (const figures of [[], [{ x: x + 0.05, z: z - 0.3 }]]) {
        const light = aim(x, z, yaw, pitch, figures), fill = handFill(light, 1)
        assert.ok(fill.every(c => c > 0 && c <= HAND_LIGHT.limit))
        assert.ok(Math.abs(Math.hypot(...light.from) - 1) < 1e-6)
      }
    }
  }
}

// Only those on their feet stand in the beam.
const at = (x: number) => ({ root: { position: { x, z: 0 } } })
assert.deepEqual(standing([{ ...at(1), alive: true }, { ...at(2), alive: false }], at(3).root).map(f => f.x), [1, 3])
