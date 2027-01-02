import assert from 'node:assert/strict'
import { DOORS, FOOTPRINT, HALL } from './asylum.ts'
import { bootReflections } from './bootReflections.ts'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)
const right = { x: 1, y: 0, z: 0 }
const step = (x: number, foot = 0, z = 0, micZ = z, axis = right) =>
  bootReflections({ position: { x, y: 0, z }, yaw: 0 }, foot, { x, y: 1.46, z: micZ }, axis)

// At the centre, the two boots give mirror images. The nearer wall
// answers first, after the time already covered by the direct sound.
const [left, near] = step(0)
const [mirror, far] = step(0, 1)
close(near.delay, (Math.hypot(2 * HALL.wall - 0.12, 1.46) - Math.hypot(0.12, 1.46)) / 343)
close(near.delay, mirror.delay)
close(near.gain, mirror.gain)
close(near.pan, -mirror.pan)
close(left.delay, far.delay)
assert.ok(near.delay < left.delay && near.gain > left.gain && near.pan > 0)

// Turning the mic around reverses stereo without retiming either wall.
const beside = step(-1.5)
const turned = step(-1.5, 0, 0, 0, { ...right, x: -1 })
assert.ok(beside[0].gain > 3 * beside[1].gain)
beside.forEach((tap, i) => {
  close(tap.pan, -turned[i].pan)
  close(tap.delay, turned[i].delay)
})

// A return crossing the open ward weakens only on that side. Even if
// the boot is inside the doorway, the sound can bounce off the jamb.
const door = DOORS.find(d => d.ajar && !d.boarded)!
const open = step(0, 0, door.at)
close(open[0].gain, left.gain / 4)
close(open[1].gain, near.gain)
const jamb = door.at + door.width / 2
close(step(0, 0, jamb)[0].gain, left.gain)
const crossing = step(0, 0, jamb - 0.05, jamb + 0.1)
close(crossing[0].gain, step(0, 0, 0, 0.15)[0].gain)
close(step(0, 0, -0.1)[0].gain, left.gain)

// Camera sway, backing away and both ends of the walkable lane.
for (const x of [-FOOTPRINT.x, 0, FOOTPRINT.x]) {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    for (const foot of [0, 1]) {
      const player = { position: { x, y: 0, z: 0 }, yaw }
      const mic = { x: x + Math.sign(x) * 0.23, y: 1.38, z: -0.12 }
      const taps = bootReflections(player, foot, mic, { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) })
      assert.equal(taps.length, 2)
      assert.ok(taps.every(t => t.delay > 0 && t.delay < 0.03 && Math.abs(t.pan) <= 1))
      assert.ok(taps[0].gain + taps[1].gain < 0.35)
    }
  }
}
