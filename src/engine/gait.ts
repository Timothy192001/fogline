// Shared movement feel for everyone on the line: the player (third.ts), the squad and the zombies.
// Elemental Bastions' locomotion rules, cut down to what these clips need: the clip's stride is matched
// to the real ground speed (no sliding feet), switches within the walk / jog / sprint family keep the
// stride phase (no skipped step), standing turns are stepped instead of spun on the spot, and anyone
// standing breathes. State per body lives in a WeakMap, so callers need no new fields.
import * as THREE from 'three'
import type { Body } from './body.ts'

/**
 * Movement events other files can listen to (the Sound chat's soundscape.ts sets these): a zombie
 * tripping, and a dragged foot scuffing the ground. `at` is world space, `k` 0..1 how hard.
 * Only sent for bodies near the camera.
 */
export const GAITFX: {
  onTrip?: (b: Body, at: THREE.Vector3, k: number) => void
  onScuff?: (b: Body, at: THREE.Vector3, k: number) => void
} = {}

export const GAIT = {
  /** Ground speed of each clip at timeScale 1 (m/s), measured from the UAL clips' root travel. */
  walk: 1.45,
  jog: 3.4,
  sprint: 5.6,
  /** Realism Stage 10: UAL2 Zombie_Walk_Fwd_Loop (measured by foot travel against Walk_Loop: ~3% faster). */
  zwalk: 1.5,
  /** Turning faster than this while standing (rad/s) steps the feet round. */
  stepTurn: 0.6,
  /** Step-turn clip speed, and how long the steps go on after the turn slows (s). */
  stepSpeed: 0.75,
  stepHold: 0.25,
  /** Breathing: period (s) and the chest's swing (radians on spine_03). */
  breath: 4.2,
  breathAmp: 0.022,
}

/** Clips that share one stride clock. */
const LOCO = new Set(['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Zombie_Walk_Fwd_Loop'])

/** Cross-fade to a loop; within the walk / jog / sprint family the stride phase carries over. */
export function playStride(b: Body, clip: string, fade: number, speed: number): void {
  const prev = b.current
  const pa = prev !== clip && LOCO.has(prev) && LOCO.has(clip) ? b.action(prev) : null
  const phase = pa ? pa.time / pa.getClip().duration : -1
  b.play(clip, fade, speed)
  if (phase >= 0) {
    const a = b.action(clip)
    if (a) a.time = (((phase % 1) + 1) % 1) * a.getClip().duration
  }
}

/** The clip and its speed for walking at `speed` m/s (null when standing). */
export function strideFor(speed: number, sprint = speed > 4.2): { clip: string; ts: number } | null {
  if (speed < 0.15) return null
  if (sprint) return { clip: 'Sprint_Loop', ts: speed / GAIT.sprint }
  if (speed > 2.4) return { clip: 'Jog_Fwd_Loop', ts: speed / GAIT.jog }
  return { clip: 'Walk_Loop', ts: Math.max(0.35, speed / GAIT.walk) }
}

interface GaitState {
  clock: number
  phase: number
  yaw: number | null
  stepT: number
}
const states = new WeakMap<Body, GaitState>()
function state(b: Body): GaitState {
  let s = states.get(b)
  if (!s) {
    s = { clock: 0, phase: Math.random() * 10, yaw: null, stepT: 0 }
    states.set(b, s)
  }
  return s
}

const breathPose = new THREE.Quaternion()
const chestAxis = new THREE.Vector3(1, 0, 0)

/** Chest breathing on top of whatever the mixer posed (call after `body.update`). `k` 0..1 scales it. */
export function breathe(b: Body, dt: number, k = 1): void {
  const s = state(b)
  s.clock += dt
  const spine = b.bone('spine_03')
  if (!spine || k <= 0) return
  // Constant clip tracks and paused mixers do not rewrite the spine.
  // Register breathing as a temporary bend so Body restores it next frame.
  const angle = -Math.sin(((s.clock + s.phase) * Math.PI * 2) / GAIT.breath) * GAIT.breathAmp * k
  b.setLocal(spine, breathPose.setFromAxisAngle(chestAxis, angle).premultiply(spine.quaternion))
  spine.updateMatrixWorld(true)
}

/**
 * A rifleman standing at the parapet (squad.ts): idle loop, steps round when the body turns to a new
 * aim, breathes. Call after `body.update` with the body's current yaw; the clip change shows next frame.
 */
export function standGait(b: Body, yaw: number, dt: number): void {
  const s = state(b)
  let rate = 0
  if (s.yaw !== null && dt > 0) {
    rate = yaw - s.yaw
    rate = Math.atan2(Math.sin(rate), Math.cos(rate)) / dt
  }
  s.yaw = yaw
  s.stepT = Math.abs(rate) > GAIT.stepTurn ? GAIT.stepHold : s.stepT - dt
  if (s.stepT > 0) playStride(b, 'Walk_Loop', 0.2, GAIT.stepSpeed)
  else b.play('Idle_Loop', 0.35)
  breathe(b, dt, s.stepT > 0 ? 0.4 : 1)
}

/**
 * A zombie on its feet (zombie.ts): the clip's stride follows how fast it really moves (slowed by wire,
 * crowding, mid-swing), with runners on the jog clip at their speed rather than an over-fast sprint.
 * Call before `body.update`; leaves swings and crawling to the caller.
 */
export function walkGait(b: Body, speed: number, lurch = false): void {
  const g = strideFor(speed, false)
  // Realism Stage 10: `lurch` = the UAL2 zombie walk (hunched, one foot dragging) and its swaying idle
  if (lurch && (!g || g.clip === 'Walk_Loop') && b.action('Zombie_Walk_Fwd_Loop')) {
    if (!g) b.play('Zombie_Idle_Loop', 0.35)
    else playStride(b, 'Zombie_Walk_Fwd_Loop', 0.3, THREE.MathUtils.clamp(speed / GAIT.zwalk, 0.3, 1.3))
    return
  }
  if (!g) {
    // shuffling on the spot: the walk barely turning over, so it never freezes stiff
    playStride(b, 'Walk_Loop', 0.3, 0.3)
    return
  }
  playStride(b, g.clip, 0.3, THREE.MathUtils.clamp(g.ts, 0.3, 1.3))
}

const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _d = new THREE.Vector3()
const _p = new THREE.Vector3(), _m = new THREE.Vector3()

/**
 * Two-bone reach: turn `a` (shoulder / hip) and `m` (elbow / knee) so the end bone `e` (hand / foot) lands
 * on `target`, bending toward `pole`. Law of cosines; the end bone keeps its own rotation.
 */
export function twoBone(b: Body, a: string, m: string, e: string, target: THREE.Vector3, pole: THREE.Vector3): void {
  const A = b.bone(a), M = b.bone(m), E = b.bone(e)
  if (!A || !M || !E) return
  A.getWorldPosition(_s)
  M.getWorldPosition(_e)
  E.getWorldPosition(_h)
  const l1 = _s.distanceTo(_e), l2 = _e.distanceTo(_h)
  _d.copy(target).sub(_s)
  const d = THREE.MathUtils.clamp(_d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
  _d.normalize()
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize()
  const mid = _m.copy(_s).addScaledVector(_d, x).addScaledVector(_p, h)
  b.aim(a, m, _e.copy(mid).sub(_s), 1)
  M.getWorldPosition(_e)
  b.aim(m, e, _h.copy(_s).addScaledVector(_d, d).sub(_e), 1)
}

export const FEET = {
  /** Largest hip drop (m) to let the lower foot reach down (a step edge, a slope). */
  maxDrop: 0.32,
  /** How fast the hips follow (per second). */
  hipRate: 10,
  /** Ground differences smaller than this (m) are left to the clip. */
  minOff: 0.015,
}

const _fl = new THREE.Vector3(), _fr = new THREE.Vector3(), _pole = new THREE.Vector3()
const hips = new WeakMap<Body, { hip: number }>()

/**
 * Feet on the ground (Elemental's plantFeet, cut down). Each foot keeps the clip's lift above the sole
 * plane but is put on the ground under it (a step edge, a slope); the hips drop when the lower foot can't
 * reach, and a crouch (`baseY` below 0) bends the knees instead of sinking the feet into the floor. Call
 * after the clip and leans are applied. `rootY` is the ground the body stands on; `w` 0..1 fades the foot
 * targets (0 in the air or on a ladder).
 */
export function plantFeet(b: Body, ground: (x: number, z: number) => number, rootY: number, baseY: number, w: number, dt: number): void {
  let st = hips.get(b)
  if (!st) { st = { hip: 0 }; hips.set(b, st) }
  const fl = b.bone('foot_l'), fr = b.bone('foot_r')
  if (!fl || !fr) return
  const model = b.c.model
  // the clip's feet with the body at its plain height: their lift above the sole plane
  model.position.y = 0
  model.updateMatrixWorld(true)
  fl.getWorldPosition(_fl)
  fr.getWorldPosition(_fr)
  // a drop or rise bigger than the hips can take is a ledge or a wall: that foot stays on the body's level
  const level = (g: number) => (Math.abs(g - rootY) > FEET.maxDrop ? rootY : g)
  const gl = level(ground(_fl.x, _fl.z)), gr = level(ground(_fr.x, _fr.z))
  const want = THREE.MathUtils.clamp(Math.min(gl - rootY, gr - rootY, 0) * w, -FEET.maxDrop, 0)
  st.hip += (want - st.hip) * Math.min(1, dt * FEET.hipRate)
  const drop = baseY + st.hip
  model.position.y = drop
  model.updateMatrixWorld(true)
  if (w <= 0) return
  // knees bend forward, the way the body faces
  _pole.set(0, 0, 1).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
  // each foot's target: its lift above the ground under it (blended by w); skip if the clip already has it
  const tl = _fl.clone(), tr = _fr.clone()
  tl.y += ((gl - rootY) * w)
  tr.y += ((gr - rootY) * w)
  if (Math.abs(tl.y - (_fl.y + drop)) > FEET.minOff) twoBone(b, 'thigh_l', 'calf_l', 'foot_l', tl, _pole)
  if (Math.abs(tr.y - (_fr.y + drop)) > FEET.minOff) twoBone(b, 'thigh_r', 'calf_r', 'foot_r', tr, _pole)
  footToGround(b, ground, w)
}

/** Realism stage 15 (A2): soles. Toe tip above this over the ground (m) is left alone; most toe bend (rad); most ankle tilt (rad). */
export const SOLE = { toeClear: 0.012, toeMax: 0.75, tiltMax: 0.35, plantedBelow: 0.06 }
const _sh = new THREE.Vector3(), _t = new THREE.Vector3(), _tip = new THREE.Vector3(), _sax = new THREE.Vector3(), _fq = new THREE.Quaternion()
const _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion()

/** Turn a bone about a world axis by `angle` (keeps its parent's frame). */
function turnWorld(bone: THREE.Bone, axis: THREE.Vector3, angle: number): void {
  if (!bone.parent) return
  bone.getWorldQuaternion(_wq).premultiply(_fq.setFromAxisAngle(axis, angle))
  bone.parent.getWorldQuaternion(_pq)
  bone.quaternion.copy(_pq.invert().multiply(_wq))
  bone.updateMatrixWorld(true)
}

/**
 * Realism stage 15 (A2, feet and toes): after the legs are placed, each planted foot's sole follows the ground
 * under it (the ankle tilts to a slope, heel to toe), and the toes bend up at the ball of the foot where the clip
 * (or the slope) would push them into the ground: a shoe rolls over its toes instead of sinking like a plank.
 * `w` 0..1 fades it (0 in the air). Call after the legs have their final pose.
 */
export function footToGround(b: Body, ground: (x: number, z: number) => number, w = 1): void {
  if (w <= 0) return
  for (const s of ['l', 'r'] as const) {
    const foot = b.bone(`foot_${s}`), ball = b.bone(`ball_${s}`), tipB = b.bone(`ball_leaf_${s}`)
    if (!foot || !ball) continue
    foot.getWorldPosition(_sh)
    ball.getWorldPosition(_t)
    // across the foot (the axis the ankle and toes bend about): up x forward
    _sax.set(_t.x - _sh.x, 0, _t.z - _sh.z)
    const len = _sax.length()
    if (len < 1e-3) continue
    _sax.divideScalar(len)
    _sax.set(_sax.z, 0, -_sax.x)
    const gh = ground(_sh.x, _sh.z), gt = ground(_t.x, _t.z)
    // ankle: only a foot that is down (heel near its ground) takes the slope, so a swinging foot keeps the clip's
    if (_sh.y - gh < 0.085 + SOLE.plantedBelow) {
      const want = Math.atan2(gt - gh, len) // the ground's slope along the foot
      const tilt = THREE.MathUtils.clamp(want, -SOLE.tiltMax, SOLE.tiltMax) * w
      // positive slope (toe higher): turn the toes up, about the across axis
      if (Math.abs(tilt) > 0.01) turnWorld(foot, _sax, -tilt)
    }
    // toes: where the toe tip ends up below the ground, bend at the ball until it rests on it
    if (!tipB) continue
    ball.getWorldPosition(_t)
    tipB.getWorldPosition(_tip)
    const under = ground(_tip.x, _tip.z) + SOLE.toeClear - _tip.y
    if (under <= 0) continue
    const reach = Math.max(0.03, _tip.distanceTo(_t))
    const bend = Math.min(SOLE.toeMax, Math.asin(Math.min(1, under / reach))) * w
    turnWorld(ball, _sax, -bend)
  }
}

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const
const _a = new THREE.Vector3(), _b = new THREE.Vector3()
/** Curl per joint (radians at amount 1), knuckle to tip. */
export const GRIP = { curl: [0.95, 1.15, 0.75], thumb: [0.25, 0.45, 0.35], trigger: 0.55, sign: { l: 1, r: 1 } }

/**
 * Close a hand round a grip (a rifle's stock or fore-end, a ladder rung): each finger joint turns about the
 * line across the knuckles. `trigger` leaves the right index finger straighter (along the trigger guard).
 */
export function grip(b: Body, side: 'l' | 'r', amount = 1, trigger = false): void {
  const i1 = b.bone(`index_01_${side}`), p1 = b.bone(`pinky_01_${side}`)
  if (!i1 || !p1 || amount <= 0) return
  // across the knuckles, pinky to index (the same way for every finger of this hand)
  const axis = i1.getWorldPosition(_a).sub(p1.getWorldPosition(_b)).normalize().multiplyScalar(GRIP.sign[side])
  for (const f of FINGERS) {
    const k = f === 'index' && trigger ? GRIP.trigger : 1
    for (let j = 0; j < 3; j++) b.twist(`${f}_0${j + 1}_${side}`, axis, GRIP.curl[j] * amount * k)
  }
  for (let j = 0; j < 3; j++) b.twist(`thumb_0${j + 1}_${side}`, axis, GRIP.thumb[j] * amount)
}

// ---------------------------------------------------------------- corpses
/** Dead bodies lying over a drop (off the fire step into the trench) tip down onto the lower ground. */
export const CORPSE = { maxTilt: 1.0, rate: 2.5, lie: 0.12, minReach: 0.8 }
type CorpseState = { tilt: number; at: number; baseP: THREE.Vector3; baseQ: THREE.Quaternion; wroteP: THREE.Vector3; wroteQ: THREE.Quaternion }
const _corpse = new WeakMap<Body, CorpseState>()
const _pv = new THREE.Vector3(), _hd = new THREE.Vector3(), _ch = new THREE.Vector3(), _pl = new THREE.Vector3(), _ax = new THREE.Vector3()
const _cq = new THREE.Quaternion()
/**
 * Call each frame for a dead body, after its clip has updated. The death fall lies the body flat at the
 * height it died at, so a man shot on the fire step ended up stretched out in mid-air over the trench.
 * This rotates the whole skeleton about the feet (which stay on the step) until the head and chest
 * rest on the ground below, eased so he slides down. Works on the hip bone, which the clip resets each
 * frame, so nothing is left over when the body is reused (a reinforcement, a pooled zombie).
 */
export function settleCorpse(b: Body, ground: (x: number, z: number) => number, dt: number): void {
  const c = b.c
  const pelvis = c.bones.get('pelvis'), head = c.bones.get('Head'), chest = c.bones.get('spine_03')
  const fl = c.bones.get('foot_l'), fr = c.bones.get('foot_r')
  if (!pelvis || !head || !chest || !fl || !fr || !pelvis.parent) return
  const now = performance.now()
  let st = _corpse.get(b)
  if (!st || now - st.at > 500) { // a new death
    st = { tilt: 0, at: now, baseP: new THREE.Vector3(), baseQ: new THREE.Quaternion(), wroteP: new THREE.Vector3(NaN), wroteQ: new THREE.Quaternion() }
    _corpse.set(b, st)
  }
  st.at = now
  // once a death clip has finished the mixer stops writing the hip, so last frame's tilt would still be on
  // it and be tilted again: put the untilted pose back first
  if (pelvis.position.equals(st.wroteP) && pelvis.quaternion.equals(st.wroteQ)) { pelvis.position.copy(st.baseP); pelvis.quaternion.copy(st.baseQ) }
  st.baseP.copy(pelvis.position); st.baseQ.copy(pelvis.quaternion)
  c.model.updateMatrixWorld(true)
  const pivot = fl.getWorldPosition(_pv).add(fr.getWorldPosition(_pl)).multiplyScalar(0.5)
  head.getWorldPosition(_hd)
  chest.getWorldPosition(_ch)
  // how far each must come down, over how far it is from the feet
  let want = 0
  for (const p of [_hd, _ch]) {
    const L = Math.hypot(p.x - pivot.x, p.z - pivot.z)
    if (L < 0.3) continue
    const gap = p.y - ground(p.x, p.z) - CORPSE.lie
    if (gap > 0) want = Math.max(want, Math.atan2(gap, L))
  }
  if (Math.hypot(_hd.x - pivot.x, _hd.z - pivot.z) < CORPSE.minReach) want = 0 // still falling
  st.tilt += (Math.min(want, CORPSE.maxTilt) - st.tilt) * Math.min(1, dt * CORPSE.rate)
  if (st.tilt < 1e-3) { st.wroteP.set(NaN, 0, 0); return }
  // rotate about the feet: axis across the body, so the head end goes down
  _ax.set(_hd.x - pivot.x, 0, _hd.z - pivot.z).normalize()
  _ax.set(_ax.z, 0, -_ax.x) // UP x dir
  _cq.setFromAxisAngle(_ax, st.tilt)
  const p = pelvis.getWorldPosition(_pl)
  const moved = p.clone().sub(pivot).applyQuaternion(_cq).add(pivot)
  b.twist('pelvis', _ax, st.tilt)
  pelvis.position.copy(pelvis.parent.worldToLocal(moved))
  pelvis.updateMatrixWorld(true)
  st.wroteP.copy(pelvis.position); st.wroteQ.copy(pelvis.quaternion)
}
