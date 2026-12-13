// Hands: every finger joint takes a proper shape for what the person is doing, eased between shapes,
// instead of the animation's fixed fists (every clip in the set clenches both hands, even walking).
// Same idea as Elemental Bastions' hand-pose.ts / HandRig (MASTER_PLAN 1.1), with the trench's shapes:
// a rifle grip with the index finger on the trigger, a support-hand grip, a soldier's relaxed half-curl,
// and a zombie's grasping claw.
//
// Curls are radians of bend toward the palm at the knuckle (c1), middle (c2) and end (c3) joints.
// The bend axes are read from each model's bind pose, so it works for every body on this skeleton.
import * as THREE from 'three'
import type { Body } from './body.ts'

export type HandShape = 'relaxed' | 'loose' | 'grip' | 'cradle' | 'trigger' | 'fist' | 'claw' | 'grab' | 'limp'
export type Finger = 'index' | 'middle' | 'ring' | 'pinky'
const FINGERS: Finger[] = ['index', 'middle', 'ring', 'pinky']
type Curl = [number, number, number]
export interface HandCurls { fingers: Record<Finger, Curl>; thumb: Curl }

const h = (index: Curl, middle: Curl, ring: Curl, pinky: Curl, thumb: Curl): HandCurls => ({ fingers: { index, middle, ring, pinky }, thumb })

export const SHAPES: Record<HandShape, HandCurls> = {
  // a resting hand: the outer fingers curl a little more than the inner ones (the cascade)
  relaxed: h([0.36, 0.5, 0.3], [0.46, 0.6, 0.34], [0.56, 0.66, 0.38], [0.66, 0.72, 0.42], [0.3, 0.4, 0.25]),
  // running, climbing out: half closed
  loose: h([0.7, 0.9, 0.5], [0.8, 1.0, 0.55], [0.9, 1.05, 0.6], [1.0, 1.1, 0.65], [0.3, 0.6, 0.4]),
  // wrapped round a rifle's fore-end or a ladder rung
  grip: h([1.2, 1.4, 0.8], [1.3, 1.45, 0.8], [1.35, 1.5, 0.85], [1.45, 1.5, 0.85], [0.5, 0.9, 0.6]),
  // a support hand under a fore-end or pump: fingers up the side of the wood, not round over the top
  cradle: h([0.55, 0.85, 0.5], [0.6, 0.9, 0.55], [0.65, 0.95, 0.55], [0.7, 1.0, 0.6], [0.4, 0.7, 0.5]),
  // the firing hand: round the wrist of the stock, index finger out along the trigger
  trigger: h([0.55, 0.75, 0.35], [1.3, 1.45, 0.8], [1.35, 1.5, 0.85], [1.45, 1.5, 0.85], [0.5, 0.9, 0.6]),
  fist: h([1.45, 1.75, 1.05], [1.5, 1.8, 1.05], [1.55, 1.8, 1.05], [1.6, 1.8, 1.0], [0.6, 1.0, 0.8]),
  // a zombie reaching: knuckles nearly straight, the end joints hooked, like grabbing at you
  claw: h([0.15, 0.85, 0.75], [0.2, 0.9, 0.8], [0.25, 0.95, 0.8], [0.3, 1.0, 0.85], [0.0, 0.45, 0.5]),
  // a zombie's swing: fingers spread open and hooked, about to snatch
  grab: h([-0.05, 0.5, 0.45], [0.0, 0.55, 0.5], [0.05, 0.6, 0.5], [0.1, 0.65, 0.55], [-0.15, 0.2, 0.3]),
  // dead: slack, a little more open than at rest
  limp: h([0.12, 0.22, 0.12], [0.18, 0.28, 0.15], [0.25, 0.34, 0.2], [0.32, 0.4, 0.24], [0.05, 0.15, 0.1]),
}

interface Joint { bone: THREE.Bone; rest: THREE.Quaternion; axis: THREE.Vector3; side?: THREE.Vector3; splay?: number }
/** Realism stage 15 (A1): how far each shape draws the fingers together, as a share of the model's own spread at
 *  bind pose (Rocketbox hands are modelled spread wide: a resting hand keeps them close). Negative spreads them. */
export const TOGETHER: Record<HandShape, number> = { relaxed: 0.65, loose: 0.7, grip: 0.85, cradle: 0.55, trigger: 0.75, fist: 0.9, claw: 0.15, grab: -0.25, limp: 0.35 }
interface Side { fingers: Record<Finger, Joint[]>; thumb: Joint[]; cur: HandCurls; want: HandShape; together: number }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion()

function copy(c: HandCurls): HandCurls {
  return { fingers: { index: [...c.fingers.index], middle: [...c.fingers.middle], ring: [...c.fingers.ring], pinky: [...c.fingers.pinky] }, thumb: [...c.thumb] }
}

/** One per body. Call `pose` each frame after the clips (and after anything else that moves the arms). */
export class Hands {
  private sides: Partial<Record<'l' | 'r', Side>> = {}
  /** Seconds to ease most of the way between shapes. */
  ease = 0.12
  /** This person's own small differences per joint (no two hands hold quite the same shape). */
  private quirk: number[] = []
  /** How much the fingers twitch and work on their own (radians; zombies: they never keep still). */
  restless = 0
  private t = Math.random() * 100

  constructor(b: Body, variety = 0.08) {
    for (let i = 0; i < 30; i++) this.quirk.push((Math.random() * 2 - 1) * variety)
    const mesh = this.skinned(b)
    if (!mesh) return
    // bind pose of every bone, from the skin's inverse bind matrices (whatever the clips are doing now)
    const sk = mesh.skeleton
    const bindWorld = new Map<THREE.Bone, THREE.Matrix4>()
    sk.bones.forEach((bone, i) => bindWorld.set(bone, mesh.bindMatrix.clone().multiply(sk.boneInverses[i].clone().invert())))
    const worldQ = (bone: THREE.Bone) => { const m = bindWorld.get(bone); return m ? new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(m)) : null }
    const pos = (n: string) => { const bone = b.c.bones.get(n); const m = bone && bindWorld.get(bone); return m ? new THREE.Vector3().setFromMatrixPosition(m) : null }
    for (const s of ['l', 'r'] as const) {
      const hand = pos(`hand_${s}`), i1 = pos(`index_01_${s}`), p1 = pos(`pinky_01_${s}`), m1 = pos(`middle_01_${s}`), t1 = pos(`thumb_01_${s}`), t2 = pos(`thumb_02_${s}`)
      if (!hand || !i1 || !p1 || !m1 || !t1 || !t2) continue
      // across the knuckles, pinky to index: turning about it takes the fingertips toward the palm on both
      // hands (checked with gait.ts's grip, GRIP.sign)
      const across = i1.clone().sub(p1).normalize()
      // the thumb bends toward the middle of the palm
      const palmC = m1.clone().lerp(hand, 0.45)
      const tdir = t2.clone().sub(t1).normalize()
      const tAxis = new THREE.Vector3().crossVectors(tdir, palmC.clone().sub(t2)).normalize()
      const joint = (name: string, axisW: THREE.Vector3): Joint | null => {
        const bone = b.c.bones.get(name)
        const wq = bone && worldQ(bone)
        if (!bone || !wq || !bone.parent) return null
        const pq = (bone.parent as THREE.Bone).isBone ? worldQ(bone.parent as THREE.Bone) : null
        const rest = pq ? pq.clone().invert().multiply(wq) : bone.quaternion.clone()
        return { bone, rest, axis: axisW.clone().applyQuaternion(wq.clone().invert()).normalize() }
      }
      const chain = (f: string, axis: THREE.Vector3) => [1, 2, 3].map((j) => joint(`${f}_0${j}_${s}`, axis)).filter((j): j is Joint => !!j)
      const fingers = {} as Record<Finger, Joint[]>
      for (const f of FINGERS) fingers[f] = chain(f, across)
      // Realism stage 15 (A1): each finger's sideways angle from the middle finger at bind pose, about the palm's
      // normal, so a shape can draw them together (the middle finger is the reference and does not turn)
      const m2 = pos(`middle_02_${s}`)
      if (m2) {
        const mid = m2.clone().sub(m1).normalize()
        const normal = new THREE.Vector3().crossVectors(across, mid).normalize()
        for (const f of FINGERS) {
          const a = pos(`${f}_01_${s}`), b2 = pos(`${f}_02_${s}`), j0 = fingers[f][0]
          if (!a || !b2 || !j0 || f === 'middle') continue
          const dir = b2.clone().sub(a).addScaledVector(normal, -b2.clone().sub(a).dot(normal)).normalize()
          const ang = Math.atan2(new THREE.Vector3().crossVectors(mid, dir).dot(normal), mid.dot(dir))
          const wq = worldQ(j0.bone)
          if (!wq || Math.abs(ang) > 0.6) continue
          j0.side = normal.clone().applyQuaternion(wq.clone().invert()).normalize()
          j0.splay = ang
        }
      }
      this.sides[s] = { fingers, thumb: chain('thumb', tAxis), cur: copy(SHAPES.relaxed), want: 'relaxed', together: TOGETHER.relaxed }
    }
  }

  private skinned(b: Body): THREE.SkinnedMesh | null {
    let out: THREE.SkinnedMesh | null = null
    b.c.model.traverse((o) => { if (!out && (o as THREE.SkinnedMesh).isSkinnedMesh) out = o as THREE.SkinnedMesh })
    return out
  }

  /** Shapes to ease toward (the same for both if `right` is left out). */
  set(left: HandShape, right: HandShape = left): void {
    if (this.sides.l) this.sides.l.want = this.override.l ?? left
    if (this.sides.r) this.sides.r.want = this.override.r ?? right
  }
  /** A hand that keeps one shape whatever `set` asks (a zombie's dead arm hangs limp). */
  override: Partial<Record<'l' | 'r', HandShape>> = {}

  /** Ease toward the wanted shapes and write the finger joints. `snap` jumps straight there. */
  pose(dt: number, snap = false): void {
    const k = snap ? 1 : 1 - Math.exp(-dt / this.ease)
    this.t += dt
    for (const s of ['l', 'r'] as const) {
      const side = this.sides[s]
      if (!side) continue
      const to = SHAPES[side.want]
      const q0 = s === 'l' ? 0 : 15
      side.together += (TOGETHER[side.want] - side.together) * k
      FINGERS.forEach((f, i) => this.write(side.fingers[f], side.cur.fingers[f], to.fingers[f], k, q0 + i * 3, side.together))
      this.write(side.thumb, side.cur.thumb, to.thumb, k, q0 + 12)
    }
  }

  private write(joints: Joint[], cur: Curl, to: Curl, k: number, q: number, together = 0): void {
    for (let j = 0; j < joints.length; j++) {
      // restless: each finger curls and lets go on its own slow rhythm, with the odd sharp twitch
      const ph = this.quirk[q] * 40 + q
      const fidget = this.restless ? this.restless * (Math.sin(this.t * (1.3 + this.quirk[q + 1] * 6) + ph) + Math.max(0, Math.sin(this.t * 0.7 + ph * 2)) ** 12 * 2.5) * (j === 0 ? 0.5 : 1) : 0
      cur[j] += (to[j] + this.quirk[q + j] + fidget - cur[j]) * k
      const J = joints[j]
      _q.copy(J.rest)
      if (J.side && J.splay) _q.multiply(_q3.setFromAxisAngle(J.side, -J.splay * together))
      J.bone.quaternion.copy(_q.multiply(_q2.setFromAxisAngle(J.axis, cur[j])))
    }
  }
}

/** range: past this distance from the camera nobody can see fingers, leave them to the clip.
 *  restless: how much a zombie's clawed fingers twitch. */
export const HANDS = { range: 15, restless: 0.12 }
const _rigs = new WeakMap<Body, Hands>()
/** The hands of a body (made the first time they're asked for). */
export function handsOf(b: Body): Hands {
  let r = _rigs.get(b)
  if (!r) { r = new Hands(b); _rigs.set(b, r) }
  return r
}
/**
 * One call per frame for a squad man or a zombie, after everything else has moved the body: ease both
 * hands toward `left`/`right` and write the fingers. Does nothing when `camDist` is out of `HANDS.range`.
 */
export function poseHands(b: Body, dt: number, camDist: number, left: HandShape, right: HandShape = left): void {
  if (camDist > HANDS.range) return
  const r = handsOf(b)
  r.set(left, right)
  r.restless = left === 'claw' ? HANDS.restless : 0
  r.pose(dt)
}

// ------------------------------------------------------------------ arm reach and hand turn
const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3()
/**
 * Two-bone reach: bend the arm on `side` so its hand lands on `target` (world), the elbow pointing
 * toward `pole`. The bone lengths are the model's own.
 */
const _tf = new THREE.Vector3(), _tn = new THREE.Vector3(), _ta = new THREE.Vector3(), _tx = new THREE.Vector3(), _ty = new THREE.Vector3(), _tz = new THREE.Vector3()
const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _tw = new THREE.Quaternion()
function basis(f: THREE.Vector3, n: THREE.Vector3, out: THREE.Matrix4): THREE.Matrix4 {
  _tx.copy(f).normalize()
  _ty.copy(n).addScaledVector(_tx, -n.dot(_tx)).normalize()
  _tz.crossVectors(_tx, _ty)
  return out.makeBasis(_tx, _ty, _tz)
}
/**
 * Turn a hand about the wrist so its fingers point along `fingers` and its palm faces `palm` (world).
 * Palm side: the side the fingers curl to (hands.ts: about index minus pinky knuckle).
 */
export function turnHand(b: Body, side: 'l' | 'r', fingers: THREE.Vector3, palm: THREE.Vector3): void {
  const hand = b.bone(`hand_${side}`), mid = b.bone(`middle_01_${side}`), i1 = b.bone(`index_01_${side}`), p1 = b.bone(`pinky_01_${side}`)
  if (!hand || !mid || !i1 || !p1 || !hand.parent) return
  hand.updateMatrixWorld(true)
  const h = hand.getWorldPosition(_s)
  _tf.copy(mid.getWorldPosition(_e)).sub(h).normalize()
  _ta.copy(i1.getWorldPosition(_e)).sub(p1.getWorldPosition(_h))
  _tn.crossVectors(_ta, _tf).normalize()
  // the turn from the hand's frame now to the wanted one
  basis(_tf, _tn, _m0).transpose()
  basis(fingers, palm, _m1).multiply(_m0)
  _tq.setFromRotationMatrix(_m1)
  hand.getWorldQuaternion(_tw).premultiply(_tq)
  hand.quaternion.copy(hand.parent.getWorldQuaternion(_tq).invert().multiply(_tw))
  hand.updateMatrixWorld(true)
}

export function reach(b: Body, side: 'l' | 'r', target: THREE.Vector3, pole: THREE.Vector3): void {
  const up = b.bone(`upperarm_${side}`), lo = b.bone(`lowerarm_${side}`), hand = b.bone(`hand_${side}`)
  if (!up || !lo || !hand) return
  up.getWorldPosition(_s)
  lo.getWorldPosition(_e)
  hand.getWorldPosition(_h)
  const l1 = _s.distanceTo(_e), l2 = _e.distanceTo(_h)
  _d.copy(target).sub(_s)
  const d = THREE.MathUtils.clamp(_d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
  _d.normalize()
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
  // the bend direction: the pole with its part along the reach line removed
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize()
  const elbow = _e.copy(_s).addScaledVector(_d, a).addScaledVector(_p, h)
  b.aim(`upperarm_${side}`, `lowerarm_${side}`, elbow.clone().sub(_s), 1)
  const e2 = lo.getWorldPosition(new THREE.Vector3())
  b.aim(`lowerarm_${side}`, `hand_${side}`, _h.copy(_s).addScaledVector(_d, d).sub(e2), 1)
}
