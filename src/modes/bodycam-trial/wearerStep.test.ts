import assert from 'node:assert/strict'
import { FOLEY, footfalls } from './foley.ts'
import { STEP, advanceGait, startGait, wrap, type Walker } from './wearerStep.ts'

const still = (yaw = 0): Walker => ({ x: 0, z: 0, yaw, vx: 0, vz: 0, stride: 0 })

/** `way` is the direction of travel relative to the view: 0 is forward. */
function walk(speed: number, way: number, seconds: number, fps: number, visit?: (o: Walker, g: ReturnType<typeof startGait>, t: number, from: number) => void, yaw = 0.4) {
  const o = still(yaw), g = startGait(o), dt = 1 / fps
  o.vx = -Math.sin(yaw + way) * speed
  o.vz = -Math.cos(yaw + way) * speed
  for (let n = 1; n <= seconds * fps; n++) {
    const from = o.stride
    o.x += o.vx * dt
    o.z += o.vz * dt
    o.stride += speed * dt
    advanceGait(g, o, dt)
    visit?.(o, g, n * dt, from)
  }
  return { o, g }
}

// Boots land when, and on the side that, the footstep is heard and the camera dips.
for (const speed of [1.85, 3.6]) {
  for (const fps of [30, 60, 144]) {
    const was = [true, true]
    let landings = 0
    walk(speed, 0, 6, fps, (o, g, t, from) => {
      const heard = footfalls(from, o.stride)
      g.boots.forEach((b, i) => {
        if (t > 1.5) {
          assert.equal(b.down && !was[i], heard.includes(i), `boot ${i} at ${t.toFixed(3)} s, ${speed} m/s, ${fps} fps`)
          if (b.down && !was[i]) landings++
        }
        was[i] = b.down
      })
    })
    assert.ok(landings >= Math.floor(4.4 * speed / (FOLEY.strideLength / 2)), `${landings} landings`)
  }
}

// A planted sole never slides, whichever way the wearer moves.
for (const way of [0, Math.PI, Math.PI / 2, -Math.PI / 2, 0.8, 2.4]) {
  const planted: ({ x: number; z: number } | null)[] = [null, null]
  walk(1.85, way, 5, 60, (o, g, t) => g.boots.forEach((b, i) => {
    if (b.down && planted[i]) assert.deepEqual(b.sole, planted[i])
    planted[i] = b.down ? { ...b.sole } : null
    assert.ok(b.lift >= 0 && b.lift < 0.3, `lift ${b.lift}`)
    // Never further from the hips than a leg can reach, even on setting off.
    const reach = Math.hypot(b.x - o.x, b.z - o.z)
    assert.ok(reach < STEP.leg + 0.08, `reach ${reach} at ${t} s going ${way}`)
  }))
}

// Once walking, there is always a boot on the floor or one about to be.
walk(1.85, 0, 5, 60, (_o, g, t) => {
  if (t > 1.5) assert.ok(g.boots.some(b => b.down) || g.boots.some(b => b.lift < 0.09))
})

// Stopping brings the boots back together under the wearer.
{
  const { o, g } = walk(3.6, 0, 2.1, 60)
  o.vx = o.vz = 0
  for (let n = 0; n < 90; n++) advanceGait(g, o, 1 / 60)
  for (const b of g.boots) {
    assert.ok(b.down)
    assert.ok(b.lift < 0.001 && Math.abs(b.pitch) < 0.01)
    assert.ok(Math.hypot(b.x - o.x, b.z - o.z) < STEP.stance + STEP.stagger + STEP.shuffle)
  }
}

// A glance leaves the boots alone. Turning right round steps them after it,
// one at a time, and the waist never winds up.
{
  const o = still(), g = startGait(o)
  o.yaw = 0.35
  for (let n = 0; n < 60; n++) advanceGait(g, o, 1 / 60)
  assert.ok(g.boots.every(b => b.down && b.yaw === 0))
  for (let n = 0; n < 240; n++) {
    o.yaw = Math.min(Math.PI, o.yaw + 3 / 60)
    advanceGait(g, o, 1 / 60)
    assert.ok(g.boots.some(b => b.down), 'one boot stays down')
    assert.ok(Math.abs(wrap(g.hips - o.yaw)) <= 0.951)
  }
  for (const b of g.boots) assert.ok(b.down && Math.abs(wrap(b.yaw - o.yaw)) <= STEP.swivel)
}

// Being dragged down the hall is not a step, and a paused frame changes nothing.
{
  const { o, g } = walk(1.85, 0, 1, 60)
  const before = JSON.stringify(g)
  advanceGait(g, o, 0)
  assert.equal(JSON.stringify(g), before)
  Object.assign(o, { x: 0, z: 3.7, yaw: 0, vx: 0, vz: 0 })
  advanceGait(g, o, 1 / 60)
  for (const b of g.boots) assert.ok(b.down && Math.hypot(b.x - o.x, b.z - o.z) < 0.21)
}

console.log('bodycam wearer step tests passed')
