// WW moves (Dec 15): the WW2 rifleman's and the WW2 dead's motion, carried over to Blighthold and Holdfast.
//
// Fogline's player became the WW2 rifleman (engine/rifleman.ts: 14 clips and a state machine, riflemanstate.ts) and its
// shamblers the WW2 dead (zombie_ww_*: 8 clips). Those are Mixamo-rigged models; every Blighthold and Holdfast body is on
// the UE / makehuman rig, so tools/ww-moves/bake.mjs retargets all 22 clips onto that rig: public/models/ww_moves.glb.
//
// - Players (Blighthold's knight, Holdfast's survivor): `WwMover` runs the rifleman's own state machine over the body's
//   Body: speed-matched walk / jog / sprint, crouch and prone with their real transition clips, the prone crawl and the
//   jump (start, air, land), in place of the old strides and the hand-tipped LowPose. The legs, hips and torso always come
//   from the rifleman's clips; the arms only when the hands hold a long gun (the rifleman's carry). Otherwise
//   (`armLayer()`) the arms play the body's own clip (the knight's sword idle and his walking arm swing, the unarmed
//   survivor's), phase-locked to the new legs so the arms still swing against the steps.
// - The dead: `deadAlias()` gives the WW2 dead's clips under the old names (Walk_Loop → Zombie_Shamble, Death01 →
//   Zombie_Death...), speed-matched, the way game/rules/wwzombies.ts does for Fogline's own variants. A body loaded with
//   `moves: true` has `Zombie_Crawl` too: the dead crawl on the real crawl clip instead of being tipped over by code.
//
// Switch: WW_MOVES.on, or `?oldmoves` in the address (every mode goes back to exactly the old motion).
import * as THREE from 'three'
import type { Body } from './body.ts'
import type { FpsPlayer } from './fps.ts'
import { ONE_SHOT, RIFLEMAN_CLIPS, RiflemanStates, type RState } from './riflemanstate.ts'
import { clipAliases, crawlRate } from '../game/rules/wwzombies.ts'
import type { ClipAlias } from './character.ts'

export const WW_MOVES = {
  on: true,
  file: 'models/ww_moves.glb',
  /** zombie_ww_a.json rootSpeeds: what each dead clip travels at rate 1 (m/s), for speed matching. */
  rootSpeeds: { Zombie_Idle: 0, Zombie_Shamble: 0.8, Zombie_Run: 3.5, Zombie_Lunge: 0, Zombie_Attack: 0, Zombie_HitReact: 0, Zombie_Death: 0, Zombie_Crawl: 0.3 } as Record<string, number>,
  /** How fast the arm layer eases in and out (1/s). */
  armEase: 8,
}

/** Are the new moves on for this page? */
export function movesOn(search = typeof location !== 'undefined' ? location.search : ''): boolean {
  return WW_MOVES.on && !new URLSearchParams(search).has('oldmoves')
}

/** The moves file's address (Vite's base, so it works under a sub-path on GitHub Pages). */
export function movesUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'
  return new URL(base + WW_MOVES.file, document.baseURI).href
}

/** The WW2 dead's clips under the names the Blighthold / Holdfast dead ask for (loadCharacter's `alias`). */
export function deadAlias(): ClipAlias | undefined {
  return movesOn() ? { ...clipAliases(WW_MOVES.rootSpeeds), override: true } : undefined
}

/** The crawl clip's rate for a ground speed (m/s). */
export function deadCrawlRate(v: number): number { return crawlRate(v, WW_MOVES.rootSpeeds) }

/** The rifleman's clips by state, as baked (two names the old shared clips already have carry a WW_ prefix). */
export const MOVE_CLIPS: Record<RState, string> = { ...RIFLEMAN_CLIPS, JumpStart: 'WW_Jump_Start', JumpLand: 'WW_Jump_Land' }

/** Locomotion clips whose stride phase the arm layer follows. */
const STRIDE: Partial<Record<RState, true>> = { Walk: true, Sprint: true, CrouchWalk: true }
/** Arm bones (and the fingers): the part of the body the arm layer may take over. */
const ARM = /^(clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)_/

interface ArmTrack { bone: THREE.Bone; i: THREE.Interpolant }
interface ArmClip { clip: THREE.AnimationClip; tracks: ArmTrack[] }
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3()

export class WwMover {
  readonly states: RiflemanStates
  /** False when the body has no WW moves (the moves file failed, or ?oldmoves): the caller keeps its old motion. */
  readonly ready: boolean
  private armClips = new Map<string, ArmClip>()
  private armName = ''
  private armPrev = ''
  private armT = 0
  private armPrevT = 0
  private armFade = 1
  private armW = 0
  private offsets = new Map<string, number>()

  constructor(readonly body: Body) {
    const durations: Partial<Record<RState, number>> = {}
    let n = 0
    for (const [k, name] of Object.entries(MOVE_CLIPS) as [RState, string][]) {
      const clip = body.c.clips.get(name)
      if (clip) { durations[k] = clip.duration; n++ }
    }
    this.ready = movesOn() && n === Object.keys(MOVE_CLIPS).length
    this.states = new RiflemanStates(durations)
  }

  /** The clip playing now. */
  get clip(): string { return MOVE_CLIPS[this.states.state] }
  get state(): RState { return this.states.state }

  /**
   * Step the state machine from the player and play its clip (call before body.update). `heading`: where the body
   * faces (walking backwards plays the walk backwards). Ladders stand in the idle.
   */
  update(dt: number, p: FpsPlayer, heading: number): void {
    const speed = p.move.grounded ? Math.hypot(p.move.vx, p.move.vz) : 0
    const o = this.states.step(dt, {
      speed, grounded: p.move.grounded, jumped: p.move.jumped, landed: p.move.landed,
      crouching: p.crouching, proning: p.proning, sliding: p.sliding, sprinting: p.sprinting, climbing: p.climbing,
    })
    const name = MOVE_CLIPS[o.state]
    if (ONE_SHOT.has(o.state)) {
      if (o.changed) this.body.playOnce(name, o.fade, o.rate)
      return
    }
    let rate = o.rate
    if ((o.state === 'Walk' || o.state === 'CrouchWalk' || o.state === 'ProneCrawl') && speed > 0.25) {
      const along = (p.move.vx * Math.sin(heading) + p.move.vz * Math.cos(heading)) / speed
      if (along < -0.3) rate = -rate
    }
    if (o.changed && this.body.current === name) this.body.current = '' // a one-shot left it: start it again
    this.body.play(name, o.changed ? o.fade : 0.25, rate)
  }

  /**
   * After body.update: the arms play `clip` (the body's own clip: a sword idle, an arm swing) over the rifleman's,
   * eased in by weight; null eases back to the rifleman's arms. Walking clips follow the legs' stride phase.
   * Posing code that bends arms afterwards (hands, aim) still works on top: the layer goes through Body.setLocal.
   */
  armLayer(dt: number, clip: string | null, rate = 1): void {
    const want = clip && this.body.c.clips.has(clip) ? 1 : 0
    this.armW += (want - this.armW) * Math.min(1, dt * WW_MOVES.armEase)
    if (want && clip !== this.armName) {
      this.armPrev = this.armName; this.armPrevT = this.armT; this.armFade = this.armPrev ? 0 : 1
      this.armName = clip!; this.armT = Math.random() * (this.armClip(clip!)?.clip.duration ?? 1)
    }
    if (this.armW < 0.01 || !this.armName) return
    this.armFade = Math.min(1, this.armFade + dt * 5)
    const cur = this.armClip(this.armName)
    if (!cur) return
    const legs = this.body.action(this.clip)
    const ld = legs?.getClip().duration ?? 0
    const st = STRIDE[this.states.state] && legs && ld > 0
    if (st) {
      // phase-lock to the legs: the left arm forward with the right leg, as in the arm clip's own walk
      const ph = (((legs!.time % ld) + ld) % ld) / ld
      const off = this.offset(this.clip, this.armName)
      this.armT = (((ph + off) % 1) + 1) % 1 * cur.clip.duration
    } else this.armT = (this.armT + dt * rate) % cur.clip.duration
    this.armPrevT += dt * rate
    const prev = this.armFade < 1 ? this.armClip(this.armPrev) : null
    for (const t of cur.tracks) {
      const now = _q.fromArray(t.i.evaluate(this.armT) as unknown as number[])
      if (prev) {
        const pt = prev.tracks.find((x) => x.bone === t.bone)
        if (pt) now.copy(_q2.fromArray(pt.i.evaluate(this.armPrevT % prev.clip.duration) as unknown as number[]).slerp(now, this.armFade))
      }
      this.body.setLocal(t.bone, _q2.copy(t.bone.quaternion).slerp(now, this.armW))
    }
  }

  private armClip(name: string): ArmClip | null {
    if (!name) return null
    let a = this.armClips.get(name)
    if (a) return a
    const clip = this.body.c.clips.get(name)
    if (!clip) return null
    const tracks: ArmTrack[] = []
    for (const tr of clip.tracks) {
      const [bone, prop] = tr.name.split('.')
      if (prop !== 'quaternion' || !ARM.test(bone)) continue
      const b = this.body.bone(bone)
      if (b) tracks.push({ bone: b, i: tr.createInterpolant() })
    }
    a = { clip, tracks }
    this.armClips.set(name, a)
    return a
  }

  /**
   * The phase offset (0..1) that lines the arm clip's walk up with the legs clip's: the shift with the best match of
   * (left thigh - right thigh) swing between the two, worked out once per pair from the thigh tracks.
   */
  private offset(legs: string, arms: string): number {
    const key = legs + '|' + arms
    const hit = this.offsets.get(key)
    if (hit !== undefined) return hit
    const swing = (name: string): THREE.Vector3[] | null => {
      const clip = this.body.c.clips.get(name)
      const L = clip?.tracks.find((t) => t.name === 'thigh_l.quaternion'), R = clip?.tracks.find((t) => t.name === 'thigh_r.quaternion')
      const cl = this.body.bone('calf_l'), cr = this.body.bone('calf_r')
      if (!clip || !L || !R || !cl || !cr) return null
      const il = L.createInterpolant(), ir = R.createInterpolant()
      const out: THREE.Vector3[] = []
      for (let k = 0; k < 32; k++) {
        const t = (k / 32) * clip.duration
        const a = _v.copy(cl.position).normalize().applyQuaternion(_q.fromArray(il.evaluate(t) as unknown as number[]))
        const b = _w.copy(cr.position).normalize().applyQuaternion(_q.fromArray(ir.evaluate(t) as unknown as number[]))
        out.push(a.clone().sub(b))
      }
      return out
    }
    const a = swing(legs), b = swing(arms)
    let best = 0
    if (a && b) {
      let top = -Infinity
      for (let s = 0; s < 32; s++) {
        let sum = 0
        for (let k = 0; k < 32; k++) sum += a[k].dot(b[(k + s) % 32])
        if (sum > top) { top = sum; best = s / 32 }
      }
    }
    this.offsets.set(key, best)
    return best
  }
}
