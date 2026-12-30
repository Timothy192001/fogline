import assert from 'node:assert/strict'
import { FOOTPRINT, HALL, RIBS, type Vec } from './asylum.ts'
import { BOX, STRANDS, Sleeve, Strand, WIRING, boxSheet, girth, type Walker } from './ceilingWiring.ts'

const run = (s: Strand, seconds: number, walkers: Walker[] = [], draught = 0, fps = 60) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) s.advance(1 / fps, walkers, draught)
}
const point = (s: Strand, i: number) => [...s.now.slice(3 * i, 3 * i + 3)]
const tip = (s: Strand) => point(s, s.points - 1)
const gap = (a: number[], b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** Longest any one link has been pulled, as a multiple of its proper length. */
function stretch(s: Strand) {
  let most = 0
  for (let i = 1; i < s.points; i++) most = Math.max(most, gap(point(s, i), point(s, i - 1)) / s.gap)
  return most
}
const hang = () => STRANDS.map((layout, i) => new Strand(layout, i))

// The box is up between two beams, over the walkable part of the hall.
assert.ok(RIBS.every(z => Math.abs(z - BOX.z) > 0.1 + BOX.size / 2))
assert.ok(BOX.z < FOOTPRINT.near && BOX.z > FOOTPRINT.far)
{
  const { position, index } = boxSheet()
  assert.ok(position.every(Number.isFinite) && index.length > 0)
  for (let i = 0; i < position.length; i += 3) assert.ok(position[i + 1] > 2.9 && position[i + 1] <= HALL.height + 1e-6)
}

// Each hangs from its fittings and is still when nothing moves the air. Loose
// ends come down to the chest light, but not to the hips. Loops clear every head.
for (const [i, s] of hang().entries()) {
  const { from, to, length } = STRANDS[i], before = s.now.slice()
  run(s, 2)
  for (let k = 0; k < before.length; k++) assert.ok(Math.abs(before[k] - s.now[k]) < 0.01, `strand ${i} was still falling`)
  assert.ok(gap(point(s, 0), from) < 1e-9)
  assert.ok(stretch(s) < 1.02, `strand ${i} stretches ${stretch(s)}`)
  let low = Infinity
  for (let k = 0; k < s.points; k++) {
    low = Math.min(low, point(s, k)[1])
    assert.ok(Math.abs(point(s, k)[0]) < HALL.wall)
  }
  if (to) {
    assert.ok(gap(tip(s), to) < 1e-9)
    assert.ok(low > 2.1 && low < Math.min(from[1], to[1]) - 0.15, `loop ${i} hangs to ${low}`)
  } else assert.ok(Math.abs(low - (from[1] - length)) < 0.03 && low > 1.35)
}

// A draught keeps the loose ends moving, but only just.
{
  const [s] = hang()
  run(s, 20, [], WIRING.draught)
  let most = 0
  for (let i = 0; i < 600; i++) {
    run(s, 1 / 60, [], WIRING.draught)
    most = Math.max(most, Math.hypot(tip(s)[0] - STRANDS[0].from[0], tip(s)[2] - STRANDS[0].from[2]))
  }
  assert.ok(most > 0.008 && most < 0.12, `draught moves it ${most}`)
}

// A shot down the hall rocks them away from the gun. A round that clips one
// snatches it further, and they all settle again.
const eye: Vec = [0, 1.46, 0]
function fire(way: Vec) {
  const s = hang()[0], rest = tip(s)
  s.shot(eye, way)
  let most = 0, away = 0
  for (let i = 0; i < 90; i++) {
    run(s, 1 / 60)
    most = Math.max(most, gap(tip(s), rest))
    if (i === 8) away = rest[2] - tip(s)[2]
    assert.ok(stretch(s) < 1.06)
  }
  run(s, 14)
  assert.ok(gap(tip(s), rest) < 0.04, 'still swinging')
  return { most, away }
}
{
  const target = [0.67, 1.7, -2.92], d = target.map((v, i) => v - eye[i]), l = Math.hypot(...d)
  const wide = fire([0, 0, -1]), clipped = fire(d.map(v => v / l) as unknown as Vec)
  assert.ok(wide.away > 0.02 && wide.most > 0.08 && wide.most < 0.6, `a shot moves it ${wide.most}`)
  assert.ok(clipped.most > wide.most * 1.05, `${clipped.most} against ${wide.most}`)
}
// A magazine at point blank cannot pull one apart or through the ceiling.
{
  const s = hang()[0]
  for (let i = 0; i < 24; i++) {
    s.shot([0.67, 1.5, -2.6], [0, 0, -1])
    run(s, 0.15)
    assert.ok(stretch(s) < 1.1, `stretched ${stretch(s)}`)
    for (let k = 0; k < s.points; k++) assert.ok(point(s, k)[1] < HALL.height + 0.02)
  }
}

// Walking through parts them. None is left inside the body, and they fall back.
for (const x of [0.45, 0.67, 0.9]) {
  const strands = hang(), rest = strands.map(tip)
  let parted = 0
  for (let i = 0; i <= 180; i++) {
    const me = { x, z: -1 - 4 * i / 180, radius: 0.36, tall: 1.9 }
    strands.forEach((s, n) => {
      run(s, 1 / 60, [me])
      parted = Math.max(parted, gap(tip(s), rest[n]))
      assert.ok(stretch(s) < 1.12, `stretched ${stretch(s)}`)
      for (let k = 1; k < s.points; k++) {
        const [px, py, pz] = point(s, k)
        assert.ok(Math.hypot(px - me.x, pz - me.z) > girth(me, py) - 0.03)
      }
    })
  }
  assert.ok(parted > 0.15, `walking past moved them ${parted}`)
  strands.forEach((s, n) => {
    run(s, 16)
    assert.ok(gap(tip(s), rest[n]) < 0.05)
  })
}

// Someone who turns up underneath does not wear them on their head.
{
  const s = hang()[0], [x, , z] = STRANDS[0].from
  run(s, 3, [{ x: x - 0.03, z, radius: 0.36, tall: 1.9 }])
  assert.ok(tip(s)[1] < 1.75, `caught at ${tip(s)[1]}`)
}

// Frame rate makes no odds.
{
  const ends = [20, 60, 144].map(fps => {
    const s = hang()[0]
    s.shot(eye, [0, 0, -1])
    run(s, 2, [], WIRING.draught, fps)
    return tip(s)
  })
  for (const end of ends) assert.ok(gap(end, ends[0]) < 0.02)
}

// The tubes are closed off, sound, face outwards and stay on their strand.
for (const [n, s] of hang().entries()) {
  const sleeve = new Sleeve(s, 71 + 13 * n), first = 5
  const position = new Float32Array(3 * (sleeve.vertices + first)), normal = position.slice()
  sleeve.write(position, normal, first)
  assert.equal(sleeve.colors.length, 3 * sleeve.vertices)
  assert.ok(sleeve.colors.every(c => c > 0 && c < 1))
  assert.ok(position.slice(0, 15).every(v => v === 0)) // the strand before is left alone
  for (let i = first; i < first + sleeve.vertices; i++) {
    const p = position.slice(3 * i, 3 * i + 3), m = normal.slice(3 * i, 3 * i + 3)
    assert.ok(Math.abs(Math.hypot(...m) - 1) < 1e-4)
    let nearest = Infinity
    for (let k = 0; k < s.points; k++) nearest = Math.min(nearest, gap(point(s, k), p))
    assert.ok(nearest < 0.24, `strand ${n} is drawn ${nearest} away`)
  }
  let out = 0, faces = 0
  const index = sleeve.index(first)
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.slice(i, i + 3).map(k => [...position.slice(3 * k, 3 * k + 3)])
    const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k])
    const face = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    if (Math.hypot(...face) < 1e-9) continue
    faces++
    if (face.reduce((sum, v, k) => sum + v * normal[3 * index[i] + k], 0) > 0) out++
  }
  assert.ok(faces > 100 && out > 0.93 * faces, `strand ${n} faces outwards on ${out} of ${faces}`)
}

{
  const strands = hang(), started = performance.now()
  for (const s of strands) run(s, 5, [{ x: 0.7, z: -3, radius: 0.36, tall: 1.9 }])
  console.log(`ceiling wiring: ok, ${((performance.now() - started) / 300).toFixed(3)} ms a 60 Hz frame`)
}
