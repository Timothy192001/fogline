// Shared movement feel for everyone on the line: the player (third.ts), the squad and the zombies.
// Elemental Bastions' locomotion rules, cut down to what these clips need: the clip's stride is matched
// to the real ground speed (no sliding feet), switches within the walk / jog / sprint family keep the
// stride phase (no skipped step), standing turns are stepped instead of spun on the spot, and anyone
// standing breathes. State per body lives in a WeakMap, so callers need no new fields.
import * as THREE from 'three'
import type { Body } from './body.ts'

export const GAIT = {
  /** Ground speed of each clip at timeScale 1 (m/s), measured from the UAL clips' root travel. */
  walk: 1.45,
  jog: 3.4,
  sprint: 5.6,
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
const LOCO = new Set(['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop'])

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

/** Chest breathing on top of whatever the mixer posed (call after `body.update`). `k` 0..1 scales it. */
export function breathe(b: Body, dt: number, k = 1): void {
  const s = state(b)
  s.clock += dt
  const spine = b.bone('spine_03')
  if (!spine || k <= 0) return
  spine.rotation.x -= Math.sin(((s.clock + s.phase) * Math.PI * 2) / GAIT.breath) * GAIT.breathAmp * k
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
export function walkGait(b: Body, speed: number): void {
  const g = strideFor(speed, false)
  if (!g) {
    // shuffling on the spot: the walk barely turning over, so it never freezes stiff
    playStride(b, 'Walk_Loop', 0.3, 0.3)
    return
  }
  playStride(b, g.clip, 0.3, THREE.MathUtils.clamp(g.ts, 0.3, 1.3))
}
