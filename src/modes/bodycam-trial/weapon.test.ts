// Pure animation curves for the Bodycam Trial pistol (weaponAnim.ts). No three, no page.
import assert from 'node:assert/strict'
import { advanceCamera, startCamera, strikeCamera } from './cameraMotion.ts'
import { aimLead } from './pistolLead.ts'
import { reloadCues } from './foley.ts'
import { BEAT } from './reloadBody.ts'
import {
  GRIP, RELOAD, STANCES, SUPPORT, TACTICAL, WEAPON, Recoil, Spring, WeaponAnimator, breathSway, flashCurve, framedDepth,
  glowCurve, gripAxis, magDrop, pose, pressTrigger, reloadEvents, reloadFrame, rng, sampleTrack, slideCycle,
  stancePose, startReload, tickWeapon, triggerPull, viewPoint, walkSway, type WeaponInput, type WeaponState,
} from './weaponAnim.ts'

const near = (a: number, b: number, eps = 1e-6, msg?: string) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} != ${b}`)
const weapon = (patch: Partial<WeaponState> = {}): WeaponState =>
  ({ ammo: 12, capacity: 12, shots: 0, cooldown: 0, reloadTime: 1.25, reloadRemaining: 0, ...patch })
const input = (w: WeaponState, patch: Partial<WeaponInput> = {}): WeaponInput =>
  ({ speed: 0, stride: 0, yaw: 0, pitch: 0, extend: false, weapon: w, fov: 68, aspect: 16 / 9, ...patch })
/** Screen-space y (NDC) of a camera-space point. */
const ndcY = (y: number, z: number, fov: number) => y / (-z * Math.tan((fov * Math.PI) / 360))

// Framing: the grip lands where the stance says, whatever the lens.
{
  const p = viewPoint(0.5, -0.5, 0.4, 68, 2)
  near(ndcY(p.y, p.z, 68), -0.5)
  near(p.x / (0.4 * Math.tan((68 * Math.PI) / 360) * 2), 0.5)
  for (const fov of [60, 68, 83, 100]) {
    const g = stancePose(STANCES.ready, fov, 16 / 9)
    near(ndcY(g.y, g.z, fov), STANCES.ready.ndcY, 1e-9, `ready grip framed at ${fov}`)
    // Same size on screen: distance times the lens's half-height is constant.
    near(-g.z * Math.tan((fov * Math.PI) / 360), WEAPON.depth * Math.tan((WEAPON.refFov * Math.PI) / 360), 1e-9)
  }
  assert.ok(framedDepth(83) < framedDepth(68), 'a wider lens pulls the gun in')
  assert.ok(framedDepth(83) > 0.2, 'but never into the near plane')
}

// Stances: low in the lower middle, never an iron-sight hold.
{
  for (const [name, s] of Object.entries(STANCES)) {
    assert.ok(s.ndcY <= -0.3, `${name}: grip stays in the lower part of the frame`)
    assert.ok(Math.abs(s.ndcX) < 0.15, `${name}: near the middle`)
  }
  assert.ok(STANCES.ready.roll > 0.08, 'point-shooting stance cants the slide inward')
  assert.ok(STANCES.extend.ndcY > STANCES.ready.ndcY, 'shooting pushes the hands up and out')
  assert.ok(STANCES.extend.depth > STANCES.ready.depth)
  assert.ok(STANCES.lowered.pitch < -0.3, 'sprinting drops the muzzle')
  assert.ok(STANCES.reload.roll < 0, 'reload turns the magwell toward the support hand')
  // Rear sight (0.06 above the grip) stays below the screen centre when shooting: no sight picture.
  const e = stancePose(STANCES.extend, 68, 16 / 9)
  assert.ok(ndcY(e.y + 0.06, e.z, 68) < -0.05)
}

// Springs: integration is frame-rate independent and settles.
{
  const a = new Spring(29, 0.56), b = new Spring(29, 0.56)
  a.kick(5); b.kick(5)
  for (let i = 0; i < 30; i++) a.step(1 / 30)
  for (let i = 0; i < 144; i++) b.step(1 / 144)
  near(a.x, b.x, 1e-6, 'same state at 30 and 144 Hz')
  assert.ok(Math.abs(a.x) < 1e-3)
}

// Recoil: snappy kick, quick recovery with slight overshoot.
{
  const r = new Recoil()
  r.fire(() => 0.5)
  const out = pose()
  let peak = 0, peakT = 0, t = 0, undershoot = 0
  while (t < 0.6) {
    r.step(1 / 240, out)
    t += 1 / 240
    if (out.pitch > peak) { peak = out.pitch; peakT = t }
    undershoot = Math.min(undershoot, out.pitch)
    if (t > 0.25) assert.ok(Math.abs(out.pitch) < peak * 0.08, `settled by 250 ms (t=${t.toFixed(3)})`)
  }
  assert.ok(peak > 0.05 && peak < 0.16, `muzzle flip ${peak}`)
  assert.ok(peakT < 0.06, `peak at ${peakT}`)
  assert.ok(undershoot < 0 && undershoot > -peak * 0.3, 'a little overshoot on the way home')
  // Kicks straight back into the hands.
  const r2 = new Recoil()
  r2.fire(() => 0.5)
  r2.step(0.03, out)
  assert.ok(out.z > 0.01, 'gun drives back toward the camera')
  near(out.roll, 0, 1e-9, 'centred random gives no roll')
}

// Slide, trigger and flash.
{
  assert.equal(slideCycle(-1, false), 0)
  assert.equal(slideCycle(-1, true), WEAPON.slideLock)
  near(slideCycle(WEAPON.slideBack, false), 1, 1e-3)
  assert.ok(slideCycle(WEAPON.slideBack + WEAPON.slideHome, false) < 1e-6, 'back in battery')
  near(slideCycle(0.5, true), WEAPON.slideLock, 1e-9, 'locked open after the last round')
  let prev = 1
  for (let t = WEAPON.slideBack; t < 0.1; t += 0.002) {
    const s = slideCycle(t, false)
    assert.ok(s <= prev + 1e-9, 'slide runs home monotonically')
    prev = s
  }
  assert.equal(triggerPull(0), 1)
  assert.equal(triggerPull(0.2), 0)
  assert.equal(flashCurve(0), 1)
  assert.equal(flashCurve(0.01), 1)
  assert.equal(flashCurve(WEAPON.flashHold + WEAPON.flashFade), 0, 'flash gone in ~3 frames')
  assert.equal(flashCurve(-1), 0)
  assert.ok(glowCurve(0.03) > flashCurve(0.06))
}

// Sway stays small and periodic.
{
  const out = pose()
  for (let t = 0; t < 20; t += 0.1) {
    breathSway(t, out)
    assert.ok(Math.abs(out.y) < 0.004 && Math.abs(out.pitch) < 0.012)
  }
  walkSway(0, 0, out)
  for (const v of Object.values(out)) near(v, 0)
  const a = walkSway(0.3, 1, pose()), b = walkSway(0.3 + WEAPON.strideLength, 1, pose())
  near(a.x, b.x, 1e-9, 'one cycle per stride')
  near(a.roll, b.roll, 1e-9)
  let maxX = 0
  for (let s = 0; s < 2; s += 0.01) maxX = Math.max(maxX, Math.abs(walkSway(s, 1, out).x))
  assert.ok(maxX > 0.006 && maxX < 0.015, `walk sway ${maxX}`)
}

// Compare identical visible rigs with and without a turn. Subtracting the
// stationary rig isolates the hands from breathing, the reload and recoil.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  for (const sign of [-1, 1]) {
    const player = { yaw: 0, pitch: 0, speed: 0, stride: 0 }
    const still = startCamera(player)
    let chest = still
    const moving = new WeaponAnimator(7), stationary = new WeaponAnimator(7)
    const w = weapon()
    function step(turn: boolean, reducedMotion = false) {
      if (turn) {
        player.yaw += sign * 3 * dt
        player.pitch += sign * dt
      }
      chest = advanceCamera(chest, player, dt)
      const lead = aimLead(chest, reducedMotion)
      const a = moving.update(dt, input(w, { ...player, turnLead: lead, reducedMotion })).gun
      const b = stationary.update(dt, input(w, { turnLead: aimLead(still, reducedMotion), reducedMotion })).gun
      return { x: a.x - b.x, y: a.y - b.y, yaw: a.yaw - b.yaw, pitch: a.pitch - b.pitch, roll: a.roll - b.roll, lead }
    }
    step(false)
    for (let elapsed = 0; elapsed < 0.25; elapsed += dt) step(true)
    const free = step(true)
    assert.ok(sign * free.x < -0.025 && sign * free.y > 0.005 && sign * free.roll < -0.05)
    near(free.yaw, free.lead.yaw)
    near(free.pitch, free.lead.pitch)
    assert.deepEqual(aimLead(strikeCamera(chest, 0, 1, 1), false), free.lead)
    const calm = step(true, true)
    near(calm.yaw, calm.lead.yaw)
    assert.ok(Math.abs(calm.yaw) < 0.2 * Math.abs(free.yaw))

    assert.equal(pressTrigger(w), 'shot')
    const fired = step(true)
    near(fired.yaw, 0)
    near(fired.pitch, 0)
    assert.ok(sign * fired.x < -0.025)
    for (let elapsed = 0; elapsed < 0.45; elapsed += dt) step(true)
    const resumed = step(true)
    near(resumed.yaw, resumed.lead.yaw)
    w.reloadRemaining = 0.5 * w.reloadTime
    const busy = step(true)
    near(busy.yaw, 0.5 * busy.lead.yaw)
    w.reloadRemaining = 0
    for (let elapsed = 0; elapsed < 0.7; elapsed += dt) step(false)
    const settled = step(false)
    near(settled.x, 0, 1e-5)
    near(settled.yaw, 0, 1e-5)
  }
}

// Tracks: hit the keys, clamp at the ends, stop dead on contact keys.
{
  const keys = [{ u: 0, v: [0] }, { u: 0.5, v: [1], stop: true }, { u: 1, v: [3] }]
  near(sampleTrack(keys, 0)[0], 0)
  near(sampleTrack(keys, 0.5)[0], 1)
  near(sampleTrack(keys, 1)[0], 3)
  near(sampleTrack(keys, -1)[0], 0)
  near(sampleTrack(keys, 2)[0], 3)
  const e = 1e-4
  near((sampleTrack(keys, 0.5 + e)[0] - sampleTrack(keys, 0.5 - e)[0]) / (2 * e), 0, 1e-2, 'zero speed at a stop key')
  const pass = [{ u: 0, v: [0] }, { u: 0.5, v: [1] }, { u: 1, v: [2] }]
  near((sampleTrack(pass, 0.5 + e)[0] - sampleTrack(pass, 0.5 - e)[0]) / (2 * e), 2, 1e-2, 'keeps moving through a pass key')
}

// Reload choreography.
{
  const D = 1.25
  const at = (u: number, empty = true) => reloadFrame(u, empty, D)
  // Starts and ends on the support grip with the gun in its stance.
  for (const u of [0, 1]) {
    const f = at(u)
    assert.equal(f.stance, 0)
    f.left.forEach((v, i) => near(v, SUPPORT[i], 1e-9, `left hand on support at u=${u}`))
    for (const v of Object.values(f.gun)) near(v, 0, 1e-9)
    assert.equal(f.holdMag, 0)
  }
  assert.equal(at(0.5).stance, 1, 'fully turned in mid-reload')
  // Old magazine: seated until the release, then falls and keeps falling.
  assert.ok(at(RELOAD.release - 0.01).drop < 0)
  let prevAlong = -1
  for (let u = RELOAD.release; u <= 1; u += 0.02) {
    const d = magDrop(at(u).drop)
    assert.ok(d.along > prevAlong, 'falls monotonically')
    prevAlong = d.along
  }
  assert.ok(magDrop(at(RELOAD.pouch).drop).along > 0.15, 'clear of the frame before the fresh one comes up')
  // Fresh magazine: comes from below, seated exactly at the seat beat and stays.
  assert.equal(at(RELOAD.pouch - 0.01).mag, null)
  const low = at(RELOAD.pouch).mag!
  assert.ok(low.y < -0.2, 'fetched from off-screen below')
  for (const u of [RELOAD.seat, 0.7, 1]) for (const v of Object.values(at(u).mag!)) near(v, 0, 1e-9)
  // The hand carries it, then lets go.
  assert.ok(at(0.4).holdMag > 0.99)
  assert.ok(at(0.62).holdMag < 1e-9)
  // Pouch is well below the frame: the support hand leaves the screen.
  assert.ok(at(RELOAD.pouch).left[1] < -0.3)
  // Slide: empty reload stays locked until the rack, then slams home; both end in battery.
  assert.equal(at(0.3, true).slide, WEAPON.slideLock)
  assert.equal(at(0.3, false).slide, 0)
  assert.ok(at(RELOAD.rack).slide > 1, 'drawn fully to the rear')
  assert.ok(at(RELOAD.rack + WEAPON.slideHome / D + 0.01).slide < 1e-6, 'slammed home')
  assert.equal(at(1).slide, 0)
  // Release button pressed just before the mag falls.
  assert.ok(at(0.09).release > 0.5)
  assert.equal(at(0.3).release, 0)
  // Beats in order.
  assert.deepEqual(reloadEvents(0, 1, true), ['release', 'pouch', 'seat', 'grab', 'rack', 'ready'])
  assert.deepEqual(reloadEvents(0.5, 0.6, true), ['seat'])
  // Smooth: no frame-to-frame jump in the hand (excluding the off-screen pouch swap).
  let prev = at(0).left
  for (let u = 0.004; u <= 1; u += 0.004) {
    const f = at(u)
    if (f.holdMag > 0 && f.holdMag < 1) { prev = f.left; continue }
    const jump = Math.hypot(f.left[0] - prev[0], f.left[1] - prev[1], f.left[2] - prev[2])
    // 0.025 m per 5 ms: under 5 m/s, a fast but human hand.
    assert.ok(jump < 0.025, `hand jumps ${jump.toFixed(3)} m at u=${u.toFixed(3)}`)
    prev = f.left
  }
  // Grip axis points down and back.
  const g = gripAxis()
  assert.ok(g.y < -0.9 && g.z > 0)
  near(Math.hypot(g.x, g.y, g.z), 1)
  assert.ok(GRIP.length > 0.09)
}

// With rounds left, the hand returns below the slide. The catch and seat
// match the camera and foley even on a frame that crosses several beats.
{
  const at = (u: number) => reloadFrame(u, false, 1.25)
  assert.equal(TACTICAL.release, BEAT.catch)
  assert.equal(TACTICAL.seat, BEAT.seat)
  for (const [u, cue] of [[TACTICAL.release, 'release'], [TACTICAL.seat, 'seat']] as const) {
    assert.deepEqual(reloadCues(u - 0.001, u, false), [cue])
    assert.deepEqual(reloadEvents(u - 0.001, u, false), [cue])
  }
  assert.ok(at(TACTICAL.release - 0.001).drop < 0)
  assert.equal(at(TACTICAL.release).drop, 0)
  assert.equal(at(TACTICAL.release).release, 1)
  assert.ok(magDrop(at(TACTICAL.pouch).drop).along > GRIP.length)
  assert.ok(at(TACTICAL.align).mag!.y < 0)
  assert.deepEqual(at(TACTICAL.seat).mag, pose())
  assert.equal(at(TACTICAL.seat).holdMag, 1)
  assert.deepEqual(at(TACTICAL.regrip).left, SUPPORT)
  assert.deepEqual(at(1).gun, pose())
  assert.equal(at(1).stance, 0)
  for (let i = 0; i <= 250; i++) {
    const f = at(i / 250)
    assert.equal(f.slide, 0)
    assert.ok(f.left[1] < 0)
  }
  assert.deepEqual(reloadEvents(0, 1, false), ['release', 'pouch', 'seat', 'ready'])
}

for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const w = weapon({ ammo: 5 })
  const animator = new WeaponAnimator(7)
  const events: string[] = []
  startReload(w)
  while (w.reloadRemaining > 0) {
    tickWeapon(w, dt)
    const f = animator.update(dt, input(w))
    events.push(...f.events)
    assert.equal(f.slide, 0)
    assert.equal(f.shotId, 0)
    if (f.reloading) assert.equal(pressTrigger(w), 'none')
  }
  assert.deepEqual(events, ['release', 'pouch', 'seat', 'ready'])
  assert.equal(w.ammo, w.capacity)
  assert.equal(pressTrigger(w), 'shot')
}

// Standalone weapon rules mirror the host.
{
  const w = weapon({ ammo: 1 })
  assert.equal(pressTrigger(w), 'shot')
  assert.equal(w.ammo, 0)
  assert.equal(pressTrigger(w), 'none', 'cooldown')
  tickWeapon(w, 0.2)
  assert.equal(pressTrigger(w), 'reload', 'dry trigger reloads')
  assert.equal(startReload(w), false, 'already reloading')
  tickWeapon(w, 1.3)
  assert.equal(w.ammo, 12)
  assert.equal(startReload(w), false, 'full')
}

// The whole animator against a simulated host.
{
  const w = weapon()
  const a = new WeaponAnimator(7)
  const step = (dt: number, patch: Partial<WeaponInput> = {}) => { tickWeapon(w, dt); return a.update(dt, input(w, patch)) }
  let f = step(1 / 60)
  const rest = { ...f.gun }
  // A shot detected from the counter: flash, slide, raise, recoil.
  pressTrigger(w)
  f = step(1 / 60)
  assert.deepEqual(f.events, ['shot'])
  assert.equal(f.shotId, 1)
  assert.ok(f.flash > 0.5 && f.slide > 0.5)
  for (let i = 0; i < 12; i++) f = step(1 / 60)
  assert.ok(f.gun.y > rest.y + 0.01, 'arms punch up while shooting')
  assert.equal(f.flash, 0)
  // Relaxes back to the low hold.
  for (let i = 0; i < 180; i++) f = step(1 / 60)
  near(f.gun.y, rest.y, 0.004, 'back down low')
  // Empty the magazine: slide locks open.
  while (w.ammo) { pressTrigger(w); for (let i = 0; i < 10; i++) f = step(1 / 60) }
  for (let i = 0; i < 10; i++) f = step(1 / 60)
  near(f.slide, WEAPON.slideLock, 1e-9)
  // Dry press starts the reload; the animation ends exactly when the ammo comes back.
  pressTrigger(w)
  const events: string[] = []
  let sawDrop = false, sawMag = false
  while (w.reloadRemaining > 0) {
    f = step(1 / 60)
    events.push(...f.events)
    assert.ok(f.reloading || w.reloadRemaining === 0)
    sawDrop ||= f.drop > 0
    sawMag ||= f.mag !== null
  }
  assert.equal(w.ammo, 12)
  assert.ok(sawDrop && sawMag)
  assert.deepEqual(events, ['release', 'pouch', 'seat', 'grab', 'rack', 'ready'])
  assert.equal(f.reloading, false)
  near(f.slide, 0, 1e-9, 'slide closed on a fresh magazine')
  // Sprinting lowers the gun; the reduced-motion option calms the walk.
  for (let i = 0; i < 120; i++) f = step(1 / 60, { speed: 3.6, stride: i * 0.06 })
  assert.ok(f.gun.pitch < -0.3, 'muzzle down at a run')
  const swing = (reducedMotion: boolean) => {
    const b = new WeaponAnimator(3)
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < 240; i++) {
      const g = b.update(1 / 60, input(weapon(), { speed: 1.85, stride: i * 1.85 / 60, reducedMotion })).gun
      if (i > 60) { lo = Math.min(lo, g.x); hi = Math.max(hi, g.x) }
    }
    return hi - lo
  }
  assert.ok(swing(true) < swing(false) * 0.5)
  // Without the chest camera the standalone pistol keeps its inertial sway.
  const c = new WeaponAnimator(1)
  const base = c.update(1 / 60, input(weapon())).gun.x
  let x = 0
  for (let i = 1; i <= 10; i++) x = c.update(1 / 60, input(weapon(), { yaw: i * 0.05 })).gun.x
  assert.ok(x > base + 0.002, 'turning left leaves the gun trailing to the right')
  for (let i = 0; i < 120; i++) x = c.update(1 / 60, input(weapon(), { yaw: 0.5 })).gun.x
  near(x, base, 0.003)
}

// Deterministic randomness.
{
  const a = rng(5), b = rng(5)
  for (let i = 0; i < 10; i++) {
    const v = a()
    assert.equal(v, b())
    assert.ok(v >= 0 && v < 1)
  }
}

console.log('bodycam weapon: ok')
