import assert from 'node:assert/strict'
import { FOOTPRINT, type Vec } from './asylum.ts'
import {
  WHEELCHAIR as C, aimedAtChair, chairRattle, chairSqueak, frameSheets, parkChair, rollChair, shootChair, wheelSheet,
  type Chair, type Walker,
} from './wheelchair.ts'

const corners = (o: Chair) => [-C.half, C.half].flatMap(x => [C.back, C.front].map(z => ({
  x: o.x + x * Math.cos(o.heading) + z * Math.sin(o.heading), z: o.z + z * Math.cos(o.heading) - x * Math.sin(o.heading),
})))
const inLane = (o: Chair) => corners(o).every(p =>
  Math.abs(p.x) < FOOTPRINT.x + 0.02 && p.z < FOOTPRINT.near + 0.02 && p.z > FOOTPRINT.far - 0.02)
const speed = (o: Chair) => Math.hypot(o.vx, o.vz)
const facing = (x: number, z: number, heading: number): Chair => ({ ...parkChair(), x, z, heading, left: 0, right: 0 })

// --- Shape: sound meshes, standing on the floor and inside the footprint.
let triangles = 0
const { iron, paper } = frameSheets()
for (const [sheet, wheel, floor] of [[iron, false, 0], [paper, false, null], [wheelSheet(), true, -C.wheel]] as const) {
  const { position, normal, uv, color, index } = sheet
  assert.equal(normal.length, position.length)
  assert.equal(color.length, position.length)
  assert.equal(uv.length / 2, position.length / 3)
  assert.ok([position, normal, uv, color].every(list => list.every(Number.isFinite)))
  assert.ok(index.every(i => i >= 0 && i < position.length / 3))
  triangles += index.length / 3 * (wheel ? 2 : 1)
  let low = Infinity
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = position.slice(i, i + 3)
    low = Math.min(low, y)
    if (wheel) assert.ok(Math.hypot(y, z) < C.wheel + 0.003 && C.track + x < C.half + 0.001)
    else assert.ok(Math.abs(x) < C.half && z > C.back - 0.02 && z < C.front, `${x} ${z}`)
  }
  if (floor !== null) assert.ok(Math.abs(low - floor) < 0.004, `rests on the floor, ${low}`)
}
assert.ok(triangles < 7000, `${triangles} triangles`)

// --- Left alone it stays where it was left, clear of the walls.
{
  const o = parkChair()
  assert.ok(inLane(o))
  for (let i = 0; i < 600; i++) assert.deepEqual(rollChair(o, [], 1 / 60), [])
  assert.deepEqual([o.x, o.z, o.heading], [C.start.x, C.start.z, C.start.heading])
}

// --- It rolls much further along its wheels than across them, then stops.
function pushed(vx: number, vz: number, dt = 1 / 60) {
  const o = facing(0, 0, 0)
  Object.assign(o, { vx, vz })
  for (let t = 0; t < 12; t += dt) rollChair(o, [], dt)
  return o
}
{
  const along = pushed(0, 1.2), across = pushed(1.2, 0)
  assert.equal(speed(along), 0)
  assert.ok(along.z > 0.8 && along.z < 2.5, `rolled ${along.z}`)
  assert.ok(across.x < 0.15, `slid ${across.x}`)
  // Without slipping: the wheels turn by the ground they cover.
  assert.ok(Math.abs(along.left * C.wheel - along.z) < 0.01 && Math.abs(along.right - along.left) < 1e-9)
  for (const dt of [1 / 20, 1 / 144]) assert.ok(Math.abs(pushed(0, 1.2, dt).z - along.z) < 0.03, 'same at any frame rate')
  const turning = facing(0, 0, 0)
  turning.spin = 2
  rollChair(turning, [], 0.05)
  assert.ok(turning.heading > 0 && turning.right > 0 && turning.left < 0, 'turning left, the right wheel leads')
}

// --- Walk something through it from every side at every pace.
function charge(o: Chair, angle: number, pace: number, dt: number, offset = 0) {
  const vx = pace * Math.sin(angle), vz = pace * Math.cos(angle)
  const w: Walker = { x: o.x - 1.5 * Math.sin(angle) + offset * Math.cos(angle), z: o.z - 1.5 * Math.cos(angle) - offset * Math.sin(angle), vx, vz, radius: 0.24 }
  let rattles = 0, squeaks = 0
  for (let t = 0; t < 5; t += dt) {
    w.x += vx * dt
    w.z += vz * dt
    for (const n of rollChair(o, t < 2.5 ? [w] : [], dt)) {
      assert.ok(n.volume > 0 && n.volume <= 1)
      if (n.cue === 'rattle') rattles++
      else squeaks++
    }
    assert.ok(Object.values(o).every(Number.isFinite))
    assert.ok(inLane(o), `left the lane: ${JSON.stringify(o)}`)
    assert.ok(speed(o) < C.most + 0.5)
  }
  return { rattles, squeaks }
}
for (const dt of [1 / 20, 1 / 60, 1 / 144]) {
  for (const pace of [0.7, 1.85, 3.7]) {
    for (let k = 0; k < 12; k++) {
      const o = parkChair(), { rattles } = charge(o, k * Math.PI / 6, pace, dt, (k % 3 - 1) * 0.2)
      assert.ok(Math.hypot(o.x - C.start.x, o.z - C.start.z) > 0.1, 'moved out of the way')
      assert.ok(rattles >= 1 && rattles <= 8, `${rattles} rattles`)
    }
  }
}
{
  // From behind it runs on ahead, squeaking. Off centre it swings round.
  const o = facing(0, 2, Math.PI)
  const { squeaks } = charge(o, Math.PI, 1.85, 1 / 60)
  assert.ok(o.z < -1 && Math.abs(o.x) < 0.1 && squeaks >= 3)
  const clipped = facing(0, 2, Math.PI)
  charge(clipped, Math.PI, 1.85, 1 / 60, 0.3)
  assert.ok(Math.abs(clipped.heading - Math.PI) > 0.2)
}
{
  // Held against a wall it neither shakes nor rattles on.
  const o = facing(-1.2, 0, 0), w = { x: -0.72, z: 0, vx: -1.85, vz: 0, radius: 0.24 }
  for (let i = 0; i < 60; i++) rollChair(o, [w], 1 / 60)
  const from = { ...o }
  let noise = 0
  for (let i = 0; i < 120; i++) {
    noise += rollChair(o, [w], 1 / 60).length
    assert.ok(Math.hypot(o.x - from.x, o.z - from.z) < 0.02 && Math.abs(o.heading - from.heading) < 0.05)
  }
  assert.equal(noise, 0)
}

// --- A round through the back shoves it. Over, under and beside it do not.
{
  const o = facing(0, -3, 0), way: Vec = [0, 0, -1]
  const hit = aimedAtChair(o, [0, 0.8, 0], way)
  assert.ok(hit !== null && Math.abs(hit - 2.78) < 0.01)
  for (const from of [[0, 1.46, 0], [0, 0.2, 0], [0.6, 0.8, 0], [0, 0.8, -6]] as Vec[]) assert.equal(aimedAtChair(o, from, way), null)
  shootChair(o, [0, 0.8, 0], way, hit!)
  assert.ok(Math.abs(o.vz + C.round) < 1e-9 && Math.abs(o.spin) < 1e-9)
  const edge = facing(0, -3, 0)
  shootChair(edge, [0.2, 0.8, 0], way, 2.78)
  assert.ok(edge.spin > 0.5, 'its +X side is driven back')
}

// --- Sounds are finite, level and end without a click.
for (const make of [chairSqueak, chairRattle]) {
  for (let seed = 1; seed < 6; seed++) {
    const d = make(24000, seed), peak = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
    assert.ok(d.every(Number.isFinite) && peak > 0.3 && peak <= 0.81 && Math.abs(d[d.length - 1]) < 1e-3)
  }
}
console.log(`wheelchair: ok, ${triangles} triangles`)
