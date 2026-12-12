// Realism stage 15 (A3-A6): what a living body does on top of its animation clip.
//   A3 legs: standing, the weight shifts slowly from one leg to the other (the hips drop on one side, the feet stay).
//   A4 body: the chest leans into speeding up (back when stopping), banks into turns; breath follows effort.
//   A5 head: the head and neck turn toward where the person looks (within what a neck can do), eased.
//   A6 arms: hanging arms rest in against the body (the clips hold them out from the hips, a little A-pose).
// Call `posture` once a frame after `body.update` (and before hands / feet, which work from the result).
// State per body lives in a WeakMap, like gait.ts.
import * as THREE from 'three'
import type { Body } from './body.ts'
import { breathe, twoBone } from './gait.ts'

export const POSTURE = {
  /** A3: weight shift: hip drop (rad) and how long one shift takes, there and back (s). */
  sway: { tilt: 0.035, period: 9 },
  /** A4: lean forward per m/s² of speeding up (rad), most lean, steady lean per m/s of speed, bank per (rad/s × m/s). */
  lean: { accel: 0.045, max: 0.2, perSpeed: 0.008, bank: 0.035, bankMax: 0.16, rate: 5 },
  /** A4: breath: how fast effort builds above `from` m/s, how slowly it goes (per s), deepest breath (× normal). */
  breath: { from: 3, build: 0.35, recover: 0.08, deep: 2.6 },
  /** A5: most turn of the head left / right and up / down (rad); the neck's share; easing (per s). */
  look: { yawMax: 1.05, pitchMax: 0.45, neck: 0.4, rate: 6 },
  /** A6: hanging arms in toward the body (rad on the upper arm), fading out with speed. */
  arms: { rest: 0.17, fadeBy: 3 },
}

export interface PostureIn {
  /** Ground speed (m/s). */
  speed: number
  /** Which way the body faces (radians about y, model forward +z). */
  yaw: number
  /** A point to look at (world), or a direction (world, unit) with `lookDir`; null = straight ahead. */
  look?: THREE.Vector3 | null
  lookDir?: boolean
  /** Arms hang free (not holding a gun, not swinging). */
  armsFree?: boolean
  /** 0..1: how much of all this to do (0 = leave the clip alone). */
  w?: number
}

interface St { speed: number; accel: number; yaw: number | null; lean: number; bank: number; effort: number; t: number; lookY: number; lookP: number; arms: number }
const states = new WeakMap<Body, St>()

const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _hp = new THREE.Vector3()
const _fl = new THREE.Vector3(), _fr = new THREE.Vector3(), _ql = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _pole = new THREE.Vector3(), _pq = new THREE.Quaternion()

/** Put a foot's world rotation back after the leg was re-aimed (the sole stays flat). */
function keepFoot(b: Body, name: string, q: THREE.Quaternion): void {
  const f = b.bone(name)
  if (!f || !f.parent) return
  f.parent.getWorldQuaternion(_pq)
  f.quaternion.copy(_pq.invert().multiply(q))
  f.updateMatrixWorld(true)
}

export function posture(b: Body, dt: number, o: PostureIn): void {
  let s = states.get(b)
  if (!s) { s = { speed: o.speed, accel: 0, yaw: null, lean: 0, bank: 0, effort: 0, t: Math.random() * 20, lookY: 0, lookP: 0, arms: 0 }; states.set(b, s) }
  const w = o.w ?? 1
  if (dt <= 0) return
  s.t += dt
  const P = POSTURE
  // the body's own frame: forward and the lean axis (up x forward: turning about it leans the chest forward)
  _f.set(Math.sin(o.yaw), 0, Math.cos(o.yaw))
  _r.crossVectors(_up, _f)
  // ---- A4: speeding up / slowing down, turning
  const a = (o.speed - s.speed) / dt
  s.speed = o.speed
  s.accel += (a - s.accel) * Math.min(1, dt * 4)
  let turn = 0
  if (s.yaw !== null) { turn = o.yaw - s.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / dt }
  s.yaw = o.yaw
  const leanWant = THREE.MathUtils.clamp(s.accel * P.lean.accel + o.speed * P.lean.perSpeed, -P.lean.max, P.lean.max)
  const bankWant = THREE.MathUtils.clamp(turn * o.speed * P.lean.bank, -P.lean.bankMax, P.lean.bankMax)
  const k = Math.min(1, dt * P.lean.rate)
  s.lean += (leanWant - s.lean) * k
  s.bank += (bankWant - s.bank) * k
  // ---- A3: standing, the weight goes from one leg to the other (hips drop on the free leg's side, feet stay put)
  const still = THREE.MathUtils.clamp(1 - o.speed / 0.4, 0, 1) * w
  if (still > 0.01) {
    const fl = b.bone('foot_l'), fr = b.bone('foot_r'), pelvis = b.bone('pelvis')
    if (fl && fr && pelvis) {
      fl.getWorldPosition(_fl); fr.getWorldPosition(_fr)
      fl.getWorldQuaternion(_ql); fr.getWorldQuaternion(_qr)
      const shift = Math.sin((s.t / P.sway.period) * Math.PI * 2) * P.sway.tilt * still
      b.twist('pelvis', _f, shift)
      b.twist('spine_01', _f, -shift * 1.2) // the back straightens the chest up again over the hips
      _pole.copy(_f)
      twoBone(b, 'thigh_l', 'calf_l', 'foot_l', _fl, _pole)
      twoBone(b, 'thigh_r', 'calf_r', 'foot_r', _fr, _pole)
      keepFoot(b, 'foot_l', _ql)
      keepFoot(b, 'foot_r', _qr)
    }
  }
  // lean and bank on the chest (the legs keep the clip's stride)
  if (Math.abs(s.lean) > 1e-3) { b.twist('spine_01', _r, s.lean * 0.5 * w); b.twist('spine_02', _r, s.lean * 0.5 * w) }
  if (Math.abs(s.bank) > 1e-3) { b.twist('spine_01', _f, -s.bank * 0.6 * w); b.twist('spine_02', _f, -s.bank * 0.4 * w) }
  // ---- A4: breath follows effort (a sprint leaves you breathing hard for a while)
  if (o.speed > P.breath.from) s.effort = Math.min(1, s.effort + dt * P.breath.build * (o.speed / P.breath.from))
  else s.effort = Math.max(0, s.effort - dt * P.breath.recover)
  breathe(b, dt * (1 + s.effort * 1.4), (1 + s.effort * (P.breath.deep - 1)) * (o.speed > 2 ? 0.5 : 1))
  // ---- A5: the head turns to look
  let wantY = 0, wantP = 0
  const head = b.bone('Head')
  if (o.look && head) {
    if (o.lookDir) _d.copy(o.look)
    else _d.copy(o.look).sub(head.getWorldPosition(_hp))
    const flat = Math.hypot(_d.x, _d.z)
    if (flat > 1e-4 || Math.abs(_d.y) > 1e-4) {
      wantY = Math.atan2(_d.x, _d.z) - o.yaw
      wantY = Math.atan2(Math.sin(wantY), Math.cos(wantY))
      // behind the shoulder: don't wrench the neck round, face front again
      if (Math.abs(wantY) > P.look.yawMax * 1.6) wantY = 0
      wantY = THREE.MathUtils.clamp(wantY, -P.look.yawMax, P.look.yawMax)
      wantP = THREE.MathUtils.clamp(Math.atan2(_d.y, Math.max(flat, 1e-4)), -P.look.pitchMax, P.look.pitchMax)
    }
  }
  const lk = Math.min(1, dt * P.look.rate)
  s.lookY += (wantY - s.lookY) * lk
  s.lookP += (wantP - s.lookP) * lk
  if (Math.abs(s.lookY) > 1e-3 || Math.abs(s.lookP) > 1e-3) {
    // the neck takes its share first, the head the rest; pitch about the (turned) side axis: down is +lean
    for (const [bone, share] of [['neck_01', P.look.neck], ['Head', 1 - P.look.neck]] as const) {
      b.twist(bone, _up, s.lookY * share * w)
      _d.copy(_r).applyAxisAngle(_up, s.lookY)
      b.twist(bone, _d, -s.lookP * share * w)
    }
  }
  // ---- A6: hanging arms rest in against the body
  const armsWant = o.armsFree === false ? 0 : P.arms.rest * THREE.MathUtils.clamp(1 - o.speed / P.arms.fadeBy, 0, 1)
  s.arms += (armsWant - s.arms) * Math.min(1, dt * 4)
  if (s.arms > 1e-3) { b.twist('upperarm_l', _f, -s.arms * w); b.twist('upperarm_r', _f, s.arms * w) }
}
