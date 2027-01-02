import assert from 'node:assert/strict'
import { breathPose, breathe, startBreath } from './breath.ts'
import { FLASHLIGHT, aimBlend, lightingBudget } from './lighting.ts'
import {
  BeamShadowPlanner, Ledger, PLANNER_DEFAULTS, beamShadowPolicy, registrationError, registrationSamples,
  type BeamFrame, type BeamSample, type Vec3,
} from './phoneBeamShadows.ts'

// --- Plain frame samples, no three.

const MAP = { name: 'Body flashlight.shadowMap' }
const HALL = { name: 'Asylum corridor' }
const SCAFFOLD = { name: 'Trial corridor' }

function lamp(position: Vec3 = { x: 0.145, y: 1.25, z: 0 }, target?: Vec3, size = 512): BeamSample {
  return {
    position: { ...position },
    target: target ? { ...target } : { x: position.x, y: position.y, z: position.z - 1 },
    fov: 2 * FLASHLIGHT.angle, aspect: 1, near: 0.12, far: FLASHLIGHT.range, width: size, height: size,
  }
}

function still(beam: BeamSample | null = lamp(), extra: Partial<BeamFrame> = {}): BeamFrame {
  return { beam, map: MAP, hall: HALL, shot: false, external: false, setupSame: true, castersSame: true, ...extra }
}

/** One render: decide, then report that the asked-for pass ran. */
function step(planner: BeamShadowPlanner, frame: BeamFrame, ran = true) {
  const d = planner.decide(frame)
  if (d.refresh) planner.confirm(ran, frame.map ?? MAP)
  return d
}

function rotateY(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a)
  return { x: c * v.x + s * v.z, y: v.y, z: -s * v.x + c * v.z }
}

function aimed(yaw: number, position: Vec3 = { x: 0.145, y: 1.25, z: 0 }): BeamSample {
  const d = rotateY({ x: 0, y: 0, z: -1 }, yaw)
  return lamp(position, { x: position.x + d.x, y: position.y + d.y, z: position.z + d.z })
}

// --- Policy: phones on auto or low, desktop bypass, explicit overrides.

assert.deepEqual(beamShadowPolicy('auto', true), { enabled: true, why: 'phone' })
assert.deepEqual(beamShadowPolicy('low', true), { enabled: true, why: 'phone' })
assert.deepEqual(beamShadowPolicy('auto', false), { enabled: false, why: 'desktop' })
assert.deepEqual(beamShadowPolicy('low', false), { enabled: false, why: 'desktop' })
assert.deepEqual(beamShadowPolicy('medium', true), { enabled: false, why: 'quality' })
assert.deepEqual(beamShadowPolicy('high', true), { enabled: false, why: 'quality' })
assert.deepEqual(beamShadowPolicy('auto', false, '?mode=bodycam-trial&phonebeam=1'), { enabled: true, why: 'forced' })
assert.deepEqual(beamShadowPolicy('high', false, '?phonebeam=on'), { enabled: true, why: 'forced' })
assert.deepEqual(beamShadowPolicy('auto', true, '?phonebeam=0'), { enabled: false, why: 'disabled' })
assert.deepEqual(beamShadowPolicy('low', true, '?phonebeam=off'), { enabled: false, why: 'disabled' })
assert.deepEqual(beamShadowPolicy('auto', true, '?phonebeam=maybe'), { enabled: true, why: 'phone' })

// --- Registration error: exact zero for the same pose, the textbook values otherwise.

{
  const pose = lamp()
  const points = registrationSamples(pose)
  assert.equal(points.length, PLANNER_DEFAULTS.depths.length * 9 * 5)
  assert.ok(registrationError(points, pose) < 1e-9)

  // A pure turn misplaces the pattern by the angle over a texel's angle,
  // at every depth alike. Near the axis a texel spans 2 tan(fov/2) / size.
  const texel = 2 * Math.tan(FLASHLIGHT.angle) / 512
  const small = registrationError(points, aimed(0.25 * texel))
  assert.ok(small > 0.2 && small < 0.35, `quarter-texel turn read as ${small}`)
  const big = registrationError(points, aimed(3 * texel))
  assert.ok(big > 2.9, `three-texel turn read as ${big}`)

  // Sliding sideways moves the near samples most: travel over a texel's
  // width at the nearest depth.
  const nearest = PLANNER_DEFAULTS.depths[0]
  const slide = 0.5 * nearest * texel
  const moved = registrationError(points, lamp({ x: 0.145 + slide, y: 1.25, z: 0 }, { x: 0.145 + slide, y: 1.25, z: -1 }))
  assert.ok(Math.abs(moved - 0.5) < 0.06, `half-texel slide read as ${moved}`)

  // Same pose, half the map: half the texels.
  const low = lamp(undefined, undefined, 256)
  const lowPoints = registrationSamples(low)
  const lowBig = registrationError(lowPoints, { ...aimed(3 * texel), width: 256, height: 256 })
  assert.ok(Math.abs(lowBig - big / 2) < 0.05 * big, `${lowBig} vs ${big}`)

  // Turned around: samples behind the lamp can never be reused.
  assert.equal(registrationError(points, aimed(Math.PI)), Infinity)

  // Straight down: three's nudge keeps the basis finite.
  const down = lamp({ x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 0 })
  const downPoints = registrationSamples(down)
  assert.ok(downPoints.every(Number.isFinite))
  assert.ok(registrationError(downPoints, down) < 1e-9)
}

// --- Decisions, one plain frame at a time.

{
  const planner = new BeamShadowPlanner()
  let d = step(planner, still(lamp(), { map: null }))
  assert.deepEqual([d.refresh, d.reason], [true, 'first'], 'the first frame always draws')
  for (let i = 0; i < 20; i++) {
    d = step(planner, still())
    assert.deepEqual([d.refresh, d.reason], [false, 'still'], `frame ${i}`)
    assert.ok(d.shift < 1e-9)
  }

  assert.equal(step(planner, still(lamp(), { shot: true })).reason, 'shot')
  assert.equal(step(planner, still()).reason, 'still', 'a shot refreshes once')

  assert.equal(step(planner, still(lamp(), { hall: SCAFFOLD })).reason, 'hall')
  assert.equal(step(planner, still(lamp(), { hall: SCAFFOLD })).reason, 'still')
  assert.equal(step(planner, still()).reason, 'hall', 'back to the asylum')

  assert.equal(step(planner, still(lamp(), { castersSame: false })).reason, 'casters')
  assert.equal(step(planner, still()).reason, 'still')
  assert.equal(step(planner, still(lamp(), { setupSame: false })).reason, 'setup')
  assert.equal(step(planner, still(lamp(), { external: true })).reason, 'external')

  // The lens: cone, near plane, range and map size each force a pass.
  for (const change of [{ fov: 0.9 }, { near: 0.2 }, { far: 12 }, { width: 256, height: 256 }]) {
    const changed = { ...lamp(), ...change }
    assert.equal(step(planner, still(changed)).reason, 'lens', JSON.stringify(change))
    assert.equal(step(planner, still(changed)).reason, 'still')
    assert.equal(step(planner, still()).reason, 'lens')
  }

  // A new render target (three re-creates it on a type switch) or none.
  assert.equal(step(planner, still(lamp(), { map: { name: 'another' } })).reason, 'map')
  assert.equal(planner.decide(still(lamp(), { map: null })).reason, 'map')
  planner.confirm(true, MAP)
  assert.equal(step(planner, still()).reason, 'still')
}

// Beam movement against the kept pose, not the previous frame: a slow drift
// still adds up to a refresh, and the kept map is never more than the
// tolerance out.
{
  const planner = new BeamShadowPlanner()
  step(planner, still(aimed(0)))
  const texel = 2 * Math.tan(FLASHLIGHT.angle) / 512
  let refreshes = 0
  for (let i = 1; i <= 100; i++) {
    const d = step(planner, still(aimed(i * 0.05 * texel)))
    if (d.refresh) {
      refreshes++
      assert.equal(d.reason, 'beam')
      assert.ok(d.shift > planner.tolerance)
    } else assert.ok(d.shift <= planner.tolerance)
  }
  // Five texels of drift in total, refreshed each time it passes one.
  assert.ok(refreshes >= 4 && refreshes <= 5, `${refreshes} refreshes for five texels of drift`)
}

// Travel past the cap refreshes even when the texel test would let it pass
// (here with the tolerance opened right up). Backing straight off along the
// axis magnifies the rim of the near samples, so that alone is noticed too.
{
  const loose = new BeamShadowPlanner()
  step(loose, still(lamp()))
  assert.equal(step(loose, still(lamp({ x: 0.145, y: 1.25, z: 0.0035 }, { x: 0.145, y: 1.25, z: -0.9965 }))).reason, 'beam')
  const planner = new BeamShadowPlanner({ maxTravel: 0.004, tolerance: 1e3 })
  step(planner, still(lamp()))
  const along = (dz: number) => lamp({ x: 0.145, y: 1.25, z: dz }, { x: 0.145, y: 1.25, z: dz - 1 })
  assert.equal(step(planner, still(along(-0.003))).reason, 'still')
  const d = step(planner, still(along(-0.005)))
  assert.deepEqual([d.reason, d.shift], ['beam', Infinity])
  assert.ok(Math.abs(d.travel - 0.005) < 1e-9)
}

// The age backstop.
{
  const planner = new BeamShadowPlanner({ maxAge: 10 })
  step(planner, still())
  const reasons = Array.from({ length: 30 }, () => step(planner, still()).reason)
  assert.deepEqual(reasons.map((r, i) => r === 'age' ? i : -1).filter(i => i >= 0), [9, 19, 29])
}

// Missing light: nothing to do, nothing asked for, and a fresh pass when it is back.
{
  const planner = new BeamShadowPlanner()
  for (let i = 0; i < 3; i++) {
    const d = planner.decide(still(null))
    assert.deepEqual([d.refresh, d.reason], [false, 'missing'])
    assert.equal(planner.awaiting, false)
  }
  assert.equal(step(planner, still()).reason, 'first')
  assert.equal(step(planner, still()).reason, 'still')
  assert.equal(planner.decide(still(null)).reason, 'missing')
  assert.equal(step(planner, still()).reason, 'returned')
  // Garbage in the sample counts as missing too.
  assert.equal(planner.decide(still({ ...lamp(), fov: NaN })).reason, 'missing')
  assert.equal(planner.decide(still({ ...lamp(), width: 0 })).reason, 'missing')
  assert.equal(step(planner, still()).reason, 'returned')
}

// A pass that was asked for but never ran is not kept.
{
  const planner = new BeamShadowPlanner()
  assert.equal(step(planner, still(), false).reason, 'first')
  assert.equal(step(planner, still()).reason, 'retry')
  assert.equal(step(planner, still()).reason, 'still')
  // Asked for, never confirmed either way: asked for again.
  assert.equal(planner.decide(still(lamp(), { shot: true })).reason, 'shot')
  assert.equal(planner.decide(still()).reason, 'retry')
  planner.confirm(true, MAP)
  assert.equal(step(planner, still()).reason, 'still')
  // A confirm without a request is ignored.
  planner.confirm(false, null)
  assert.equal(step(planner, still()).reason, 'still')
  // A confirmed pass that left no map behind cannot be kept.
  assert.equal(planner.decide(still(lamp(), { shot: true })).reason, 'shot')
  planner.confirm(true, null)
  assert.equal(planner.decide(still()).reason, 'retry')
}

// --- Ledger: exact, order-sensitive, by identity.

{
  const ledger = new Ledger()
  const a = {}, b = {}
  const write = (x: number, refs: object[], extra = 0) => {
    ledger.begin()
    ledger.nums([1, 2, x])
    for (const r of refs) ledger.ref(r)
    for (let i = 0; i < extra; i++) ledger.num(i)
  }
  write(3, [a, b])
  assert.equal(ledger.matches(), false, 'nothing kept yet')
  ledger.keep()
  write(3, [a, b])
  assert.equal(ledger.matches(), true)
  assert.equal(ledger.diverged, false)
  // Divergence is known the moment it is written, so a caller can name the culprit.
  ledger.begin(); ledger.nums([1, 2]); assert.equal(ledger.diverged, false)
  ledger.num(4); assert.equal(ledger.diverged, true)
  write(3.0000001, [a, b])
  assert.equal(ledger.matches(), false, 'any change in a value')
  write(3, [b, a])
  assert.equal(ledger.matches(), false, 'order matters')
  write(3, [a])
  assert.equal(ledger.matches(), false, 'one gone')
  write(3, [a, b, {}])
  assert.equal(ledger.matches(), false, 'one more')
  write(3, [a, b], 1)
  assert.equal(ledger.matches(), false, 'longer stream')
  write(3, [a, b])
  ledger.taint()
  assert.equal(ledger.matches(), false, 'tainted')
  write(3, [a, b])
  assert.equal(ledger.matches(), true, 'taint lasts one frame')
  // NaN is equal to itself, and -0 to... only -0.
  ledger.begin(); ledger.num(NaN); ledger.num(-0); ledger.keep()
  ledger.begin(); ledger.num(NaN); ledger.num(-0)
  assert.equal(ledger.matches(), true)
  ledger.begin(); ledger.num(NaN); ledger.num(0)
  assert.equal(ledger.matches(), false)
  // Grows past its first buffer.
  ledger.begin(); for (let i = 0; i < 2000; i++) ledger.num(i); ledger.keep()
  ledger.begin(); for (let i = 0; i < 2000; i++) ledger.num(i)
  assert.equal(ledger.matches(), true)
  assert.equal(ledger.length, 2000)
  ledger.clear()
  ledger.begin(); for (let i = 0; i < 2000; i++) ledger.num(i)
  assert.equal(ledger.matches(), false, 'cleared')
}

// --- The doorway: the real breathing model through the real lamp mount.
// Mirrors modules/breath.ts posing the camera and modules/lighting.ts
// mounting and aiming the lamp, at 60 frames a second.

interface Quat { x: number; y: number; z: number; w: number }

function euler(pitch: number, yaw: number, roll: number): Quat {
  // Order YXZ, as THREE.Euler.setFromQuaternion's inverse.
  const c1 = Math.cos(pitch / 2), c2 = Math.cos(yaw / 2), c3 = Math.cos(roll / 2)
  const s1 = Math.sin(pitch / 2), s2 = Math.sin(yaw / 2), s3 = Math.sin(roll / 2)
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
    w: c1 * c2 * c3 + s1 * s2 * s3,
  }
}

function rotate(v: Vec3, q: Quat): Vec3 {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y
  const iy = q.w * v.y + q.z * v.x - q.x * v.z
  const iz = q.w * v.z + q.x * v.y - q.y * v.x
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  }
}

const norm = (v: Vec3) => { const n = Math.hypot(v.x, v.y, v.z); return { x: v.x / n, y: v.y / n, z: v.z / n } }

/** Frames of the wearer standing in a doorway, turning at `turnRate` rad/s. */
function doorway(frames: number, size: number, turnRate = 0, start = 0) {
  const breath = startBreath()
  const dt = 1 / 60
  const samples: BeamSample[] = []
  let direction: Vec3 | null = null
  let yaw = 0.3
  // Settle into the stance first, as after walking up to the door.
  for (let t = 0; t < start; t += dt) breathe(breath, 0, dt)
  for (let i = 0; i < frames; i++) {
    breathe(breath, 0, dt)
    yaw += turnRate * dt
    const pose = breathPose(breath, false)
    const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) }, forward = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) }
    const eye = {
      x: 0.4 + right.x * pose.side + forward.x * pose.forward,
      y: 1.46 + pose.up,
      z: 1.5 + right.z * pose.side + forward.z * pose.forward,
    }
    const q = euler(-0.04 + pose.pitch, yaw + pose.yaw, pose.roll)
    const mount = rotate({ x: 0.145, y: -0.21, z: -0.24 }, q)
    const position = { x: eye.x + mount.x, y: eye.y + mount.y, z: eye.z + mount.z }
    const desired = norm(rotate(norm({ x: -0.145, y: 0.09, z: -5 }), q))
    if (!direction) direction = desired
    else {
      const blend = aimBlend(dt, direction.x * desired.x + direction.y * desired.y + direction.z * desired.z)
      direction = norm({
        x: direction.x + (desired.x - direction.x) * blend,
        y: direction.y + (desired.y - direction.y) * blend,
        z: direction.z + (desired.z - direction.z) * blend,
      })
    }
    samples.push(lamp(position, { x: position.x + direction.x, y: position.y + direction.y, z: position.z + direction.z }, size))
  }
  return samples
}

function passes(samples: BeamSample[], extra: (i: number) => Partial<BeamFrame> = () => ({})) {
  const planner = new BeamShadowPlanner()
  const reasons: string[] = []
  samples.forEach((s, i) => reasons.push(step(planner, still(s, extra(i))).reason))
  return reasons
}

for (const quality of ['auto', 'low'] as const) {
  const size = lightingBudget(quality).shadow
  // Every phase of a resting breath: 60-frame windows across 30 seconds.
  const all = doorway(60 * 30, size)
  let worst = 0
  for (let start = 0; start + 60 <= all.length; start += 15) {
    const reasons = passes(all.slice(start, start + 60))
    const drawn = reasons.filter(r => r !== 'still').length
    worst = Math.max(worst, drawn)
    assert.equal(reasons[0], 'first')
    assert.ok(reasons.every(r => r === 'still' || r === 'first' || r === 'beam' || r === 'age'), reasons.join())
  }
  // Without the module three draws all 60. At least 50 fewer, in every window.
  assert.ok(worst <= 10, `${quality}: ${worst} of 60 frames drew the beam's shadow`)
  console.log(`phoneBeamShadows: still doorway at ${size}px, at most ${worst} of 60 frames redraw the beam shadow`)

  // Panning across the hardware: every frame is fresh.
  const pan = passes(doorway(60, size, 0.9, 4))
  assert.equal(pan.filter(r => r === 'still').length, 0, `${quality} pan kept a map: ${pan.join()}`)
  // A slow look (3 degrees a second) refreshes whenever the kept map would be
  // a texel out: every two to four frames, never a long run of kept frames.
  const slow = passes(doorway(60, size, 0.05, 4))
  const runs = slow.join(',').split(/,?(?:first|beam|age),?/).map(r => r ? r.split(',').length : 0)
  assert.ok(Math.max(...runs) <= 4, `${quality} slow look: ${slow.join()}`)
  assert.ok(slow.filter(r => r !== 'still').length >= 12, `${quality} slow look: ${slow.join()}`)

  // An actor crossing the cone for frames 20 to 39, standing still otherwise.
  const crossing = passes(doorway(60, size, 0, 4), i => ({ castersSame: !(i >= 20 && i < 40) }))
  for (let i = 20; i < 40; i++) assert.notEqual(crossing[i], 'still', `actor in the cone on frame ${i}`)

  // A shot on frame 30.
  const shot = passes(doorway(60, size, 0, 4), i => ({ shot: i === 30 }))
  assert.equal(shot[30], 'shot')
}

console.log('phoneBeamShadows tests passed')
