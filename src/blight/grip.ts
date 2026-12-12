// Blighthold hands on grips (Step 34): put a hand on a weapon's grip and close each finger until it touches.
//   placeHand  reaches the arm so the palm sits against the grip, the knuckles running along it (exact wrist turn)
//   closeHand  curls each finger (and the thumb) by a bisection on how far it bends, stopping where the finger
//              first touches the grip's surface, so fingers wrap round thick hafts and thin string alike, with no
//              gap and no sinking in. The finger joint axes come from each body's bind pose (any forge body).
// Third person uses the same calls on the animated body after its clip (34.4); first person on the view arms.
import * as THREE from 'three'
import type { Body } from '../engine/body.ts'
import { reach } from '../engine/hands.ts'
import type { Grip, GripStyle } from './weapons.ts'

// ---- tuning ----
export const GRIP = {
  pad: 0.0085,        // finger bone line to skin (m): contact when the bone line is this far outside the grip
  palmThick: 0.017,   // hand bone line to the palm's skin (m)
  palmAt: 1.0,        // where a fist closes round a grip, from the wrist (0) to the middle knuckle (1)
  steps: 12,          // bisection steps per finger
  /** Per style: per joint share of the bend (knuckle, middle, end), the most bend (rad), and fixed shapes. */
  wrap: { fingers: [1, 1.15, 0.8], max: 1.55, thumb: [0.55, 1, 0.75], thumbMax: 1.3 },
  cradle: { fingers: [0.7, 1, 0.6], max: 1.0, thumb: [0.4, 0.6, 0.4] },
  trigger: { index: [0.45, 0.6, 0.3] },
  hook: { fingers: [0.2, 1.0, 0.9], max: 1.7, pinky: [1.3, 1.4, 0.8], thumb: [0.6, 0.9, 0.6] },
  fist: { fingers: [1.5, 1.75, 1.0], thumb: [0.6, 1.0, 0.8] },
}
// ----------------

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const
type Finger = (typeof FINGERS)[number]
interface Joint { bone: THREE.Bone; rest: THREE.Quaternion; axis: THREE.Vector3 }
interface Side {
  hand: THREE.Bone
  fingers: Record<Finger, Joint[]>
  thumb: Joint[]
  tips: Record<Finger | 'thumb', THREE.Bone | null>
  /** In the hand bone's own space: along the knuckles (pinky -> index), out of the palm, the palm's middle. */
  across: THREE.Vector3; palm: THREE.Vector3; centre: THREE.Vector3
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _w = new THREE.Vector3()

/** Distance from p to the segment a-b. */
export function segDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = _w.copy(b).sub(a), t = THREE.MathUtils.clamp(_v.copy(p).sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq()), 0, 1)
  return _v.copy(a).addScaledVector(ab, t).distanceTo(p)
}

/** Smallest s in [0, max] where touching(s) is true (touching is false below it, true from it); max if never. */
export function firstTouch(touching: (s: number) => boolean, max: number, steps = GRIP.steps): number {
  if (touching(0)) return 0
  if (!touching(max)) return max
  let lo = 0, hi = max
  for (let i = 0; i < steps; i++) { const mid = (lo + hi) / 2; if (touching(mid)) hi = mid; else lo = mid }
  return hi
}

/** The rotation that takes frame (x1, y1) onto frame (x2, y2) (each pair made square first). */
export function frameTurn(x1: THREE.Vector3, y1: THREE.Vector3, x2: THREE.Vector3, y2: THREE.Vector3): THREE.Quaternion {
  const basis = (x: THREE.Vector3, y: THREE.Vector3) => {
    const X = x.clone().normalize(), Y = y.clone().addScaledVector(X, -y.dot(X)).normalize(), Z = new THREE.Vector3().crossVectors(X, Y)
    return new THREE.Matrix4().makeBasis(X, Y, Z)
  }
  const a = basis(x1, y1), b = basis(x2, y2)
  return new THREE.Quaternion().setFromRotationMatrix(b.multiply(a.transpose()))
}

/** The hands of one body, ready for grips. */
export class HandRig {
  readonly sides: Partial<Record<'l' | 'r', Side>> = {}
  readonly b: Body
  constructor(b: Body) {
    this.b = b
    let mesh: THREE.SkinnedMesh | null = null
    b.c.model.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
    if (!mesh) return
    const sk = (mesh as THREE.SkinnedMesh).skeleton, bm = (mesh as THREE.SkinnedMesh).bindMatrix
    const bindWorld = new Map<THREE.Bone, THREE.Matrix4>()
    sk.bones.forEach((bone, i) => bindWorld.set(bone, bm.clone().multiply(sk.boneInverses[i].clone().invert())))
    const worldQ = (bone: THREE.Bone) => { const m = bindWorld.get(bone); return m ? new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(m)) : null }
    const bone = (n: string) => b.c.bones.get(n) ?? null
    const pos = (n: string) => { const x = bone(n), m = x && bindWorld.get(x); return m ? new THREE.Vector3().setFromMatrixPosition(m) : null }
    for (const s of ['l', 'r'] as const) {
      const hand = bone(`hand_${s}`), hp = pos(`hand_${s}`), i1 = pos(`index_01_${s}`), p1 = pos(`pinky_01_${s}`), m1 = pos(`middle_01_${s}`), t1 = pos(`thumb_01_${s}`), t2 = pos(`thumb_02_${s}`)
      if (!hand || !hp || !i1 || !p1 || !m1 || !t1 || !t2) continue
      const across = i1.clone().sub(p1).normalize()
      const palmC = m1.clone().lerp(hp, 0.45)
      const tAxis = new THREE.Vector3().crossVectors(t2.clone().sub(t1).normalize(), palmC.clone().sub(t2)).normalize()
      const joint = (name: string, axisW: THREE.Vector3): Joint | null => {
        const x = bone(name), wq = x && worldQ(x)
        if (!x || !wq || !x.parent) return null
        const pq = (x.parent as THREE.Bone).isBone ? worldQ(x.parent as THREE.Bone) : null
        const rest = pq ? pq.clone().invert().multiply(wq) : x.quaternion.clone()
        return { bone: x, rest, axis: axisW.clone().applyQuaternion(wq.clone().invert()).normalize() }
      }
      const chain = (f: string, axis: THREE.Vector3) => [1, 2, 3].map((j) => joint(`${f}_0${j}_${s}`, axis)).filter((j): j is Joint => !!j)
      const fingers = {} as Record<Finger, Joint[]>
      for (const f of FINGERS) fingers[f] = chain(f, across)
      const tips = {} as Side['tips']
      for (const f of [...FINGERS, 'thumb'] as const) tips[f] = bone(`${f}_04_leaf_${s}`) ?? bone(`${f}_03_${s}`)
      // the hand's own frame, in the hand bone's bind space
      const hinv = bindWorld.get(hand)!.clone().invert()
      const L = (p: THREE.Vector3) => p.clone().applyMatrix4(hinv)
      const acrossL = L(i1).sub(L(p1)).normalize()
      // out of the palm: measured on the live skeleton (curl the middle finger a little and see which way its tip
      // moves, in the hand's own space), so it holds whatever the bones' frames or mirroring
      const mid = fingers.middle, tipB = bone(`middle_04_leaf_${s}`) ?? bone(`middle_03_${s}`)!
      const saved = mid.map((j) => j.bone.quaternion.clone())
      const tipLocal = (k: number) => {
        mid.forEach((j) => j.bone.quaternion.copy(j.rest).multiply(new THREE.Quaternion().setFromAxisAngle(j.axis, k)))
        hand.updateMatrixWorld(true)
        return tipB.getWorldPosition(new THREE.Vector3()).applyMatrix4(hand.matrixWorld.clone().invert())
      }
      const palmL = tipLocal(0.35).sub(tipLocal(0))
      mid.forEach((j, i) => j.bone.quaternion.copy(saved[i])); hand.updateMatrixWorld(true)
      palmL.addScaledVector(acrossL, -palmL.dot(acrossL)).normalize()
      // the palm's middle point, in the hand's local units (bind space scaled like the live bones)
      const unit = 1 / (hand.getWorldScale(new THREE.Vector3()).x || 1)
      const centre = new THREE.Vector3().lerp(L(m1), GRIP.palmAt).addScaledVector(palmL, GRIP.palmThick * unit)
      this.sides[s] = { hand, fingers, thumb: chain('thumb', tAxis), tips, across: acrossL, palm: palmL, centre }
    }
  }

  /** The grip in world space (from the weapon's matrixWorld). */
  static world(g: Grip, weapon: THREE.Object3D): { at: THREE.Vector3; axis: THREE.Vector3; palm: THREE.Vector3; r: number; len: number; style: GripStyle } {
    return { at: g.at.clone().applyMatrix4(weapon.matrixWorld), axis: g.axis.clone().transformDirection(weapon.matrixWorld), palm: g.palm.clone().transformDirection(weapon.matrixWorld), r: g.r, len: g.len, style: g.style }
  }

  /** Where the hand bone goes (world) to hold a grip: its position and world rotation. */
  handTarget(s: 'l' | 'r', g: ReturnType<typeof HandRig.world>): { pos: THREE.Vector3; rot: THREE.Quaternion } | null {
    const side = this.sides[s]
    if (!side) return null
    const rot = frameTurn(side.across, side.palm, g.axis, g.palm)
    const pos = g.at.clone().addScaledVector(g.palm.clone().addScaledVector(g.axis, -g.palm.dot(g.axis)).normalize(), -g.r).sub(side.centre.clone().multiplyScalar(side.hand.getWorldScale(_v).x).applyQuaternion(rot))
    return { pos, rot }
  }

  /** Reach the arm to the grip and turn the wrist so the palm sits on it. pole: which way the elbow bends. */
  placeHand(s: 'l' | 'r', g: ReturnType<typeof HandRig.world>, pole: THREE.Vector3): void {
    const side = this.sides[s], t = this.handTarget(s, g)
    if (!side || !t) return
    for (let i = 0; i < 2; i++) {
      reach(this.b, s, t.pos, pole)
      this.setWorldRot(side.hand, t.rot)
    }
  }

  /** The hand's world rotation set exactly (the reach only aims the forearm). */
  setWorldRot(bone: THREE.Bone, q: THREE.Quaternion): void {
    bone.parent!.updateMatrixWorld(true)
    bone.parent!.getWorldQuaternion(_q)
    bone.quaternion.copy(_q.invert().multiply(q))
    bone.updateMatrixWorld(true)
  }

  /** Close the fingers on the grip (after the hand is placed, or after an animation moved it there). Returns the bends. */
  closeHand(s: 'l' | 'r', g: ReturnType<typeof HandRig.world>): Record<string, number> {
    const side = this.sides[s]
    const out: Record<string, number> = {}
    if (!side) return out
    side.hand.updateMatrixWorld(true)
    const a = g.at.clone().addScaledVector(g.axis, -g.len * 0.8), b = g.at.clone().addScaledVector(g.axis, g.len * 0.8)
    const touch = (joints: Joint[], tip: THREE.Bone | null) => () => {
      joints[0].bone.updateMatrixWorld(true)
      // the outer joints, the fingertip and the middles of the last two segments (so a thin string can't slip
      // between joints); not the knuckle, which sits against the grip from the start
      const w = (x: THREE.Bone | undefined | null) => (x ? x.getWorldPosition(new THREE.Vector3()) : null)
      const j2 = w(joints[1]?.bone), j3 = w(joints[2]?.bone), tp = w(tip)
      const pts = [j3, tp, j2 && j3 ? j2.clone().lerp(j3, 0.5) : null, j3 && tp ? j3.clone().lerp(tp, 0.5) : null].filter((x): x is THREE.Vector3 => !!x)
      let d = Infinity
      for (const p of pts) d = Math.min(d, segDist(p, a, b))
      return d <= g.r + GRIP.pad
    }
    const set = (joints: Joint[], c: number[], k: number) => joints.forEach((j, i) => j.bone.quaternion.copy(_q.copy(j.rest).multiply(_q2.setFromAxisAngle(j.axis, c[i] * k))))
    const solve = (joints: Joint[], tip: THREE.Bone | null, prof: number[], max: number) => {
      const t = touch(joints, tip)
      const k = firstTouch((x) => { set(joints, prof, x); return t() }, max)
      set(joints, prof, k)
      joints[0]?.bone.updateMatrixWorld(true)
      return k
    }
    const fixed = (joints: Joint[], c: number[]) => { set(joints, c, 1); joints[0]?.bone.updateMatrixWorld(true) }
    const P = GRIP
    for (const f of FINGERS) {
      const j = side.fingers[f], tip = side.tips[f]
      if (g.style === 'fist') fixed(j, P.fist.fingers)
      else if (g.style === 'trigger' && f === 'index') fixed(j, P.trigger.index)
      else if (g.style === 'hook' && f === 'pinky') fixed(j, P.hook.pinky)
      else if (g.style === 'hook') out[f] = solve(j, tip, P.hook.fingers, P.hook.max)
      else if (g.style === 'cradle') out[f] = solve(j, tip, P.cradle.fingers, P.cradle.max)
      else out[f] = solve(j, tip, P.wrap.fingers, P.wrap.max)
    }
    if (g.style === 'wrap' || g.style === 'trigger') out.thumb = solve(side.thumb, side.tips.thumb, P.wrap.thumb, P.wrap.thumbMax)
    else fixed(side.thumb, g.style === 'fist' ? P.fist.thumb : g.style === 'hook' ? P.hook.thumb : P.cradle.thumb)
    return out
  }

  /** Bend a finger (or the thumb) a little further than it is now (rad, shared over its joints: more at the knuckle). */
  nudge(s: 'l' | 'r', f: Finger | 'thumb', rad: number): void {
    const side = this.sides[s]
    if (!side || !rad) return
    const joints = f === 'thumb' ? side.thumb : side.fingers[f]
    const share = [0.5, 0.3, 0.2]
    joints.forEach((j, i) => j.bone.quaternion.multiply(_q2.setFromAxisAngle(j.axis, rad * (share[i] ?? 0.2))))
    joints[0]?.bone.updateMatrixWorld(true)
  }

  /** How far each fingertip ends from the grip's surface (m; negative = sunk in). For the bench and tests. */
  gaps(s: 'l' | 'r', g: ReturnType<typeof HandRig.world>): Record<string, number> {
    const side = this.sides[s], out: Record<string, number> = {}
    if (!side) return out
    const a = g.at.clone().addScaledVector(g.axis, -g.len), b = g.at.clone().addScaledVector(g.axis, g.len)
    for (const f of [...FINGERS, 'thumb'] as const) {
      const tip = side.tips[f]
      if (tip) out[f] = segDist(tip.getWorldPosition(new THREE.Vector3()), a, b) - g.r - GRIP.pad
    }
    return out
  }
}

/** Put a weapon in a hand as the hand is now: the grip into the palm, along the knuckles (then hand.attach keeps it there). */
export function attachToHand(rig: HandRig, s: 'l' | 'r', obj: THREE.Object3D, g: Grip): void {
  const side = rig.sides[s]
  if (!side) return
  side.hand.updateMatrixWorld(true)
  const mw = side.hand.matrixWorld
  const acrossW = side.across.clone().transformDirection(mw), palmW = side.palm.clone().transformDirection(mw)
  const centreW = side.centre.clone().applyMatrix4(mw)
  const rot = frameTurn(g.axis, g.palm, acrossW, palmW)
  obj.removeFromParent()
  obj.quaternion.copy(rot)
  obj.position.copy(centreW).addScaledVector(palmW, g.r).sub(g.at.clone().applyQuaternion(rot))
  obj.scale.setScalar(1)
  obj.updateMatrixWorld(true)
  side.hand.attach(obj)
}
