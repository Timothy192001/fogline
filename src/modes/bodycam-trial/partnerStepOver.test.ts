import assert from 'node:assert/strict'
import {
  FallenShins, STEP_OVER, StepOver, segmentGap, soleHeight,
  type BodySample, type Boot, type Shin, type Vec,
} from './partnerStepOver.ts'

// A walking partner built from the same numbers as the rig's Walk_Loop:
// 1.3 m/s, 1.05 s per stride, 40% of it in swing, ankle 9 cm above the
// floor when planted and ~22 cm at the top of the swing, toe tip 7.5 cm
// below the ankle and drooping a little through the swing.
const DT = 1 / 60
const PACE = 1.3, PERIOD = 1.05, SWING = 0.4, STRIDE = PACE * PERIOD
const FLOOR = 0.4 // the partner stands on a raised floor, not at zero

interface Walker { forward: [number, number]; origin: [number, number]; offset: number; pace?: number; period?: number; swing?: number }

/** Boot `foot` (0 left, 1 right) at time t, plus whether it is in swing. */
function boot(w: Walker, foot: number, t: number): { boot: Boot; swing: boolean; plant: number } {
  const [fx, fz] = w.forward
  const rx = -fz, rz = fx // the walker's right
  const period = w.period ?? PERIOD, stride = (w.pace ?? PACE) * period, swingTime = w.swing ?? SWING
  const phase = t / period - foot * 0.5 + w.offset
  const n = Math.floor(phase), f = phase - n
  const plant = (k: number) => (k + foot * 0.5 - w.offset) * stride
  let along = plant(n), p = 0
  const swing = f >= 1 - swingTime
  if (swing) {
    p = (f - (1 - swingTime)) / swingTime
    along = plant(n) + (plant(n + 1) - plant(n)) * (0.5 - 0.5 * Math.cos(Math.PI * p))
  }
  const side = foot ? 0.1 : -0.1
  const x = w.origin[0] + fx * along + rx * side, z = w.origin[1] + fz * along + rz * side
  const y = FLOOR + 0.09 + 0.13 * Math.sin(Math.PI * p)
  return {
    boot: {
      ankle: { x, y, z },
      toe: { x: x + fx * 0.16, y: y - 0.075 - 0.03 * Math.sin(Math.PI * p), z: z + fz * 0.16 },
    },
    swing,
    plant: swing ? plant(n + 1) : plant(n),
  }
}

const lifted = (b: Boot, lift: number): Boot => ({
  ankle: { ...b.ankle, y: b.ankle.y + lift }, toe: { ...b.toe, y: b.toe.y + lift },
})

/** The 2D footprint of a boot overlaps a trouser leg (the same outline the planner uses). */
function overlaps(b: Boot, shin: Shin) {
  const ax = b.toe.x - b.ankle.x, az = b.toe.z - b.ankle.z, l = Math.hypot(ax, az)
  const heel = { x: b.ankle.x - (ax / l) * STEP_OVER.heelBack, z: b.ankle.z - (az / l) * STEP_OVER.heelBack }
  return segmentGap(heel, b.toe, shin.a, shin.b).distance <= shin.radius + STEP_OVER.bootHalfWidth
}

/** A dead zombie's legs, given as knee/ankle bone pairs. */
const at = (x: number, y: number, z: number): Vec => ({ x, y, z })

interface Frame { t: number; foot: number; swing: boolean; lift: number; over: boolean; boot: Boot; top: number }

/**
 * Walks the partner through `seconds` and returns every boot of every frame.
 * `bodies(t)` gives the dead bodies visible at time t.
 */
function walk(w: Walker, seconds: number, bodies: (t: number) => BodySample[]) {
  const fallen = new FallenShins(), stride = new StepOver()
  const frames: Frame[] = []
  for (let t = 0; t <= seconds; t += DT) {
    const shins = fallen.update(DT, FLOOR, bodies(t))
    const boots = [0, 1].map(foot => boot(w, foot, t))
    const lifts = stride.update(DT, FLOOR, boots.map(b => b.boot), shins, PACE)
    for (const foot of [0, 1]) {
      const b = boots[foot].boot, over = shins.some(s => overlaps(b, s))
      const top = Math.max(...shins.filter(s => overlaps(b, s)).map(s => Math.max(s.a.y, s.b.y) + s.radius - FLOOR), -Infinity)
      frames.push({ t, foot, swing: boots[foot].swing, lift: lifts[foot], over, boot: b, top })
    }
  }
  return frames
}

/** The common checks on any walk past a leg. */
function stride(frames: Frame[], foot: number) {
  const mine = frames.filter(f => f.foot === foot)
  let crossings = 0
  for (let i = 0; i < mine.length; i++) {
    const f = mine[i]
    assert.ok(f.lift >= 0 && f.lift <= STEP_OVER.maxLift, `lift in range at ${f.t.toFixed(3)}`)
    // The planted boot stays where the clip put it.
    if (!f.swing) assert.equal(f.lift, 0, `planted foot ${foot} moved at ${f.t.toFixed(3)}`)
    // Back in the clip's own pose by the last frame of swing.
    if (f.swing && i + 1 < mine.length && !mine[i + 1].swing) assert.ok(f.lift < 0.006, `foot ${foot} lands lifted ${f.lift.toFixed(4)}`)
    // Within the knee's speed both ways, apart from the plant itself.
    if (i && f.swing) {
      const change = f.lift - mine[i - 1].lift
      assert.ok(change <= STEP_OVER.rise * DT + 1e-9 && -change <= STEP_OVER.drop * DT + 1e-9, `foot ${foot} jumps at ${f.t.toFixed(3)}`)
    }
    if (!f.over || !f.swing) continue
    // Above the cloth: clear by 2 to 4 cm, never more than the clip already was.
    const clean = soleHeight(f.boot, FLOOR) - f.top
    const sole = soleHeight(lifted(f.boot, f.lift), FLOOR) - f.top
    assert.ok(sole >= 0.02 - 1e-3, `foot ${foot} scrapes the leg: ${sole.toFixed(4)} at ${f.t.toFixed(3)}`)
    if (f.lift > 0) assert.ok(sole <= 0.04 + 1e-3, `foot ${foot} lifts too high: ${sole.toFixed(4)}`)
    else assert.ok(clean >= 0.02, 'unlifted only when the clip already clears it')
    if (f.lift > 0) crossings++
  }
  return crossings
}

// A body lying across the corridor. The shin sits in a gap between footfalls:
// the right boot lands just past it late in its swing, then the left boot
// lifts off just short of it and swings over early. Neither plant touches it.
const across = (cx: number, cz: number, fx: number, fz: number): BodySample => {
  const rx = -fz, rz = fx
  return {
    key: { name: 'corpse' },
    shins: [
      [at(cx - rx * 0.45, FLOOR + 0.075, cz - rz * 0.45), at(cx + rx * 0.33 + fx * 0.03, FLOOR + 0.07, cz + rz * 0.33 + fz * 0.03)],
      // The other leg, drawn up and well out of the path.
      [at(cx - rx * 0.45 - fx * 0.5, FLOOR + 0.08, cz - rz * 0.45 - fz * 0.5), at(cx - rx * 0.9 - fx * 0.6, FLOOR + 0.07, cz - rz * 0.9 - fz * 0.6)],
    ],
  }
}

// Down +X, left boot crossing early in its swing, right boot late.
{
  const w: Walker = { forward: [1, 0], origin: [-1, 2], offset: 0 }
  const corpse = across(w.origin[0] + 3 * STRIDE + 0.39, w.origin[1], 1, 0)
  const frames = walk(w, 6, () => [corpse])
  const left = stride(frames, 0), right = stride(frames, 1)
  assert.ok(left >= 3, `left boot stepped over (${left} frames)`)
  assert.ok(right >= 3, `right boot stepped over (${right} frames)`)
  // The toe reached the cloth with the lift already in place.
  const first = frames.find(f => f.foot === 0 && f.over && f.swing)!
  assert.ok(first.lift > 0.05)
}

// Diagonally up -Z with the stride half a step later: now the left boot
// lands just past the leg and the right boot swings over it from behind.
{
  const fx = -Math.SQRT1_2, fz = -Math.SQRT1_2
  const w: Walker = { forward: [fx, fz], origin: [3, 1], offset: 0.5 }
  const along = 3 * STRIDE + 0.39
  const corpse = across(w.origin[0] + fx * along, w.origin[1] + fz * along, fx, fz)
  const frames = walk(w, 6, () => [corpse])
  // In this phase the trailing boot is the right one.
  const right = frames.filter(f => f.foot === 1 && f.over && f.swing)
  const left = frames.filter(f => f.foot === 0 && f.over && f.swing)
  assert.ok(right.length && left.length)
  assert.ok(stride(frames, 0) >= 3 && stride(frames, 1) >= 3)
  // The right boot crosses early in its swing (well before its plant), the left late.
  assert.ok(right[0].t < left[0].t + PERIOD && right[0].t > left[0].t, 'right foot follows the left')
}

// Near miss: the leg ends 3 cm outside the left boot's edge. No flex at all.
{
  const w: Walker = { forward: [1, 0], origin: [0, 0], offset: 0 }
  const x = 3 * STRIDE + 0.39
  const edge = -0.1 - STEP_OVER.bootHalfWidth - STEP_OVER.shinRadius - 0.03
  const corpse: BodySample = { key: {}, shins: [[at(x, FLOOR + 0.07, -0.95), at(x, FLOOR + 0.07, edge + STEP_OVER.hem * -1)]] }
  // FallenShins extends the shin by the hem toward its ankle end, so the
  // ankle bone sits a hem short of the edge.
  const frames = walk(w, 6, () => [corpse])
  assert.ok(frames.every(f => !f.over), 'the footprints pass beside the leg')
  assert.ok(frames.every(f => f.lift === 0), 'no flex on a near miss')
}

// Stationary stance: standing with a boot on the leg, the clip breathing a
// millimetre of shuffle into the feet. Nothing lifts, ever.
{
  const fallen = new FallenShins(), stride = new StepOver()
  const corpse: BodySample = { key: {}, shins: [[at(0.05, FLOOR + 0.07, -0.6), at(0.05, FLOOR + 0.07, 0.4)]] }
  for (let t = 0; t < 4; t += DT) {
    const jiggle = 0.001 * Math.sin(t * 7)
    const boots: Boot[] = [-0.1, 0.1].map(z => ({
      ankle: at(jiggle, FLOOR + 0.09 + jiggle, z), toe: at(0.16 + jiggle, FLOOR + 0.015, z),
    }))
    const lifts = stride.update(DT, FLOOR, boots, fallen.update(DT, FLOOR, [corpse]), 0)
    assert.deepEqual([...lifts], [0, 0])
    assert.ok(stride.report.every(r => !r.swinging))
  }
}

// The body is cleared mid-stride while the left boot is over it. The lift
// eases out over a few frames, never jumps, and is gone before the plant.
{
  const w: Walker = { forward: [1, 0], origin: [0, 0], offset: 0 }
  const corpse = across(3 * STRIDE + 0.39, 0, 1, 0)
  const fallen = new FallenShins(), step = new StepOver()
  let removed = -1, before = 0
  const after: number[] = []
  for (let t = 0; t <= 5; t += DT) {
    const boots = [0, 1].map(foot => boot(w, foot, t))
    const present = removed < 0
    const shins = fallen.update(DT, FLOOR, present ? [corpse] : [])
    if (!present) assert.equal(shins.length, 0)
    const lifts = step.update(DT, FLOOR, boots.map(b => b.boot), shins, PACE)
    if (removed >= 0 && boots[0].swing && after.length < 200) after.push(lifts[0])
    if (removed >= 0 && !boots[0].swing && after.length) break
    if (present && boots[0].swing && step.report[0].over && lifts[0] > 0.05 && t > 3) {
      removed = t
      before = lifts[0]
    }
    if (!boots[0].swing) assert.equal(lifts[0], 0)
  }
  assert.ok(removed > 0, 'the boot was over the leg when it vanished')
  assert.ok(after[0] > 0 && after[0] < before, 'eases out rather than snapping down')
  assert.ok(before - after[0] < 0.04)
  for (let i = 1; i < after.length; i++) assert.ok(after[i] <= after[i - 1] + 1e-9, 'never rises again')
  assert.ok(after[after.length - 1] < 0.006, 'back in the clip before the plant')
}

// Bodies still falling are left alone. Only a body at rest for settleTime
// offers its shins, a leg propped high is never "low", and a body that
// leaves the list is forgotten.
{
  const fallen = new FallenShins()
  const key = {}
  let y = FLOOR + 0.9
  let t = 0
  for (; y > FLOOR + 0.07; t += DT) {
    y = Math.max(FLOOR + 0.07, y - 2 * DT)
    const sample: BodySample = { key, shins: [[at(0, y + 0.01, 0), at(0.4, y, 0)]] }
    assert.equal(fallen.update(DT, FLOOR, [sample]).length, 0, 'falling')
  }
  const lying: BodySample = { key, shins: [[at(0, FLOOR + 0.08, 0), at(0.4, FLOOR + 0.07, 0)], [at(0, FLOOR + 0.5, 0.3), at(0.3, FLOOR + 0.4, 0.4)]] }
  let settled = -1
  for (let s = 0; s < 1; s += DT) {
    const shins = fallen.update(DT, FLOOR, [lying])
    if (shins.length && settled < 0) settled = s
  }
  assert.ok(settled >= STEP_OVER.settleTime - 2 * DT && settled <= STEP_OVER.settleTime + 2 * DT, `settles after ${settled}`)
  const shins = fallen.update(DT, FLOOR, [lying])
  assert.equal(shins.length, 1, 'the propped leg is not a low shin')
  // The hem carries the trouser past the ankle bone.
  assert.ok(Math.abs(shins[0].b.x - (0.4 + STEP_OVER.hem)) < 0.002)
  // A twitch (the ragdoll nudged by a shot) restarts the wait.
  const nudged: BodySample = { key, shins: [[at(0, FLOOR + 0.08, 0.05), at(0.4, FLOOR + 0.07, 0)], lying.shins[1]] }
  assert.equal(fallen.update(DT, FLOOR, [nudged]).length, 0)
  // Gone for one frame, then back: it has to settle again.
  assert.equal(fallen.update(DT, FLOOR, []).length, 0)
  assert.equal(fallen.update(DT, FLOOR, [lying]).length, 0)

  // A walk past a body that never comes to rest: no lift anywhere.
  const w: Walker = { forward: [1, 0], origin: [0, 0], offset: 0 }
  const x = 3 * STRIDE + 0.39
  const twitching = (t2: number) => [{ key, shins: [[at(x + 0.05 * Math.sin(t2 * 9), FLOOR + 0.07, -0.5), at(x, FLOOR + 0.07, 0.4)] as const] }]
  assert.ok(walk(w, 6, twitching).every(f => f.lift === 0), 'nothing steps over a body still moving')
  // The same leg at rest is stepped over.
  assert.ok(walk(w, 6, () => twitching(0)).some(f => f.over && f.lift > 0))
}

// Breaking into a jog: the stride just learned at a walk is far too short
// for the new swing, but a boot still at full speed keeps looking ahead.
{
  const fallen = new FallenShins(), step = new StepOver()
  const walking: Walker = { forward: [1, 0], origin: [0, 0], offset: 0 }
  // Each boot is off the floor for 60% of a jog stride, with a flight phase.
  const jog: Walker = { forward: [1, 0], origin: [0, 0], offset: 0, pace: 2.6, period: 0.8, swing: 0.6 }
  const long = 2.6 * 0.8
  // The left boot's first jog swing; the leg lies 72% along it.
  const x = 0.72 * long + 0.2
  const corpse: BodySample = { key: {}, shins: [[at(x, FLOOR + 0.075, -0.45), at(x + 0.03, FLOOR + 0.07, 0.3)]] }
  const frames: Frame[] = []
  for (let t = 0; t < 2.5; t += DT) step.update(DT, FLOOR, [0, 1].map(foot => boot(walking, foot, t).boot), [], PACE)
  for (let t = 0; t <= 4; t += DT) {
    const shins = fallen.update(DT, FLOOR, [corpse])
    const boots = [0, 1].map(foot => boot(jog, foot, t))
    const lifts = step.update(DT, FLOOR, boots.map(b => b.boot), shins, 2.6)
    for (const foot of [0, 1]) {
      const b = boots[foot].boot, over = shins.some(s => overlaps(b, s))
      const top = Math.max(...shins.filter(s => overlaps(b, s)).map(s => Math.max(s.a.y, s.b.y) + s.radius - FLOOR), -Infinity)
      frames.push({ t, foot, swing: boots[foot].swing, lift: lifts[foot], over, boot: b, top })
    }
  }
  assert.ok(stride(frames, 0) >= 2, 'the left boot steps over at a jog')
}

// A missing boot bone yields no lift and forgets that foot's stride.
{
  const step = new StepOver()
  const w: Walker = { forward: [1, 0], origin: [0, 0], offset: 0 }
  for (let t = 0; t < 1; t += DT) {
    const lifts = step.update(DT, FLOOR, [null, boot(w, 1, t).boot], [], PACE)
    assert.equal(lifts[0], 0)
    assert.equal(step.report[0].swinging, false)
  }
}

// Closest approach on the floor plane.
{
  const g = segmentGap({ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0.5, z: 1 }, { x: 0.5, z: 3 })
  assert.ok(Math.abs(g.distance - 1) < 1e-9 && g.u === 0)
  const crossing = segmentGap({ x: 0, z: -1 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 1, z: 0 })
  assert.ok(crossing.distance < 1e-9 && Math.abs(crossing.u - 0.5) < 1e-9)
}
