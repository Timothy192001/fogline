// Realism Stage 5 (REALISM_PROGRESS.md): a cheap ragdoll for the last moment of a death, High tier only.
// The death clip starts the fall (reactions.ts picks it by the shot's direction); a moment later the body goes
// limp: every joint becomes a point with a little weight, joined by sticks the length of the bones (plus cross
// braces that keep the chest and hips rigid), pulled down by gravity and stopped by the real, uneven ground
// (the same height function the game walks on). Classic "Verlet" physics, no library and nothing to download;
// about 19 points and 40 sticks a body. The bones then follow the points. When the body is still it freezes.
// MakeHuman game-engine rig (Fogline's soldiers and zombies). Capped: RAGDOLL.max bodies at once.
import * as THREE from 'three'
import type { Character } from './character.ts'

export const RAGDOLL = {
  /** On only where the tier allows (game.ts turns it on for High). */
  on: false,
  /** Most bodies going limp at once; a death past the cap keeps the clip + settle (as on Low/Medium). */
  max: 6,
  /** Seconds after death before the body goes limp (the clip sells the hit, physics the landing). */
  delay: 0.32,
  /** Only bodies nearer than this (m) to the camera: far away the clip looks the same. */
  range: 32,
  /** Longest a body is simulated (s); it stops sooner once still. */
  life: 3.2,
  gravity: 9.8,
  /** Velocity kept per 1/60 s step (air drag and joint friction in one). */
  damp: 0.985,
  /** Ground friction (0 = ice, 1 = glue) and how many times per step the sticks are corrected. */
  friction: 0.55,
  iterations: 6,
  /** Push given by the killing shot (m/s for a full-strength hit). */
  kick: 1.6,
}

type Ground = (x: number, z: number) => number

// points: [bone, radius]
const PTS: [string, number][] = [
  ['pelvis', 0.11], ['spine_03', 0.12], ['neck_01', 0.07], ['#headTop', 0.1],
  ['upperarm_l', 0.06], ['lowerarm_l', 0.05], ['hand_l', 0.04],
  ['upperarm_r', 0.06], ['lowerarm_r', 0.05], ['hand_r', 0.04],
  ['thigh_l', 0.08], ['calf_l', 0.06], ['foot_l', 0.05], ['ball_l', 0.03],
  ['thigh_r', 0.08], ['calf_r', 0.06], ['foot_r', 0.05], ['ball_r', 0.03],
]
const I: Record<string, number> = Object.fromEntries(PTS.map(([n], i) => [n, i]))
// sticks: [a, b, stiffness, mode] mode 0 = fixed length, 1 = may get longer but not shorter (stops folding)
const STICKS: [string, string, number, number][] = [
  // bones
  ['pelvis', 'spine_03', 1, 0], ['spine_03', 'neck_01', 1, 0], ['neck_01', '#headTop', 1, 0],
  ['upperarm_l', 'lowerarm_l', 1, 0], ['lowerarm_l', 'hand_l', 1, 0],
  ['upperarm_r', 'lowerarm_r', 1, 0], ['lowerarm_r', 'hand_r', 1, 0],
  ['thigh_l', 'calf_l', 1, 0], ['calf_l', 'foot_l', 1, 0], ['foot_l', 'ball_l', 1, 0], ['calf_l', 'ball_l', 1, 0],
  ['thigh_r', 'calf_r', 1, 0], ['calf_r', 'foot_r', 1, 0], ['foot_r', 'ball_r', 1, 0], ['calf_r', 'ball_r', 1, 0],
  // chest and shoulders as one block
  ['spine_03', 'upperarm_l', 1, 0], ['spine_03', 'upperarm_r', 1, 0], ['upperarm_l', 'upperarm_r', 1, 0],
  ['neck_01', 'upperarm_l', 1, 0], ['neck_01', 'upperarm_r', 1, 0],
  // hips as one block
  ['pelvis', 'thigh_l', 1, 0], ['pelvis', 'thigh_r', 1, 0], ['thigh_l', 'thigh_r', 1, 0],
  // the back bends a little but does not fold or twist right round
  ['spine_03', 'thigh_l', 0.35, 0], ['spine_03', 'thigh_r', 0.35, 0],
  ['upperarm_l', 'thigh_r', 0.2, 1], ['upperarm_r', 'thigh_l', 0.2, 1],
  ['pelvis', 'neck_01', 0.6, 1],
  // the head nods but does not fall into the chest
  ['spine_03', '#headTop', 0.5, 1],
  // elbows and knees fold, but not all the way through the limb
  ['upperarm_l', 'hand_l', 0.5, 1], ['upperarm_r', 'hand_r', 0.5, 1],
  ['thigh_l', 'foot_l', 0.5, 1], ['thigh_r', 'foot_r', 0.5, 1],
]
const MINK = 0.45 // mode-1 sticks hold at least this share of their first length

// bones driven, parents first; how each gets its turn (see apply)
const ORDER = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
  'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
// [bone, from point, to point, parent turn] for the limb chains (swing toward the points, twist from the parent)
const CHAIN: [string, string, string, string][] = [
  ['neck_01', 'neck_01', '#headTop', 'spine_03'], ['Head', '', '', 'neck_01'],
  ['upperarm_l', 'upperarm_l', 'lowerarm_l', 'spine_03'], ['lowerarm_l', 'lowerarm_l', 'hand_l', 'upperarm_l'], ['hand_l', '', '', 'lowerarm_l'],
  ['upperarm_r', 'upperarm_r', 'lowerarm_r', 'spine_03'], ['lowerarm_r', 'lowerarm_r', 'hand_r', 'upperarm_r'], ['hand_r', '', '', 'lowerarm_r'],
  ['thigh_l', 'thigh_l', 'calf_l', 'pelvis'], ['calf_l', 'calf_l', 'foot_l', 'thigh_l'], ['foot_l', 'foot_l', 'ball_l', 'calf_l'], ['ball_l', '', '', 'foot_l'],
  ['thigh_r', 'thigh_r', 'calf_r', 'pelvis'], ['calf_r', 'calf_r', 'foot_r', 'thigh_r'], ['foot_r', 'foot_r', 'ball_r', 'calf_r'], ['ball_r', '', '', 'foot_r'],
]

const _v = new THREE.Vector3()
const _w = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _wq = new THREE.Quaternion()
const _dq = new THREE.Quaternion()
const _m = new THREE.Matrix4()
const _x = new THREE.Vector3()
const _y = new THREE.Vector3()
const _z = new THREE.Vector3()

/** Bodies simulating now, with when each last ran (one that stopped being updated, e.g. left behind when the
 *  game ended, frees its place after a second). */
const active = new Map<object, number>()

/** Where each point is, read from the bones (the head top is above the head, along the neck). */
function read(c: Character, out: Float32Array): boolean {
  for (let i = 0; i < PTS.length; i++) {
    const n = PTS[i][0]
    if (n === '#headTop') {
      const h = c.bones.get('Head'), k = c.bones.get('neck_01')
      if (!h || !k) return false
      h.getWorldPosition(_v); k.getWorldPosition(_w)
      _v.addScaledVector(_w.subVectors(_v, _w).normalize(), 0.2)
    } else {
      const b = c.bones.get(n)
      if (!b) return false
      b.getWorldPosition(_v)
    }
    out[i * 3] = _v.x; out[i * 3 + 1] = _v.y; out[i * 3 + 2] = _v.z
  }
  return true
}

/** The turn of a body block from three of its points (up = a to b, side = c to d). */
function frameOf(p: Float32Array, a: number, b: number, c: number, d: number, out: THREE.Quaternion): THREE.Quaternion {
  _y.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]).normalize()
  _x.set(p[d * 3] - p[c * 3], p[d * 3 + 1] - p[c * 3 + 1], p[d * 3 + 2] - p[c * 3 + 2])
  _z.crossVectors(_x, _y).normalize()
  _x.crossVectors(_y, _z).normalize()
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z))
}

export class Ragdoll {
  private p = new Float32Array(PTS.length * 3)
  private o = new Float32Array(PTS.length * 3)
  private len = new Float32Array(STICKS.length)
  private s: [number, number, number, number][] = STICKS.map(([a, b, k, m]) => [I[a], I[b], k, m])
  /** Bone world turns at the start, the start frames of hips and chest, and each chain's start direction. */
  private q0 = new Map<string, THREE.Quaternion>()
  private hip0 = new THREE.Quaternion()
  private chest0 = new THREE.Quaternion()
  private dir0 = new Map<string, THREE.Vector3>()
  /** Bones' own (local) pose before the ragdoll, to put back when the body is reused. */
  private saved = new Map<string, [THREE.Quaternion, THREE.Vector3]>()
  private acc = 0
  private still = 0
  t = 0
  running = false
  /** Simulated and posed (it stays lying as it froze until reset). */
  used = false
  /** The previous frame's points (for the starting speed). */
  private prev = new Float32Array(PTS.length * 3)
  private prevOk = false
  private prevDt = 1 / 60

  constructor(private c: Character, private ground: Ground) {}

  /** Can another body go limp now? */
  static room(): boolean {
    if (!RAGDOLL.on) return false
    const now = performance.now()
    for (const [r, at] of active) if (now - at > 1000) active.delete(r)
    return active.size < RAGDOLL.max
  }

  /** Call every frame while waiting to start: remembers where the joints were, for the starting speed. */
  track(dt: number): void {
    this.prevOk = read(this.c, this.prev)
    this.prevDt = Math.max(1 / 240, dt)
  }

  /** Go limp from the pose the bones are in now; `push` (world, m/s) is added to the upper body. */
  start(push: THREE.Vector3): boolean {
    if (this.running || !Ragdoll.room()) return false
    this.c.root.updateMatrixWorld(true)
    if (!read(this.c, this.p)) return false
    // starting speed: how far each joint moved last frame, carried on (Verlet keeps it as old = now - v*dt)
    const step = 1 / 60
    for (let i = 0; i < PTS.length; i++) {
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k
        let v = this.prevOk ? (this.p[j] - this.prev[j]) / this.prevDt : 0
        v = THREE.MathUtils.clamp(v, -4, 4)
        const up = i <= I['#headTop'] || (i >= I['upperarm_l'] && i <= I['hand_r']) ? 1 : 0.35
        v += (k === 0 ? push.x : k === 1 ? push.y : push.z) * up
        this.o[j] = this.p[j] - v * step
      }
    }
    for (let i = 0; i < this.s.length; i++) {
      const [a, b] = this.s[i]
      this.len[i] = Math.hypot(this.p[b * 3] - this.p[a * 3], this.p[b * 3 + 1] - this.p[a * 3 + 1], this.p[b * 3 + 2] - this.p[a * 3 + 2])
    }
    this.saved.clear(); this.q0.clear(); this.dir0.clear()
    for (const n of ORDER) {
      const b = this.c.bones.get(n)
      if (!b) continue
      this.saved.set(n, [b.quaternion.clone(), b.position.clone()])
      this.q0.set(n, b.getWorldQuaternion(new THREE.Quaternion()))
    }
    frameOf(this.p, I.pelvis, I.spine_03, I.thigh_r, I.thigh_l, this.hip0)
    frameOf(this.p, I.spine_03, I.neck_01, I.upperarm_r, I.upperarm_l, this.chest0)
    for (const [bone, a, b] of CHAIN) if (a) this.dir0.set(bone, this.dirOf(I[a], I[b], new THREE.Vector3()))
    this.t = 0; this.acc = 0; this.still = 0
    this.running = true; this.used = true
    active.set(this, performance.now())
    return true
  }

  /** A shot into the limp body nudges the nearest part. */
  nudge(at: THREE.Vector3, dir: THREE.Vector3, amount: number): void {
    if (!this.running) return
    let best = 0, bd = Infinity
    for (let i = 0; i < PTS.length; i++) {
      const d = (this.p[i * 3] - at.x) ** 2 + (this.p[i * 3 + 1] - at.y) ** 2 + (this.p[i * 3 + 2] - at.z) ** 2
      if (d < bd) { bd = d; best = i }
    }
    const k = Math.min(1.2, amount / 110) * RAGDOLL.kick / 60
    this.o[best * 3] -= dir.x * k; this.o[best * 3 + 1] -= dir.y * k; this.o[best * 3 + 2] -= dir.z * k
    this.still = 0
    this.t = Math.min(this.t, RAGDOLL.life - 1)
  }

  /** Simulate and pose the bones. Returns false once it has stopped (the pose then stays as it is). */
  update(dt: number): boolean {
    if (!this.running) return false
    active.set(this, performance.now())
    this.t += dt
    this.acc = Math.min(this.acc + dt, 3 / 60)
    let moved = 0
    while (this.acc >= 1 / 60) { moved = Math.max(moved, this.step(1 / 60)); this.acc -= 1 / 60 }
    this.apply()
    this.still = moved < 0.0015 ? this.still + dt : 0
    if (this.t > RAGDOLL.life || (this.t > 0.6 && this.still > 0.35)) this.stop()
    return this.running
  }

  /** Stop simulating; the body keeps its last pose. */
  stop(): void {
    if (!this.running) return
    this.running = false
    active.delete(this)
  }

  /** Put the bones back as they were (a pooled body coming back to life). */
  reset(): void {
    this.stop()
    if (!this.used) return
    for (const [n, [q, p]] of this.saved) { const b = this.c.bones.get(n); if (b) { b.quaternion.copy(q); b.position.copy(p) } }
    this.used = false
    this.prevOk = false
  }

  private step(h: number): number {
    const p = this.p, o = this.o, R = RAGDOLL
    let moved = 0
    for (let i = 0; i < PTS.length; i++) {
      const j = i * 3
      for (let k = 0; k < 3; k++) {
        const x = p[j + k]
        const v = (x - o[j + k]) * R.damp
        o[j + k] = x
        p[j + k] = x + v - (k === 1 ? R.gravity * h * h : 0)
      }
    }
    for (let it = 0; it < R.iterations; it++) {
      for (let s = 0; s < this.s.length; s++) {
        const [a, b, k, mode] = this.s[s]
        const ax = a * 3, bx = b * 3
        const dx = p[bx] - p[ax], dy = p[bx + 1] - p[ax + 1], dz = p[bx + 2] - p[ax + 2]
        const d = Math.hypot(dx, dy, dz) || 1e-6
        const L = this.len[s]
        if (mode === 1 && d >= L * MINK) continue
        const want = mode === 1 ? L * MINK : L
        const f = ((d - want) / d) * 0.5 * k
        p[ax] += dx * f; p[ax + 1] += dy * f; p[ax + 2] += dz * f
        p[bx] -= dx * f; p[bx + 1] -= dy * f; p[bx + 2] -= dz * f
      }
      // the ground (and some friction where a point rests on it)
      for (let i = 0; i < PTS.length; i++) {
        const j = i * 3
        const g = this.ground(p[j], p[j + 2]) + PTS[i][1]
        if (p[j + 1] < g) {
          p[j + 1] = g
          if (o[j + 1] > g) o[j + 1] = g + (o[j + 1] - g) * 0.2 // a little bounce lost
          o[j] += (p[j] - o[j]) * R.friction
          o[j + 2] += (p[j + 2] - o[j + 2]) * R.friction
        }
      }
    }
    for (let j = 0; j < p.length; j++) moved = Math.max(moved, Math.abs(p[j] - o[j]))
    return moved
  }

  private dirOf(a: number, b: number, out: THREE.Vector3): THREE.Vector3 {
    const p = this.p
    return out.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]).normalize()
  }

  /** Turn the bones to follow the points. Each bone's new world turn = (how its block turned) x (its start turn). */
  private apply(): void {
    const d = new Map<string, THREE.Quaternion>() // the change of turn of each bone since the start
    const hip = frameOf(this.p, I.pelvis, I.spine_03, I.thigh_r, I.thigh_l, new THREE.Quaternion()).multiply(_q.copy(this.hip0).invert())
    const chest = frameOf(this.p, I.spine_03, I.neck_01, I.upperarm_r, I.upperarm_l, new THREE.Quaternion()).multiply(_q.copy(this.chest0).invert())
    d.set('pelvis', hip)
    d.set('spine_01', hip.clone().slerp(chest, 0.33))
    d.set('spine_02', hip.clone().slerp(chest, 0.66))
    d.set('spine_03', chest)
    d.set('clavicle_l', chest); d.set('clavicle_r', chest)
    for (const [bone, a, b, parent] of CHAIN) {
      const pd = d.get(parent) ?? chest
      if (!a) { d.set(bone, pd); continue }
      // swing from where the parent's turn would have put the bone to where the points say it is
      _v.copy(this.dir0.get(bone)!).applyQuaternion(pd)
      this.dirOf(I[a], I[b], _w)
      d.set(bone, new THREE.Quaternion().setFromUnitVectors(_v, _w).multiply(pd))
    }
    // write them, parents first
    for (const n of ORDER) {
      this.write(n, d)
      if (n === 'spine_03') {
        // the blended back does not quite reach where the points put the chest: swing the lower back so it does
        const s1 = this.c.bones.get('spine_01'), s3 = this.c.bones.get('spine_03')
        if (!s1 || !s3) continue
        s1.getWorldPosition(_x); s3.getWorldPosition(_y)
        _z.set(this.p[3], this.p[4], this.p[5]).sub(_x).normalize()
        _y.sub(_x).normalize()
        _q.setFromUnitVectors(_y, _z)
        d.get('spine_01')!.premultiply(_q); d.get('spine_02')!.premultiply(_q)
        this.write('spine_01', d); this.write('spine_02', d); this.write('spine_03', d)
      }
    }
  }

  /** Give bone `n` its new world turn (start turn changed by d[n]); the pelvis also goes to its point. */
  private write(n: string, d: Map<string, THREE.Quaternion>): void {
    const b = this.c.bones.get(n), q0 = this.q0.get(n), dq = d.get(n)
    if (!b || !q0 || !dq) return
    const parent = b.parent as THREE.Object3D
    parent.getWorldQuaternion(_wq)
    b.quaternion.copy(_wq.invert()).multiply(_dq.copy(dq).multiply(q0))
    if (n === 'pelvis') b.position.copy(parent.worldToLocal(_v.set(this.p[0], this.p[1], this.p[2])))
    b.updateWorldMatrix(false, false)
  }
}
