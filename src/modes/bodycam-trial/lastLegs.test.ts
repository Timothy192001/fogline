import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LAST_LEGS, POINT, failLegs, lastLegs, strength } from './lastLegs.ts'

// The engine's list of points is private, and this file indexes into it.
const engine = readFileSync('src/engine/ragdoll.ts', 'utf8')
const list = [...engine.split('const PTS')[1].split('\n]')[0].matchAll(/\['([#\w]+)', ([\d.]+)\]/g)]
const names = list.map(m => m[1]), radius = list.map(m => Number(m[2]))
const bones = { shoulder: 'upperarm', elbow: 'lowerarm', hand: 'hand', hip: 'thigh', knee: 'calf', ankle: 'foot', toe: 'ball' }
assert.deepEqual([POINT.pelvis, POINT.chest, POINT.neck, POINT.head].map(i => names[i]), ['pelvis', 'spine_03', 'neck_01', '#headTop'])
for (const [side, s] of [['left', 'l'], ['right', 'r']] as const) {
  for (const [part, bone] of Object.entries(bones)) assert.equal(names[POINT[side][part as keyof typeof bones]], `${bone}_${s}`)
}

function random(seed: number) {
  let a = seed * 48271 * 997 % 2147483647 // small seeds alone start almost alike
  return () => (a = (a * 16807) % 2147483647) / 2147483647
}

/** Standing, facing +Z, knees and back a little bent. Left is +X. */
function standing() {
  const p = new Float32Array(names.length * 3)
  const put = (i: number, x: number, y: number, z: number) => p.set([x, y, z], i * 3)
  put(POINT.pelvis, 0, 0.9, 0); put(POINT.chest, 0, 1.25, 0.05); put(POINT.neck, 0, 1.4, 0.1); put(POINT.head, 0, 1.65, 0.18)
  for (const [side, x] of [['left', 1], ['right', -1]] as const) {
    const q = POINT[side]
    put(q.shoulder, 0.18 * x, 1.36, 0.06); put(q.elbow, 0.24 * x, 1.1, 0.06); put(q.hand, 0.24 * x, 0.88, 0.16)
    put(q.hip, 0.1 * x, 0.86, 0); put(q.knee, 0.11 * x, 0.48, 0.07); put(q.ankle, 0.11 * x, 0.09, 0); put(q.toe, 0.11 * x, 0.03, 0.13)
  }
  return p
}

// Enough of the engine's solver to fall over: gravity, drag, bones, floor.
const L = POINT.left, R = POINT.right
const STICKS = [
  [0, 1], [1, 2], [2, 3], [1, L.shoulder], [1, R.shoulder], [L.shoulder, R.shoulder], [2, L.shoulder], [2, R.shoulder],
  [0, L.hip], [0, R.hip], [L.hip, R.hip],
  ...[L, R].flatMap(s => [[s.shoulder, s.elbow], [s.elbow, s.hand], [s.hip, s.knee], [s.knee, s.ankle], [s.ankle, s.toe], [s.knee, s.toe]]),
]
const apart = (p: Float32Array, a: number, b: number) =>
  Math.hypot(...[0, 1, 2].map(k => p[b * 3 + k] - p[a * 3 + k]))
function engineStep(p: Float32Array, o: Float32Array, bone: number[], floor: number) {
  for (let j = 0; j < p.length; j++) {
    const speed = (p[j] - o[j]) * 0.985
    o[j] = p[j]
    p[j] += speed - (j % 3 === 1 ? 9.8 / 3600 : 0)
  }
  for (let n = 0; n < 6; n++) {
    STICKS.forEach(([a, b], i) => {
      const f = (1 - bone[i] / apart(p, a, b)) / 2
      for (let k = 0; k < 3; k++) {
        const d = (p[b * 3 + k] - p[a * 3 + k]) * f
        p[a * 3 + k] += d
        p[b * 3 + k] -= d
      }
    })
    radius.forEach((r, i) => {
      const j = i * 3
      if (p[j + 1] >= floor + r) return
      p[j + 1] = floor + r
      o[j] += (p[j] - o[j]) * 0.55
      o[j + 2] += (p[j + 2] - o[j + 2]) * 0.55
    })
  }
}

/** Shoved straight back by the round, as modules/zombies.ts does. */
function die(seed: number | null, floor = 0, substeps = 1) {
  const p = standing()
  for (let i = 1; i < p.length; i += 3) p[i] += floor
  const o = p.slice(), bone = STICKS.map(([a, b]) => apart(p, a, b))
  for (let i = 0; i < 10; i++) o[i * 3 + 2] += 1 / 60
  let legs = seed === null ? null : lastLegs(p, 0, random(seed))
  const height: number[] = []
  let highest = 0, knees = 0
  for (let step = 0; step < 180; step++) {
    for (let n = 0; n < substeps; n++) if (legs && !failLegs(legs, p, o, floor, 1 / 60 / substeps)) legs = null
    engineStep(p, o, bone, floor)
    height.push(p[1] - floor)
    highest = Math.max(highest, p[1] - floor)
    if (step === 24) knees = (p[L.knee * 3 + 2] - p[L.hip * 3 + 2] + p[R.knee * 3 + 2] - p[R.hip * 3 + 2]) / 2
    assert.ok(p.every(Number.isFinite))
  }
  return { down: height.findIndex(y => y < 0.35) / 60, end: height.at(-1)!, highest, knees, height, legs }
}

const limp = die(null)
assert.ok(limp.down > 0.2 && limp.down < 0.6, `a limp body just drops, ${limp.down}`)
const falls = Array.from({ length: 40 }, (_, i) => die(i + 1))
for (const fall of falls) {
  assert.ok(fall.down > limp.down + 0.15, `the legs hold for a moment, ${fall.down}`)
  // The foley waits 1.6 s for a body before it gives up on it.
  assert.ok(fall.down < 1.5, `but never for long, ${fall.down}`)
  assert.ok(fall.end < 0.3, `nothing is left standing, ${fall.end}`)
  assert.ok(fall.highest < 0.93, `nor lifted, ${fall.highest}`)
  assert.ok(fall.knees > 0, 'knees go forward')
  assert.equal(fall.legs, null)
}
const times = falls.map(f => f.down)
assert.ok(Math.max(...times) - Math.min(...times) > 0.1, 'no two alike')

// The same on a raised floor, and however the frame is cut up.
assert.ok(Math.abs(die(3, 2.5).down - die(3).down) < 0.05)
assert.ok(Math.abs(die(3, 0, 4).down - die(3).down) < 0.05)

// One leg always goes first, the arms before either is done, and nothing comes back.
for (let seed = 1; seed <= 40; seed++) {
  const legs = lastLegs(standing(), 0, random(seed))
  assert.notEqual(legs.left, legs.right)
  assert.ok(Math.max(legs.left, legs.right) <= LAST_LEGS.hold[1])
  let last = strength(legs)
  assert.deepEqual(last, { left: 1, right: 1, back: 1, arms: 1 })
  for (; legs.age < 2; legs.age += 0.05) {
    const now = strength(legs)
    for (const k of ['left', 'right', 'back', 'arms'] as const) assert.ok(now[k] <= last[k] && now[k] >= 0)
    assert.ok(now.arms <= now.back)
    last = now
  }
  assert.deepEqual(last, { left: 0, right: 0, back: 0, arms: 0 })
}

// Shot in mid air, too far over to save, or already lying down, there is nothing to stand on: the
// pose may still hold, but no weight is taken off it.
for (const tilt of ['air', 'over', 'flat'] as const) {
  const p = standing()
  for (let i = 0; i < p.length; i += 3) {
    if (tilt === 'air') p[i + 1] += 0.5
    else if (tilt === 'over') p[i + 2] += 1.2 * p[i + 1]
    else [p[i + 1], p[i + 2]] = [0.12, p[i + 1]]
  }
  const o = p.slice()
  failLegs(lastLegs(p, 0, random(5)), p, o, 0, 1 / 60)
  const rise = p.reduce((sum, y, i) => sum + (i % 3 === 1 ? y - o[i] : 0), 0)
  assert.ok(Math.abs(rise) < 1e-5, `${tilt} ${rise}`)
}

console.log('bodycam trial last legs tests passed')
