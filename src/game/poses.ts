// Procedural pose layers on top of the shared animation clips (which were made for samurai):
// the zombie shamble (arms reaching, hunched, head lolling), each zombie's own way of moving
// (zombieLife: a limp, a dead arm, lurches, twitches, eyes on you), crawling, and the soldier's
// rifle-ready stance. All bend bones after the mixer has run (Body.aim / Body.twist).
// Characters chat file. Sign note: Body.twist turns by the right-hand rule, and R (the body's right) =
// F x up, so a positive turn about R tips the bone BACK; forward is negative.
import * as THREE from 'three'
import type { Body } from '../engine/body.ts'
import { GAITFX } from '../engine/gait.ts'
import { handsOf } from '../engine/hands.ts'

const F = new THREE.Vector3()
const R = new THREE.Vector3()
const U = new THREE.Vector3(0, 1, 0)
const D = new THREE.Vector3()

function frame(body: Body): void {
  // the character faces its root's +z
  F.set(0, 0, 1).applyQuaternion(body.c.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
  R.crossVectors(F, U).normalize() // character's right... (F x up = right-hand side for +z forward)
}

/** Sink at the knees and fold over the fallen soldier. Keep both feet under the hips. */
export function feeding(body: Body, time: number): void {
  const k=Math.min(1,Math.max(0,(time-.45)/.85))
  if (!k) return
  frame(body)
  const bite=Math.sin(time*6.5)
  body.c.model.position.y=-.29*k
  body.twist('spine_01', R, -.35*k)
  body.twist('spine_02', R, -(.42+.22*bite)*k)
  body.twist('spine_03', R, -.35*k)
  body.twist('neck_01', R, -(.3+.16*bite)*k)
  for (const side of ['l','r']) {
    const sign=side==='l'?-1:1
    D.copy(F).multiplyScalar(.8).addScaledVector(U,-.54).addScaledVector(R,sign*.22)
    body.aim('thigh_'+side,'calf_'+side,D,k)
    D.copy(F).multiplyScalar(-.8).addScaledVector(U,-.54)
    body.aim('calf_'+side,'foot_'+side,D,k)
    D.copy(U).negate().addScaledVector(R,sign*.28)
    body.aim('upperarm_'+side,'lowerarm_'+side,D,k)
    body.aim('lowerarm_'+side,'hand_'+side,D,k)
  }
}

/** Zombie walking: reaching arms, hunch, lolling head. `seed` (0..1) varies each zombie, `t` = time. */
export function shamble(body: Body, t: number, seed: number, reach = 1, armsGone = { l: false, r: false }, lean = 1): void {
  frame(body)
  const s = seed * 10
  // hunch the upper back forward (negative about R: this was +0.22, which leaned them back) and tilt
  // (`lean` 0: the UAL2 zombie clips are already hunched, Realism Stage 10)
  body.twist('spine_02', R, -(0.22 + Math.sin(t * 1.3 + s) * 0.04) * (0.6 + reach * 0.4) * lean)
  body.twist('spine_03', F, Math.sin(t * 0.9 + s) * 0.08 + (seed - 0.5) * 0.2)
  // head lolls
  body.twist('neck_01', R, -0.15 + Math.sin(t * 0.7 + s * 2) * 0.12)
  body.twist('Head', F, Math.sin(t * 0.5 + s) * 0.25 + (seed - 0.5) * 0.4)
  // arms reach forward (each a little different, swaying)
  for (const side of ['l', 'r'] as const) {
    if (armsGone[side] || reach <= 0) continue
    const sg = side === 'l' ? -1 : 1
    const lift = reach * (0.55 + 0.25 * Math.sin(t * 1.1 + s + (side === 'l' ? 0 : 2)))
    const k = reach * (side === 'l' ? 0.9 : 0.75 + seed * 0.3)
    D.copy(F).multiplyScalar(0.9).addScaledVector(U, -0.75 + lift).addScaledVector(R, sg * 0.18).normalize()
    body.aim(`upperarm_${side}`, `lowerarm_${side}`, D, k)
    D.copy(F).addScaledVector(U, -0.25 + lift * 0.4).addScaledVector(R, sg * 0.05).normalize()
    body.aim(`lowerarm_${side}`, `hand_${side}`, D, k)
  }
}

/** The Howler's scream (Step 50): back arched, head thrown back, arms flung out and down, shaking. `k` 0..1 blends it in. */
export function howlPose(body: Body, t: number, k: number): void {
  if (k <= 0) return
  frame(body)
  const shake = Math.sin(t * 41) * 0.04
  body.twist('spine_02', R, (0.28 + shake) * k)
  body.twist('spine_03', R, 0.18 * k)
  body.twist('neck_01', R, 0.35 * k)
  body.twist('Head', R, (0.45 + shake * 2) * k)
  for (const side of ['l', 'r'] as const) {
    const sg = side === 'l' ? -1 : 1
    D.copy(R).multiplyScalar(sg).addScaledVector(U, -0.35).addScaledVector(F, 0.25).normalize()
    body.aim(`upperarm_${side}`, `lowerarm_${side}`, D, k)
    D.copy(R).multiplyScalar(sg * 0.8).addScaledVector(U, -0.6 + shake).addScaledVector(F, 0.3).normalize()
    body.aim(`lowerarm_${side}`, `hand_${side}`, D, k)
  }
}

/**
 * Crawling on the ground (lost a leg, or a born crawler). The body is tipped forward flat by the
 * caller (root rotation); this pulls with the arms in turn and drags the legs.
 */
export function crawl(body: Body, t: number, seed: number, armsGone = { l: false, r: false }): void {
  frame(body)
  const cyc = t * 2.2 + seed * 6
  body.twist('Head', R, 0.9) // look up the way it's going (the body lies face down; +R tips the head back)
  for (const side of ['l', 'r'] as const) {
    if (armsGone[side]) continue
    const sg = side === 'l' ? -1 : 1
    const ph = Math.sin(cyc + (side === 'l' ? 0 : Math.PI))
    // arms reach ahead (body is face-down: "ahead" is up the body = U after tipping => use world F)
    D.copy(F).multiplyScalar(0.7 + ph * 0.5).addScaledVector(U, -0.5 - ph * 0.2).addScaledVector(R, sg * 0.45).normalize()
    body.aim(`upperarm_${side}`, `lowerarm_${side}`, D, 1)
    D.copy(F).multiplyScalar(0.4).addScaledVector(U, -1).normalize()
    body.aim(`lowerarm_${side}`, `hand_${side}`, D, 1)
  }
  // legs trail behind, limp
  for (const side of ['l', 'r'] as const) {
    D.copy(F).multiplyScalar(-1).addScaledVector(U, -0.25).normalize()
    body.aim(`thigh_${side}`, `calf_${side}`, D, 0.8)
    body.aim(`calf_${side}`, `foot_${side}`, D, 0.8)
  }
}

/**
 * Soldier holding a rifle at the ready (both hands forward at chest height), aiming along `aimDir`.
 * `up` (0..1) raises it to the shoulder.
 */
export function rifleReady(body: Body, aimDir: THREE.Vector3, up = 1): void {
  frame(body)
  const a = aimDir.clone().normalize()
  // right arm: elbow out and down, hand at the shoulder / chest
  D.copy(a).multiplyScalar(0.35).addScaledVector(U, -0.85).addScaledVector(R, 0.35).normalize()
  body.aim('upperarm_r', 'lowerarm_r', D, 1)
  D.copy(a).multiplyScalar(0.6).addScaledVector(U, 0.1 + up * 0.2).addScaledVector(R, -0.55).normalize()
  body.aim('lowerarm_r', 'hand_r', D, 1)
  // left arm: holds the fore-end, further forward
  D.copy(a).multiplyScalar(0.85).addScaledVector(U, -0.55).addScaledVector(R, -0.08).normalize()
  body.aim('upperarm_l', 'lowerarm_l', D, 1)
  D.copy(a).multiplyScalar(0.8).addScaledVector(U, 0.05 + up * 0.15).addScaledVector(R, 0.3).normalize()
  body.aim('lowerarm_l', 'hand_l', D, 1)
}

// ------------------------------------------------------------------ each zombie's own way of moving
/** Tuning for zombieLife. */
export const UNDEAD = {
  /** Within this far of the camera (m) the layer runs at all; heads track the player inside `track`. */
  range: 35,
  track: 14,
  /** Share of zombies with a limp, a dead arm. */
  limp: 0.6,
  deadArm: 0.35,
  /** Seconds between twitches (min, max) and between lurches. */
  twitch: [1.2, 6] as [number, number],
  lurch: [4, 13] as [number, number],
  /** Chance a lurch is a real trip (stumble with a grunt). */
  trip: 0.25,
}

interface Undead {
  limp: 'l' | 'r' | null
  deadArm: 'l' | 'r' | null
  hunch: number
  tilt: number
  trackK: number
  // head track: where it's looking (yaw, pitch relative to the body) and the next jump of the eyes
  lookY: number
  lookP: number
  wantY: number
  wantP: number
  saccade: number
  // twitch
  twitchIn: number
  twitchT: number
  twitchKind: number
  twitchAxis: THREE.Vector3
  twitchAmp: number
  // lurch / trip
  lurchIn: number
  lurchT: number
  lurchK: number
  // limp step tracking (for the scuff)
  stance: number
}
const undead = new WeakMap<Body, Undead>()
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
function undeadOf(body: Body): Undead {
  let u = undead.get(body)
  if (!u) {
    const side = () => (Math.random() < 0.5 ? 'l' : 'r') as 'l' | 'r'
    const limp = Math.random() < UNDEAD.limp ? side() : null
    u = {
      limp, deadArm: Math.random() < UNDEAD.deadArm ? side() : null,
      hunch: rnd(0.05, 0.3), tilt: rnd(-0.18, 0.18), trackK: rnd(0.45, 0.95),
      lookY: 0, lookP: 0, wantY: 0, wantP: 0, saccade: 0,
      twitchIn: rnd(...UNDEAD.twitch), twitchT: -1, twitchKind: 0, twitchAxis: new THREE.Vector3(), twitchAmp: 0,
      lurchIn: rnd(...UNDEAD.lurch), lurchT: -1, lurchK: 0, stance: 0,
    }
    undead.set(body, u)
  }
  return u
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3()

/**
 * A zombie's own way of moving, on top of shamble / crawl (call after them, before reactions and feet):
 * a limp that drops the body over the bad leg and drags that foot, one arm hanging dead, a hunch and a
 * head tilt of its own, the head turning to stare at you in jerky jumps as you get close, sudden twitches,
 * and now and then a lurch forward or a real trip. `look` is the camera (you), `walking` whether its
 * legs are moving. Nothing runs past UNDEAD.range.
 */
export function zombieLife(body: Body, dt: number, look: THREE.Vector3, o: { camDist: number; crawling: boolean; swinging: boolean; walking: boolean; runner: boolean; armsGone: { l: boolean; r: boolean } }): void {
  if (o.camDist > UNDEAD.range) return
  const u = undeadOf(body)
  frame(body)
  const upright = !o.crawling && !o.swinging
  // ---- posture of its own
  if (upright) {
    body.twist('spine_02', R, -u.hunch * (o.runner ? 0.6 : 1))
    body.twist('neck_01', F, u.tilt)
  }
  // The WW shamble already contains a deep hunch. Lift the gaze through
  // the upper spine so the brow catches the moon instead of facing the dirt.
  if (upright && body.c.meta.id.startsWith('zombie_ww_')) {
    body.twist('spine_03', R, o.runner ? 0.09 : 0.23)
    body.twist('neck_01', R, 0.29)
    // Counter-rotate the head against the shoulders, then reach on the planted step.
    if (o.walking && o.camDist < 14 && body.current) {
      const action = body.action(body.current)
      if (action) {
        const phase = action.time / action.getClip().duration * Math.PI * 2
        const swing = Math.sin(phase) * (o.runner ? .16 : .095)
        body.twist('spine_03', U, swing)
        body.twist('neck_01', U, -swing * .72)
        const side = swing > 0 ? 'l' : 'r'
        if (!o.armsGone[side]) body.twist('upperarm_' + side, R, -Math.abs(swing) * 1.3)
      }
    }
  }
  // ---- limp: lean over the bad leg while it bears weight, drag its foot through the swing
  if (upright && o.walking && u.limp) {
    const bad = body.bone(`foot_${u.limp}`), good = body.bone(`foot_${u.limp === 'l' ? 'r' : 'l'}`)
    if (bad && good) {
      const gap = good.getWorldPosition(_a).y - bad.getWorldPosition(_b).y // >0: bad foot down (on it)
      const on = THREE.MathUtils.clamp(gap / 0.07, 0, 1), swing = THREE.MathUtils.clamp(-gap / 0.07, 0, 1)
      const sg = u.limp === 'l' ? -1 : 1 // the bad side: -1 left
      body.twist('spine_02', F, sg * 0.16 * on) // dropping onto it
      body.twist('spine_03', F, -sg * 0.07 * on) // the shoulders catch it
      body.twist('pelvis', F, -sg * 0.06 * on)
      // the bad foot hangs toes-down and turned in while it swings through (scuffing the mud)
      body.twist(`foot_${u.limp}`, R, -0.55 * swing)
      body.twist(`foot_${u.limp}`, U, sg * 0.3)
      if (u.stance > 0.5 && swing > 0.3 && o.camDist < 18 && GAITFX.onScuff) GAITFX.onScuff(body, bad.getWorldPosition(_c), 0.4 + 0.6 * swing)
      u.stance = on > 0.5 ? 1 : swing > 0.3 ? 0 : u.stance
    }
  }
  // ---- a dead arm: hangs from the shoulder and swings with the walk, the hand slack
  const hands = handsOf(body)
  if (u.deadArm && !o.armsGone[u.deadArm] && !o.swinging) {
    const sg = u.deadArm === 'l' ? -1 : 1
    const sway = o.walking ? Math.sin(performance.now() / 1000 * 4.2 + (sg > 0 ? 0 : 1.7)) * 0.22 : 0
    D.copy(U).multiplyScalar(-1).addScaledVector(F, 0.12 + sway).addScaledVector(R, sg * 0.1).normalize()
    body.aim(`upperarm_${u.deadArm}`, `lowerarm_${u.deadArm}`, D, 1)
    D.copy(U).multiplyScalar(-1).addScaledVector(F, 0.25 + sway * 1.3).normalize()
    body.aim(`lowerarm_${u.deadArm}`, `hand_${u.deadArm}`, D, 1)
    hands.override[u.deadArm] = 'limp'
  } else if (hands.override.l || hands.override.r) hands.override = {}
  // ---- eyes on you: the head turns in quick jumps toward the camera as you get close
  const near = THREE.MathUtils.clamp((UNDEAD.track - o.camDist) / 5, 0, 1) * u.trackK
  u.saccade -= dt
  if (u.saccade <= 0) {
    u.saccade = rnd(0.25, 0.9)
    const head = body.bone('Head')
    if (head && near > 0) {
      head.getWorldPosition(_a)
      _b.copy(look).sub(_a)
      const flat = Math.hypot(_b.x, _b.z)
      let yaw = Math.atan2(_b.x, _b.z) - Math.atan2(F.x, F.z)
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
      u.wantY = THREE.MathUtils.clamp(yaw, -1.3, 1.3) + rnd(-0.08, 0.08)
      u.wantP = THREE.MathUtils.clamp(Math.atan2(_b.y, flat), -0.6, 0.6) + (o.crawling ? 0.5 : 0)
    } else { u.wantY = rnd(-0.25, 0.25); u.wantP = 0 }
  }
  const k = 1 - Math.exp(-dt * 14) // the jump itself is quick
  u.lookY += (u.wantY - u.lookY) * k
  u.lookP += (u.wantP - u.lookP) * k
  const w = o.crawling ? Math.max(near, 0.3) : Math.max(near, 0.25)
  if (w > 0) {
    body.twist('neck_01', U, u.lookY * 0.4 * w)
    body.twist('Head', U, u.lookY * 0.6 * w)
    body.twist('Head', R, u.lookP * 0.7 * w) // +R tips the head back: looking up at you
  }
  // ---- twitches: a sudden jerk of the head, a shoulder hitch, or the whole trunk
  u.twitchIn -= dt
  if (u.twitchIn <= 0 && u.twitchT < 0) {
    u.twitchT = 0
    u.twitchKind = Math.floor(Math.random() * 3)
    u.twitchAxis.set(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)).normalize()
    u.twitchAmp = rnd(0.25, 0.55)
    u.twitchIn = rnd(...UNDEAD.twitch)
  }
  if (u.twitchT >= 0) {
    u.twitchT += dt
    const dur = 0.18
    const x = u.twitchT / dur
    const j = x < 1 ? Math.sin(Math.PI * Math.min(1, x * 1.6)) * (x < 0.6 ? 1 : 1 - (x - 0.6) / 0.4) : 0
    if (u.twitchKind === 0) body.twist('Head', u.twitchAxis, u.twitchAmp * j)
    else if (u.twitchKind === 1) body.twist(`upperarm_${u.twitchAxis.x > 0 ? 'r' : 'l'}`, F, u.twitchAmp * 0.8 * j * (u.twitchAxis.x > 0 ? -1 : 1))
    else body.twist('spine_02', u.twitchAxis, u.twitchAmp * 0.45 * j)
    if (x >= 1) u.twitchT = -1
  }
  // ---- a lurch forward now and then (and sometimes a real trip: it pitches, flails, catches itself)
  if (upright && o.walking) {
    u.lurchIn -= dt
    if (u.lurchIn <= 0 && u.lurchT < 0) {
      u.lurchT = 0
      u.lurchK = Math.random() < UNDEAD.trip ? 1 : 0.45
      u.lurchIn = rnd(...UNDEAD.lurch)
      if (u.lurchK > 0.9 && o.camDist < 18 && GAITFX.onTrip) GAITFX.onTrip(body, body.c.root.position, 1)
    }
  }
  if (u.lurchT >= 0) {
    u.lurchT += dt
    const dur = 0.5 + u.lurchK * 0.4
    const x = u.lurchT / dur
    const e = x < 1 ? Math.sin(Math.PI * Math.min(1, x)) ** 1.5 : 0
    // (spine_01 never moves in our clips, so the mixer never resets it: bends there would pile up)
    body.twist('spine_02', R, -0.4 * u.lurchK * e)
    body.twist('spine_03', R, -0.2 * u.lurchK * e)
    body.twist('neck_01', R, 0.3 * u.lurchK * e) // head comes up to keep looking ahead
    if (u.lurchK > 0.9) for (const side of ['l', 'r'] as const) {
      if (o.armsGone[side] || u.deadArm === side) continue
      // arms fling forward and out to catch the fall
      D.copy(F).addScaledVector(U, 0.1).addScaledVector(R, side === 'l' ? -0.5 : 0.5).normalize()
      body.aim(`upperarm_${side}`, `lowerarm_${side}`, D, e * 0.8)
    }
    if (x >= 1) u.lurchT = -1
  }
}
