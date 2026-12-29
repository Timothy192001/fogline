import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { FOLEY } from './foley.ts'
import { Bodies, Landing, Sole, TRACKS, bootfalls, soleShape, waterDepth } from './tracks.ts'

const close = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)

// The hall has puddles and dry tile, on both sides of the middle line.
const pixels = decayNoise(256)
let wet = 0, dry = 0
for (let x = -1.6; x <= 1.6; x += 0.2) {
  for (let z = -7; z <= 4; z += 0.2) {
    const depth = waterDepth(pixels, 256, x, z)
    assert.ok(depth >= 0 && depth <= 1)
    if (depth > 0.9) wet++
    if (depth === 0) dry++
  }
}
assert.ok(wet > 10 && dry > wet, `${wet} wet, ${dry} dry`)
// Flat noise is the same everywhere, including across the texture's seam.
const flat = new Uint8Array(16).fill(255)
assert.equal(waterDepth(flat, 2, -9.13, 40.2), 1)

// A dry shoe leaves nothing. A wet one fades over a handful of steps, and
// shows nothing while it is still standing in the puddle.
const sole = new Sole()
assert.equal(sole.land(0, 0), null)
assert.equal(sole.land(1, 0), null)
let last = 1, prints = 0
for (let print = sole.land(0, 0); print; print = sole.land(0, 0)) {
  assert.ok(print.wet < last && print.blood === 0)
  last = print.wet
  assert.ok(++prints < 30)
}
assert.ok(prints >= 6, `${prints} prints`)
// Blood goes further than water, and a puddle rinses some of it off.
sole.land(0, 1)
const before = sole.land(0, 0)!.blood
sole.land(1, 0)
assert.ok(sole.land(0, 0)!.blood < before * 0.5)
sole.wipe()
assert.equal(sole.land(0, 0), null)

// Each foot is found once per step at any frame rate, for a shamble that
// lifts it 5 cm and a sprint that lifts it 40.
for (const [lift, period] of [[0.05, 1.1], [0.4, 0.6]]) {
  for (const fps of [14, 30, 60, 144]) {
    const landing = new Landing()
    let landed = 0
    for (let i = 0; i < 20 * period * fps; i++) {
      const phase = (i / fps / period) % 1
      const height = 0.09 + lift * Math.max(0, Math.sin(2 * Math.PI * phase))
      if (!landing.step(height, 1 / fps)) continue
      landed++
      assert.ok(height < 0.09 + 0.36 * lift, `${fps} fps, ${height}`)
    }
    assert.ok(landed >= 19 && landed <= 20, `${lift} m at ${fps} fps: ${landed}`)
  }
}
// Standing still, breathing, it never lands.
const still = new Landing()
for (let i = 0; i < 600; i++) assert.equal(still.step(0.09 + 0.01 * Math.sin(i / 20), 1 / 60), false)

// The wearer's boots land in the same places at any frame rate.
function walk(dt: number, speed: number, yaw: number) {
  const dir = { x: -Math.sin(yaw), z: -Math.cos(yaw) }
  const all = []
  for (let from = 0, i = 1; from < 4; i++) {
    const stride = speed * dt * i
    all.push(...bootfalls(from, {
      stride, speed, yaw, position: { x: dir.x * stride, z: dir.z * stride }, velocity: { x: dir.x * speed, z: dir.z * speed },
    }))
    from = stride
  }
  return all.slice(0, 4)
}
for (const speed of [1.85, 3.6]) {
  const smooth = walk(1 / 240, speed, 0)
  for (const dt of [1 / 60, 0.075]) {
    walk(dt, speed, 0).forEach((p, i) => {
      close(p.x, smooth[i].x)
      close(p.z, smooth[i].z)
      assert.equal(p.foot, smooth[i].foot)
    })
  }
  smooth.forEach((p, i) => {
    assert.equal(Math.sign(p.x), p.foot ? 1 : -1) // facing -Z, right is +X
    assert.ok(p.tz < -0.9 && Math.sign(p.tx) === Math.sign(p.x)) // toes out
    if (i) close(p.z - smooth[i - 1].z, -FOLEY.strideLength / 2)
  })
}
assert.deepEqual(bootfalls(0, { stride: 5, speed: 0, yaw: 0, position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 } }), [])

// Bodies bloody a shoe that comes close. The oldest is forgotten, and with
// gore off none count.
const bodies = new Bodies()
bodies.add(0, 0, 0)
assert.equal(bodies.at(0, 0), 0)
bodies.add(0, 0, 1)
assert.equal(bodies.at(0.1, 0.1), 1)
assert.equal(bodies.at(TRACKS.bled, 0), 0)
for (let i = 0; i < TRACKS.bodies; i++) bodies.add(5 + i, 0, 0.5)
assert.equal(bodies.at(0, 0), 0)
assert.equal(bodies.at(5, 0), 0.5)

// A sole has a heel, a clear arch and rounded ends inside its own margins.
for (const kind of [0, 1]) {
  let ink = 0
  for (let v = 0.005; v < 1; v += 0.01) {
    assert.ok(soleShape(0.005, v, kind) < 0.02 && soleShape(0.995, v, kind) < 0.02)
    for (let u = 0.005; u < 1; u += 0.02) {
      const s = soleShape(u, v, kind)
      assert.ok(s >= 0 && s <= 1)
      ink += s
    }
  }
  assert.ok(ink > 1000 && ink < 4000, `${ink}`)
  assert.ok(soleShape(0.5, 0.345, kind) <= 0.16)
}
console.log('tracks ok')
