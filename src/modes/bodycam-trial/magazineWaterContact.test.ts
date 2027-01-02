import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { seeded } from './foley.ts'
import { DROP, fall, reach, release, type Quat, type Spent, type Vec } from './magazineDrop.ts'
import {
  CONTACT, FloorWater, LandingTracker, emptyPose, freeRing, readPose, ringStrength, splash,
  type Ground, type Landing,
} from './magazineWaterContact.ts'
import { PUDDLES, Rings } from './puddles.ts'

const STEP = 1 / 240
const MILLIMETRE = 0.001

/** The same matrix THREE.Matrix4.compose builds for an instance, in float32
 * like an InstancedMesh's buffer. */
function compose(out: Float32Array, slot: number, [px, py, pz]: Vec, [x, y, z, w]: Quat, s = MILLIMETRE) {
  const x2 = x + x, y2 = y + y, z2 = z + z
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2
  const wx = w * x2, wy = w * y2, wz = w * z2
  out.set([
    (1 - (yy + zz)) * s, (xy + wz) * s, (xz - wy) * s, 0,
    (xy - wz) * s, (1 - (xx + zz)) * s, (yz + wx) * s, 0,
    (xz + wy) * s, (yz - wx) * s, (1 - (xx + yy)) * s, 0,
    px, py, pz, 1,
  ], slot * 16)
}
const clear = (out: Float32Array, slot: number) => out.fill(0, slot * 16, slot * 16 + 16)

function rotate([x, y, z, w]: Quat, v: Vec): Vec {
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}
/** All eight corners in the world, by brute force. */
function corners(at: Vec, turn: Quat): Vec[] {
  const out: Vec[] = []
  for (let k = 0; k < 8; k++) {
    const local: Vec = [0, 1, 2].map(i => (k >> i & 1 ? 1 : -1) * DROP.half[i]) as Vec
    const r = rotate(turn, local)
    out.push([at[0] + r[0], at[1] + r[1], at[2] + r[2]])
  }
  return out
}
const lowest = (at: Vec, turn: Quat) => corners(at, turn).reduce((a, b) => (b[1] < a[1] ? b : a))

function randomTurn(random: () => number): Quat {
  const q = [0, 0, 0, 0].map(() => random() * 2 - 1)
  const size = Math.hypot(...q)
  return q.map(v => v / size) as Quat
}

// --- Reading an instance pose -------------------------------------------

{
  const random = seeded(7), m = new Float32Array(16), p = emptyPose()
  for (let n = 0; n < 200; n++) {
    const turn = randomTurn(random), at: Vec = [random() * 3 - 1.5, 0.05 + random(), random() * 6 - 4]
    compose(m, 0, at, turn)
    assert.ok(readPose(m, 0, p))
    // Matches the drop's own idea of how far the lowest corner hangs.
    assert.ok(Math.abs(p.reach - reach(turn)) < 1e-5)
    const corner = lowest(at, turn)
    assert.ok(Math.abs(p.y - p.reach - corner[1]) < 1e-5)
    // A single lowest corner, unless an axis lies within a degree of level.
    // Then it moves towards the middle of the lowest edge or face, no further
    // than that axis is long.
    const off = Math.hypot(p.x + p.dx - corner[0], p.z + p.dz - corner[2])
    const level = [0, 1, 2].filter(i => Math.abs(rotate(turn, [0, 0, 0].map((_, k) => +(k === i)) as Vec)[1]) < 0.02)
    if (!level.length) assert.ok(off < 2e-5, `corner ${n}`)
    else assert.ok(off <= level.reduce((sum, i) => sum + 2 * DROP.half[i], 0) + 1e-5, `corner ${n}`)
  }
  // Lying flat on a broad side: the touch is under the middle.
  const flat: Quat = [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)]
  compose(m, 0, [0.4, DROP.half[0], -1], flat)
  assert.ok(readPose(m, 0, p))
  assert.ok(Math.abs(p.y - p.reach) < 1e-6)
  assert.ok(Math.hypot(p.dx, p.dz) < 1e-6)
  // An empty slot is drawn at no size; it has no pose.
  clear(m, 0)
  assert.equal(readPose(m, 0, p), false)
  m[0] = NaN
  assert.equal(readPose(m, 0, p), false)
  assert.equal(readPose(new Float32Array(8), 0, p), false)
}

// --- Following real drops -----------------------------------------------

const HELD: Vec = [0.1, 1.22, -0.4]
const RAKED: Quat = [Math.sin(-0.1), 0, 0, Math.cos(-0.1)]
const ahead = { x: 0, z: -1 }
const drop = (seed: number, at = HELD, carried = { x: 0, z: 0 }) =>
  release([...at], RAKED, carried, ahead, 0, seeded(seed))

/** Where and when the drop itself first strikes the floor, stepped at its own rate. */
function truth(seed: number) {
  const o = drop(seed)
  let t = 0
  while (o.landed === null) {
    const before = lowest(o.at, o.turn)
    fall(o, STEP)
    t += STEP
    if (o.landed !== null) {
      const after = lowest(o.at, o.turn)
      return { t, x: (before[0] + after[0]) / 2, z: (before[2] + after[2]) / 2 }
    }
  }
  throw new Error('never landed')
}

interface Run { landings: (Landing & { at: number; above: number })[] }

/** Watch one magazine through the drop module's own frames. */
function watch(o: Spent, frames: number[], slot = 0, tracker = new LandingTracker(), pool = new Float32Array(DROP.kept * 16)): Run {
  const run: Run = { landings: [] }
  let time = 0
  compose(pool, slot, o.at, o.turn)
  tracker.observe(pool, DROP.kept, 0, o.floor)
  for (const dt of frames) {
    fall(o, dt)
    time += dt
    compose(pool, slot, o.at, o.turn)
    for (const l of tracker.observe(pool, DROP.kept, dt, o.floor)) {
      run.landings.push({ ...l, at: time - l.age, above: o.at[1] - reach(o.turn) - o.floor })
    }
  }
  return run
}
const frames = (dt: number, seconds = 3) => Array.from({ length: Math.ceil(seconds / dt) }, () => dt)

let spanned = 0, misses = 0
for (let seed = 1; seed <= 60; seed++) {
  const real = truth(seed)
  for (const dt of [1 / 60, 1 / 30, 0.075]) {
    const o = drop(seed)
    const { landings } = watch(o, frames(dt))
    assert.ok(o.resting, 'the drop came to rest')
    // One ring's worth per magazine: later bounces and the slide add nothing.
    assert.equal(landings.length, 1, `seed ${seed} at ${dt}: ${landings.length} landings`)
    const [l] = landings
    assert.equal(l.slot, 0)
    assert.ok(l.age >= 0 && l.age <= dt + 1e-9)
    // When and where, from poses alone, close to the drop's own strike.
    assert.ok(Math.abs(l.at - real.t) < 0.012, `seed ${seed} at ${dt}: ${l.at} against ${real.t}`)
    // A slow frame turns it half a radian, so which corner led is a guess
    // between the poses either side; a ring is wider than the miss.
    const miss = Math.hypot(l.x - real.x, l.z - real.z)
    assert.ok(miss < 0.05, `seed ${seed} at ${dt}: off by ${miss}`)
    misses += miss
    // Dropped from the hip it comes down at 3 to 6 m/s.
    assert.ok(l.speed > 3 && l.speed < 6.5, `${l.speed}`)
    if (l.above > CONTACT.touch) spanned++
  }
}
// The slow frames do hold the whole strike: by the time they are drawn the
// magazine is back off the floor, and the touch is still found.
assert.ok(spanned > 20, `only ${spanned} landings were already back in the air`)
assert.ok(misses / 180 < 0.01, `${misses / 180} m off on average`)

// A slow frame spanning the impact, built by hand. Falling at 3 m/s with the
// lowest corner 12 cm up, then seen 4 cm up and rising: it hit in between.
{
  const tracker = new LandingTracker(), pool = new Float32Array(16)
  const flat: Quat = [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)]
  const half = DROP.half[0]
  compose(pool, 0, [0, 0.17 + half, -1], flat)
  tracker.observe(pool, 1, 0, 0)
  compose(pool, 0, [0, 0.12 + half, -1.1], flat) // 1/60 s later: now measured at about -3 m/s
  assert.deepEqual(tracker.observe(pool, 1, 1 / 60, 0), [])
  compose(pool, 0, [0, 0.04 + half, -1.3], flat)
  const [l, ...more] = tracker.observe(pool, 1, 0.075, 0)
  assert.equal(more.length, 0)
  assert.ok(l, 'a strike inside a slow frame')
  // Corner 12 cm up at about 3.08 m/s plus gravity reaches the tiles near 37 ms in.
  assert.ok(l.age > 0.03 && l.age < 0.045, `${l.age}`)
  assert.ok(l.z < -1.1 && l.z > -1.3)
  assert.ok(l.speed > 3.2 && l.speed < 3.6, `${l.speed}`)
  // It keeps bouncing; none of that counts.
  for (const y of [0.02, half + 1e-4, 0.05, half]) {
    compose(pool, 0, [0, y, -1.35], flat)
    assert.deepEqual(tracker.observe(pool, 1, 1 / 60, 0), [])
  }
}

// --- Slots: empty, reused, already down ----------------------------------

{
  const tracker = new LandingTracker(), pool = new Float32Array(DROP.kept * 16)
  // Nothing drawn yet: every slot is empty.
  for (let i = 0; i < 30; i++) assert.deepEqual(tracker.observe(pool, DROP.kept, 1 / 60, 0), [])

  // Already on the floor when first seen: it landed before anyone watched.
  const lying = drop(3)
  fall(lying, 4)
  assert.ok(lying.resting)
  compose(pool, 2, lying.at, lying.turn)
  assert.deepEqual(tracker.observe(pool, DROP.kept, 1 / 60, 0), [])
  assert.deepEqual(tracker.observe(pool, DROP.kept, 1 / 60, 0), [])

  // Two drops in two slots at once, each found once and told apart.
  const a = drop(11), b = drop(12, [-0.3, 1.1, 1.5])
  const counts = [0, 0, 0]
  compose(pool, 0, a.at, a.turn)
  compose(pool, 1, b.at, b.turn)
  for (let t = 0; t < 3; t += 1 / 50) {
    fall(a, 1 / 50)
    fall(b, 1 / 50)
    compose(pool, 0, a.at, a.turn)
    compose(pool, 1, b.at, b.turn)
    for (const l of tracker.observe(pool, DROP.kept, 1 / 50, 0)) counts[l.slot]++
  }
  assert.deepEqual(counts, [1, 1, 0])

  // The pool wraps round and slot 0 is handed the next magazine, from the
  // hand, while the old one lay on the tiles: that one lands too.
  const next = drop(13, [0.2, 1.25, -0.2])
  compose(pool, 0, next.at, next.turn)
  let again = 0
  for (let t = 0; t < 3; t += 1 / 50) {
    fall(next, 1 / 50)
    compose(pool, 0, next.at, next.turn)
    again += tracker.observe(pool, DROP.kept, 1 / 50, 0).length
  }
  assert.equal(again, 1)

  // A slot emptied and filled again, even right where the last one lay.
  clear(pool, 1)
  assert.deepEqual(tracker.observe(pool, DROP.kept, 1 / 60, 0), [])
  const refill = drop(14)
  assert.equal(watch(refill, frames(1 / 60), 1, tracker, pool).landings.length, 1)

  // Pool shrinks: the slots past it are forgotten, not landed.
  assert.deepEqual(tracker.observe(pool, 1, 1 / 60, 0), [])
  // A frame of no time changes nothing.
  assert.deepEqual(tracker.observe(pool, DROP.kept, 0, 0), [])
}

// A player standing on something higher: the floor is the one it was let go over.
{
  const o = release([0, 2.4, 0], RAKED, { x: 0, z: 0 }, ahead, 1.2, seeded(5))
  const { landings } = watch(o, frames(1 / 60))
  assert.equal(landings.length, 1)
}

// --- The water under it --------------------------------------------------

const water = new FloorWater()
assert.ok(Number.isNaN(water.at(0, 0)), 'nothing is wet until the map is built')
// A few rows a frame, as the module builds it.
let frameCount = 0
while (!water.build(64)) frameCount++
assert.ok(frameCount > 10 && frameCount < 60, `${frameCount} frames`)
assert.ok(water.ready)

// Exactly the texture the floor shader samples.
{
  const side = 256, noise = decayNoise(side)
  for (let i = 0; i < side * side; i++) {
    const x = i % side, y = Math.floor(i / side)
    if (water.texel(1, x, y) !== noise[i * 4 + 1] || water.texel(2, x, y) !== noise[i * 4 + 2]) {
      throw new Error(`texel ${x}, ${y} differs from decayNoise`)
    }
  }
  // Read at a texel's own centre, a filtered sample is that texel; and it repeats.
  for (const [x, y] of [[0, 0], [17, 200], [255, 255]]) {
    const u = (x + 0.5) / side, v = (y + 0.5) / side
    assert.ok(Math.abs(water.sample(2, u, v) - noise[(y * side + x) * 4 + 2] / 255) < 1e-9)
    assert.ok(Math.abs(water.sample(2, u + 3, v - 2) - water.sample(2, u, v)) < 1e-9)
  }
}

// Puddles, not a flood: most of the hall is dry, some of it standing water.
let wet: [number, number] | undefined, dry: [number, number] | undefined
{
  let count = 0, total = 0
  for (let x = -2.2; x <= 2.2; x += 0.05) {
    for (let z = -8; z <= 5; z += 0.05) {
      const w = water.at(x, z)
      assert.ok(w >= 0 && w <= 1)
      total++
      if (w >= CONTACT.wet) count++
      // Inside where the player can stand and drop things.
      if (Math.abs(x) < 1.5 && z < 3 && z > -6) {
        if (w > 0.95 && !wet) wet = [x, z]
        if (w === 0 && !dry) dry = [x, z]
      }
    }
  }
  assert.ok(count / total > 0.03 && count / total < 0.6, `${count / total} of the floor is wet`)
  assert.ok(wet && dry, 'the hall has both wet and dry floor in reach')
}

// --- The ring ------------------------------------------------------------

const landing = (x: number, z: number, speed = 4.5, age = 0.02): Landing => ({ slot: 0, x, z, speed, age })
const wetGround = (x: number, z: number): Ground => ({ reflecting: true, tile: true, wetness: water.at(x, z) })

// Softer than any bootstep, at any speed; nothing at all when merely set down.
{
  const bootstep = 0.16, zombie = 0.28
  for (let speed = 0; speed < 20; speed += 0.25) {
    const s = ringStrength(speed)
    assert.ok(s >= 0 && s < bootstep && s < zombie)
    if (speed < CONTACT.gentle) assert.equal(s, 0)
  }
  assert.ok(ringStrength(4.5) > 0.05, 'still a visible ring from a real drop')
  assert.equal(ringStrength(NaN), 0)
}

// Wet tile: one idle ring is taken, the footfalls still spreading are left alone.
{
  const rings = new Rings()
  for (let i = 0; i < 4; i++) rings.add(i * 0.3, -1 - i * 0.2, 0.2 + 0.01 * i)
  rings.advance(0.3)
  const before = Array.from(rings.data)
  const [x, z] = wet!
  const used = splash(landing(x, z), wetGround(x, z), rings.data)
  assert.equal(used, 4, 'the first idle ring')
  for (let i = 0; i < 16; i++) assert.equal(rings.data[i], before[i], 'footfalls untouched')
  assert.deepEqual(Array.from(rings.data.subarray(16, 20)), [Math.fround(x), Math.fround(z), Math.fround(0.02), Math.fround(ringStrength(4.5))])
  assert.equal(Array.from(rings.data.subarray(20)).every(v => v === 0), true)

  // It settles within the ring's own life, and the slot is free again.
  let t = 0
  while (rings.data[19] > 0) {
    rings.advance(1 / 60)
    t += 1 / 60
  }
  assert.ok(t <= PUDDLES.life - 0.02 + 1 / 60 && t > PUDDLES.life - 0.1, `${t}`)
  // The older footfalls ran out first; now the whole buffer is idle again.
  assert.equal(freeRing(rings.data), 0)
  assert.ok(Array.from({ length: PUDDLES.rings }, (_, i) => rings.data[i * 4 + 3]).every(w => w === 0))
}

// A gap in the middle is used before the end; the puddle's own next footfall
// still lands where it would have.
{
  const rings = new Rings()
  for (let i = 0; i < PUDDLES.rings; i++) rings.add(i, 0, 0.2)
  rings.data[2 * 4 + 3] = 0 // that footfall has run its course
  const [x, z] = wet!
  assert.equal(splash(landing(x, z), wetGround(x, z), rings.data), 2)
}

// Full buffer: every ring is a footfall still spreading. No ring, nothing overwritten.
{
  const rings = new Rings()
  for (let i = 0; i < PUDDLES.rings; i++) rings.add(i * 0.1, i * -0.1, 0.18)
  const before = Array.from(rings.data)
  assert.equal(freeRing(rings.data), -1)
  const [x, z] = wet!
  assert.equal(splash(landing(x, z), wetGround(x, z), rings.data), -1)
  assert.deepEqual(Array.from(rings.data), before)
}

// Dry boards and everything else that must leave the water still.
{
  const [wx, wz] = wet!, [dx, dz] = dry!
  const cases: [string, Landing, Ground][] = [
    ['dry tile', landing(dx, dz), wetGround(dx, dz)],
    ['boards or paper over the water', landing(wx, wz), { ...wetGround(wx, wz), tile: false }],
    ['no reflection drawn', landing(wx, wz), { ...wetGround(wx, wz), reflecting: false }],
    ['map not built yet', landing(wx, wz), { ...wetGround(wx, wz), wetness: NaN }],
    ['set down, not dropped', landing(wx, wz, 0.3), wetGround(wx, wz)],
    ['struck before the ring could have lived', landing(wx, wz, 4.5, PUDDLES.life), wetGround(wx, wz)],
    ['nowhere', landing(NaN, wz), wetGround(wx, wz)],
  ]
  for (const [name, l, ground] of cases) {
    const rings = new Rings()
    assert.equal(splash(l, ground, rings.data), -1, name)
    assert.ok(rings.data.every(v => v === 0), name)
  }
  // A buffer that isn't the floor's shape is somebody else's.
  assert.equal(splash(landing(wx, wz), wetGround(wx, wz), new Float32Array(PUDDLES.rings * 4 + 4)), -1)
}

// End to end: a real drop over the wettest spot in reach, through slow frames,
// into a buffer the player is already stepping in.
{
  const [x, z] = wet!
  const tracker = new LandingTracker(), pool = new Float32Array(DROP.kept * 16), rings = new Rings()
  rings.add(x + 0.4, z + 0.5, 0.21)
  rings.add(x - 0.3, z + 1.2, 0.23)
  // Let go just above and behind, so it comes down over the water.
  const o = drop(21, [x, 1.2, z + 0.5])
  compose(pool, 3, o.at, o.turn)
  tracker.observe(pool, DROP.kept, 0, 0)
  const made: { ring: number; wetness: number; after: number[] }[] = []
  for (const dt of frames(0.075, 2.5)) {
    rings.advance(dt)
    fall(o, dt)
    compose(pool, 3, o.at, o.turn)
    for (const l of tracker.observe(pool, DROP.kept, dt, 0)) {
      const ring = splash(l, wetGround(l.x, l.z), rings.data)
      made.push({ ring, wetness: water.at(l.x, l.z), after: Array.from(rings.data) })
    }
  }
  assert.equal(made.length, 1)
  const [{ ring, wetness, after }] = made
  assert.ok(wetness >= CONTACT.wet, `came down in the water (${wetness})`)
  assert.equal(ring, 2, 'took the first idle ring')
  assert.ok(after[ring * 4 + 3] > 0.05 && after[ring * 4 + 3] < 0.21)
  assert.ok(after[ring * 4 + 2] >= 0 && after[ring * 4 + 2] < 0.075)
  assert.ok(after[3] > 0 && after[7] > 0, 'the footfalls still spread')
  assert.deepEqual([after[0], after[4]], [Math.fround(x + 0.4), Math.fround(x - 0.3)])
  // And everything has settled by the end.
  assert.ok(Array.from({ length: PUDDLES.rings }, (_, i) => rings.data[i * 4 + 3]).every(w => w === 0))
}
