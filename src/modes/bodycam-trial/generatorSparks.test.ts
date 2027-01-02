import assert from 'node:assert/strict'
import {
  SPARKS, SparkField, boundsOf, fallTime, findGenerator, followGenerator, glow, reachPerSpeed, seeded, ventFromBounds,
  type Bounds, type Vec3, type Vent,
} from './generatorSparks.ts'
import { buildWardGenerator } from './wardGenerator.ts'

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps

// --- Vent from synthetic bounds -------------------------------------------
{
  // Long along Z, beside the left wall, in front of the hall origin.
  const box: Bounds = { min: [-2.2, 0, -1.8], max: [-1.7, 0.6, -1.0] }
  const v = ventFromBounds(box)!
  assert.deepEqual(v.normal, [0, 0, 1], 'end guard facing the origin')
  assert.deepEqual(v.side, [1, 0, 0], 'leaning toward the aisle')
  assert.ok(near(v.origin[0], -1.95))
  assert.ok(near(v.origin[1], SPARKS.vent.height * 0.6))
  assert.ok(near(v.origin[2], -1.0 - SPARKS.vent.inset * 0.8))
  assert.ok(near(v.halfWidth, SPARKS.vent.width * 0.5 / 2))
  assert.ok(near(v.halfHeight, SPARKS.vent.tall * 0.6 / 2))
  assert.equal(v.floor, 0)
  // The lower vent: the whole exit sits below the casing's mid-height.
  assert.ok(v.origin[1] + v.halfHeight < 0.3)

  // Approached from the far end instead.
  const far = ventFromBounds(box, [0, 0, -6])!
  assert.deepEqual(far.normal, [0, 0, -1])
  assert.ok(near(far.origin[2], -1.8 + SPARKS.vent.inset * 0.8))

  // Long along X on the right of the hall, raised on a step: the floor follows the feet.
  const right = ventFromBounds({ min: [1.0, 0.15, 3.0], max: [1.9, 0.7, 3.4] })!
  assert.deepEqual(right.normal, [-1, 0, 0])
  assert.deepEqual(right.side, [0, 0, -1])
  assert.ok(near(right.origin[0], 1.0 + SPARKS.vent.inset * 0.9))
  assert.ok(near(right.origin[2], 3.2))
  assert.ok(near(right.floor, 0.15))
  assert.ok(near(right.origin[1], 0.15 + SPARKS.vent.height * 0.55))

  // Degenerate and broken bounds give no vent rather than NaN sparks.
  assert.equal(ventFromBounds({ min: [0, 0, 0], max: [1, 0, 1] }), undefined)
  assert.equal(ventFromBounds({ min: [0, 0, 0], max: [1, NaN, 1] }), undefined)
  assert.equal(boundsOf([]), undefined)
  assert.equal(boundsOf([0, 1, NaN]), undefined)
  assert.deepEqual(boundsOf([1, 2, 3, -1, 5, 0]), { min: [-1, 2, 0], max: [1, 5, 3] })
}

// --- Vent on the real baked casing ----------------------------------------
// The slatted starter guard on the aisle-facing end: slats 147-325 mm up,
// ±123 mm across, on the plane x_shop=-322.5 mm, baked to z=-1.41+0.3225.
{
  const { body } = buildWardGenerator()
  const v = ventFromBounds(boundsOf(body.position)!)!
  assert.deepEqual(v.normal, [0, 0, 1])
  assert.deepEqual(v.side, [1, 0, 0])
  assert.ok(Math.abs(v.origin[0] + 1.94) < 0.01, 'centred on the guard')
  assert.ok(Math.abs(v.origin[2] - (-1.41 + 0.3225)) < 0.012, 'on the face of the slats')
  assert.ok(v.origin[1] - v.halfHeight > 0.147 && v.origin[1] + v.halfHeight < 0.26, 'the lower slats')
  assert.ok(v.halfWidth < 0.123, 'inside the guard')
  assert.equal(v.floor, 0)
}

// --- Flight, floor skip and reach -----------------------------------------
const vent: Vent = ventFromBounds({ min: [-2.2, 0, -1.8], max: [-1.7, 0.55, -1.05] })!
const plane = (p: Vec3) => (p[0] - vent.origin[0]) * vent.normal[0] + (p[2] - vent.origin[2]) * vent.normal[2]

{
  // Analytic helpers agree with simple kinematics.
  assert.ok(near(fallTime(4.905, 0, 9.81), 1, 1e-9))
  assert.ok(near(fallTime(0, 2, 10), 0.4, 1e-12))
  assert.ok(reachPerSpeed(0.2, 0.5, 0.3) > fallTime(0.2, 0.5))
}

interface Track { start: Vec3; landing?: Vec3; maxOut: number; maxRun: number; contacts: number; emitted: number; darkAt: number; minY: number; behind: number }
function fly(seed: number, steps: number[], bursts = 40) {
  const field = new SparkField(vent, { seed })
  const tracks = new Map<number, Track>()
  let t = 0
  for (let b = 0; b < bursts; b++) {
    const at = t
    field.burst()
    for (const dt of steps) {
      field.update(dt)
      t += dt
      for (const s of field.sparks) {
        if (s.age < 0) continue
        let k = tracks.get(s.serial)
        if (!k) {
          if (!s.alive) continue
          k = { start: s.start, maxOut: 0, maxRun: 0, contacts: 0, emitted: at, darkAt: Infinity, minY: Infinity, behind: Infinity }
          tracks.set(s.serial, k)
        }
        k.maxOut = Math.max(k.maxOut, plane(s.position))
        k.behind = Math.min(k.behind, plane(s.position))
        k.maxRun = Math.max(k.maxRun, Math.hypot(s.position[0] - s.start[0], s.position[2] - s.start[2]))
        k.minY = Math.min(k.minY, s.position[1])
        k.contacts = Math.max(k.contacts, s.contacts)
        if (s.landing) k.landing = s.landing
        if (glow(s) <= 0 && k.darkAt === Infinity) k.darkAt = t - at
      }
    }
    t = field.time
  }
  return tracks
}

for (const steps of [Array(40).fill(1 / 60), Array(6).fill(0.1), [0.003, 0.2, 0.017, 0.33, 0.05]]) {
  const tracks = fly(7, steps)
  assert.ok(tracks.size >= 40 * SPARKS.burst.min)
  let skipped = 0
  for (const k of tracks.values()) {
    assert.ok(k.minY >= vent.floor - 1e-9, 'never through the boards')
    assert.ok(k.behind >= 0, 'never back into the casing')
    assert.ok(k.contacts <= 2, 'one skip, then a skid')
    assert.ok(k.maxRun <= SPARKS.reach + 1e-6, 'stays on the first stretch of floor')
    assert.ok(k.maxOut <= 0.5, 'within half a metre of the casing')
    if (k.landing) {
      skipped++
      assert.ok(near(k.landing[1], vent.floor))
      const out = plane(k.landing)
      assert.ok(out > 0.02 && out < 0.5, `first touch ${out.toFixed(3)} m out`)
    }
  }
  // Nearly all live long enough to reach the floor and skip.
  assert.ok(skipped >= tracks.size * 0.85, `${skipped}/${tracks.size} skipped`)
}

{
  // Exact segments: one long step lands in the same place as many short ones.
  const a = new SparkField(vent, { seed: 3 }), b = new SparkField(vent, { seed: 3 })
  a.burst(6)
  b.burst(6)
  a.sparks.forEach(s => { s.age = Math.max(s.age, 0) })
  b.sparks.forEach(s => { s.age = Math.max(s.age, 0) })
  for (let i = 0; i < 100; i++) a.update(0.002)
  b.update(0.2)
  for (let i = 0; i < a.sparks.length; i++) {
    if (!a.sparks[i].alive) continue
    for (let k = 0; k < 3; k++) assert.ok(near(a.sparks[i].position[k], b.sparks[i].position[k], 1e-6))
  }
}

// --- Fade and the dark between bursts --------------------------------------
{
  const field = new SparkField(vent, { seed: 11 })
  assert.equal(field.lit, false)
  field.burst(6)
  field.update(1 / 120)
  assert.ok(field.lit)
  const first = Math.max(...field.sparks.map(s => glow(s)))
  assert.ok(first > 0.7, 'white hot as it leaves')
  for (let t = 1 / 120; t < SPARKS.fade; t += 1 / 120) field.update(1 / 120)
  assert.equal(field.live, 0, 'dark within half a second')
  assert.ok(field.sparks.every(s => glow(s) === 0))
  assert.ok(SPARKS.stagger + SPARKS.life.max < SPARKS.fade)
}

// --- Seeded clock and schedule --------------------------------------------
function schedule(seed: number, reducedMotion = false, seconds = 120) {
  const field = new SparkField(vent, { seed, reducedMotion })
  const times: number[] = [], sizes: number[] = []
  let seen = 0
  for (let i = 0; i < seconds * 60; i++) {
    field.update(1 / 60)
    if (field.bursts > seen) {
      times.push(field.time)
      sizes.push(field.sparks.filter(s => s.alive && s.age > -SPARKS.stagger - 1 / 60 && s.age < 1 / 60 + 1e-9).length)
      seen = field.bursts
    }
    assert.ok(field.live <= SPARKS.cap)
  }
  return { times, sizes, field }
}
{
  const a = schedule(42), b = schedule(42), c = schedule(43)
  assert.deepEqual(a.times, b.times, 'the same seed replays the same machine')
  assert.ok(a.times.join() !== c.times.join(), "another seed, another rhythm")
  assert.ok(a.times[0] >= SPARKS.first.min && a.times[0] <= SPARKS.first.max + 1 / 60)
  for (let i = 1; i < a.times.length; i++) {
    const gap = a.times[i] - a.times[i - 1]
    assert.ok(gap >= SPARKS.interval.min - 1 / 60 && gap <= SPARKS.interval.max + 1 / 60, 'occasional, not constant')
  }
  assert.ok(a.times.length >= 120 / SPARKS.interval.max - 1 && a.times.length <= 120 / SPARKS.interval.min + 1)
  for (const n of a.sizes) assert.ok(n >= SPARKS.burst.min && n <= SPARKS.burst.max, `burst of ${n}`)
  // Every size from three to six turns up.
  assert.deepEqual(new Set(a.sizes), new Set([3, 4, 5, 6]))

  // A hitch can't stack a backlog of bursts.
  const field = new SparkField(vent, { seed: 5 })
  field.update(1000)
  assert.ok(field.bursts <= 1)
  for (const dt of [NaN, -1, 0, Infinity]) field.update(dt)
  assert.ok(field.sparks.every(s => s.position.every(Number.isFinite)))

  // Reduced motion: no bursts, scheduled or forced.
  const still = schedule(42, true)
  assert.equal(still.times.length, 0)
  assert.equal(still.field.burst(6), 0)
  assert.equal(still.field.live, 0)
}

// --- Particle cap ----------------------------------------------------------
{
  const field = new SparkField(vent, { seed: 9 })
  assert.equal(field.sparks.length, SPARKS.cap)
  for (let i = 0; i < 20; i++) {
    field.burst(6)
    assert.ok(field.live <= SPARKS.cap)
    field.update(0.01)
  }
  assert.equal(field.live, SPARKS.cap)
  // The newest sparks replaced the oldest ones.
  const serials = field.sparks.map(s => s.serial).sort((x, y) => x - y)
  assert.equal(serials[0], 20 * 6 - SPARKS.cap + 1)
  // Counts are clamped to three to six.
  const fresh = new SparkField(vent, { seed: 1 })
  assert.equal(fresh.burst(1), 3)
  assert.equal(fresh.burst(99), 6)
  field.clear()
  assert.equal(field.live, 0)
  assert.equal(field.lit, false)
}

// --- Seeded generator ------------------------------------------------------
{
  const r = seeded(123), s = seeded(123)
  for (let i = 0; i < 1000; i++) {
    const x = r()
    assert.equal(x, s())
    assert.ok(x >= 0 && x < 1)
  }
}

// --- Late attachment, removal and replacement --------------------------------
{
  type N = { name: string; children: N[] }
  const node = (name: string, children: N[] = []): N => ({ name, children })
  const fallback = node('Trial corridor')
  const hall = node('Asylum corridor', [node('Asylum iron')])
  const pools = new Map<N, number>()
  let mounts = 0, releases = 0
  const follow = followGenerator<N>(g => {
    mounts++
    pools.set(g, (pools.get(g) ?? 0) + 1)
    return () => { releases++; pools.set(g, pools.get(g)! - 1) }
  })
  const live = () => [...pools.values()].reduce((a, b) => a + b, 0)

  follow([fallback])
  follow([fallback, hall])
  assert.equal(mounts, 0, 'a hall without a generator yet')
  const a = node('Ward generator')
  hall.children.push(a)
  follow([hall])
  follow([hall])
  assert.deepEqual([mounts, live()], [1, 1], 'late arrival mounts once')
  assert.equal(findGenerator([fallback, hall]), a)

  hall.children.splice(hall.children.indexOf(a), 1)
  follow([hall])
  assert.deepEqual([releases, live()], [1, 0], 'the pool goes with the generator')

  // A same-named replacement, then a new hall with its own generator.
  const b = node('Ward generator')
  hall.children.push(b)
  follow([hall])
  const c = node('Ward generator')
  const next = node('Asylum corridor', [c])
  follow([next])
  assert.deepEqual([mounts, releases, live(), pools.get(b), pools.get(c)], [3, 2, 1, 0, 1])
  // A failed mount leaves nothing to release, and retries on the next identity.
  const none = followGenerator<N>(() => undefined)
  none([next])
  none([])
  follow([])
  follow([])
  assert.deepEqual([mounts, releases, live()], [3, 3, 0])
  // A generator directly in the scene, not the hall, is someone else's.
  follow([node('Ward generator')])
  assert.equal(mounts, 3)
}

console.log('generator sparks: ok')
