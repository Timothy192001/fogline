import assert from 'node:assert/strict'
import { CHEST_CAMERA, advanceCamera, cameraPose, fireCamera, startCamera } from './cameraMotion.ts'
import { LEAD, aimLead, leadPistol } from './pistolLead.ts'
import { pistolAction, pistolPose } from './pistolMotion.ts'

const near = (a: number, b: number, e: number, what: string) => assert.ok(Math.abs(a - b) < e, `${what}: ${a} vs ${b}`)
const still = { yaw: 0, pitch: 0, speed: 0, stride: 0 }
const weapon = { ammo: 12, reloadTime: 1.25, reloadRemaining: 0 }
const rest = pistolAction(weapon, Infinity)

/** Turn at a steady rate for a while, then hold. */
function turn(yawRate: number, pitchRate: number, seconds: number, after = 0, fps = 60) {
  let motion = startCamera(still), yaw = 0, pitch = 0
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    yaw += yawRate / fps
    pitch += pitchRate / fps
    motion = advanceCamera(motion, { ...still, yaw, pitch }, 1 / fps)
  }
  for (let i = 0; i < Math.round(after * fps); i++) motion = advanceCamera(motion, { ...still, yaw, pitch }, 1 / fps)
  return motion
}

const held = pistolPose(rest, still, CHEST_CAMERA.fov, 16 / 9, false)

// Nothing moves until the player turns.
assert.deepEqual(leadPistol(held, aimLead(startCamera(still), false), 0, Infinity), held)

// The hands lead both ways, by the same amount, and point at the aim itself.
for (const sign of [-1, 1]) {
  const motion = turn(3 * sign, 0, 0.2), lead = aimLead(motion, false)
  assert.ok(lead.yaw * sign > 0.1 && lead.yaw * sign <= CHEST_CAMERA.maxYawLag)
  near(cameraPose(motion, 0, false).yaw + lead.yaw, motion.yaw.target, 1e-9, 'aim')
  const p = leadPistol(held, lead, 0, Infinity)
  near(p.yaw - held.yaw, lead.yaw, 1e-9, 'bore')
  assert.ok((held.x - p.x) * sign > 20, 'the arms cross the picture toward the turn')
  assert.ok((held.roll - p.roll) * sign > 0.03, 'the hands lean less than the chest')
  near(Math.hypot(p.x, p.y, p.z), Math.hypot(held.x, held.y, held.z), 1e-6, 'reach')

  const up = leadPistol(held, aimLead(turn(0, 2 * sign, 0.2), false), 0, Infinity)
  assert.ok((up.pitch - held.pitch) * sign > 0.04 && (up.y - held.y) * sign > 8)
}

// The chest catches up smoothly, without swinging past.
let before = aimLead(turn(3, 0, 0.2), false).yaw
for (let t = 1 / 60; t < 0.6; t += 1 / 60) {
  const now = aimLead(turn(3, 0, 0.2, t), false).yaw
  assert.ok(now <= before + 1e-9 && now > -1e-6)
  before = now
}
assert.ok(before < 0.001)

// Same at any frame rate.
const lead60 = aimLead(turn(3, 1, 0.2), false)
for (const fps of [30, 144]) {
  // 0.2 s is not a whole number of frames at 144 Hz, but the lag has levelled off.
  const other = aimLead(turn(3, 1, 0.2, 0, fps), false)
  near(other.yaw, lead60.yaw, 0.003, `${fps} fps yaw`)
  near(other.pitch, lead60.pitch, 0.003, `${fps} fps pitch`)
}

// Spinning on past half a turn does not flip it.
near(aimLead(turn(6, 0, 2), false).yaw, aimLead(turn(6, 0, 1), false).yaw, 1e-3, 'steady spin')

// Walking and recoil shake the lens, not the lead.
const walking = turn(3, 0, 0.2)
assert.deepEqual(aimLead(fireCamera({ ...walking, speed: 3.6 }, 1), false), aimLead(walking, false))

// A shot sends the bore back down the lens without moving the arms.
const quick = aimLead(turn(4, 0, 0.2), false)
const free = leadPistol(held, quick, 0, Infinity)
for (const age of [0, 0.05, LEAD.hold]) {
  const p = leadPistol(held, quick, 0, age)
  assert.equal(p.yaw, held.yaw)
  assert.equal(p.x, free.x)
}
const mid = leadPistol(held, quick, 0, (LEAD.hold + LEAD.release) / 2)
assert.ok(mid.yaw > held.yaw && mid.yaw < free.yaw)
assert.deepEqual(leadPistol(held, quick, 0, LEAD.release), free)

// Busy hands lead less. Reduced motion takes most of it away.
assert.ok(held.x - leadPistol(held, quick, 1, Infinity).x < 0.6 * (held.x - free.x))
assert.ok(aimLead(turn(4, 0, 0.2), true).yaw < 0.2 * quick.yaw)

// On any screen the hardest flick keeps the sights and the grip in the picture.
for (const [fov, aspect] of [[83, 16 / 9], [83, 4 / 3], [98, 390 / 844]]) {
  const half = Math.tan(fov * Math.PI / 360), pose = pistolPose(rest, still, fov, aspect, false)
  for (const sign of [-1, 1]) {
    const p = leadPistol(pose, aimLead(turn(14 * sign, 0, 0.2), false), 0, Infinity)
    const muzzle = { x: p.x - 158 * Math.sin(p.yaw), z: p.z - 158 * Math.cos(p.yaw) }
    for (const at of [p, muzzle]) assert.ok(Math.abs(at.x / at.z) < 0.93 * half * aspect, `${aspect} ${sign} ${at.x / at.z}`)
  }
}
