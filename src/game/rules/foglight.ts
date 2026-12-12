// Fog and light (plan Step 96): the fog wall that rolls in at the start of each round (and in Last Stand at dusk and
// in the small hours), how visible the searchlight and flare beams are through the fog, and dawn (low warm light, the
// fog lifting) at the end of a Last Stand night and at the Signal Quest's ending.
// Plain code: no three, no page, so it can be tested (foglight.test.ts). The pictures are in game/foglight.ts.
import { CAMPAIGN } from './campaign.ts'
import { NIGHT } from './night.ts'

/** Tim: change these. */
export const FOGLIGHT = {
  wall: {
    /** Where the wall starts (z, far out in no-man's-land) and where it stops (z, just past the far wire). */
    from: -150, to: -24,
    /** Seconds to roll in to the wire, then to thin out into the ordinary fog. */
    rollSec: 18, settleSec: 12,
    /** Seconds to fade in at the far end. */
    fadeIn: 2.5,
    /** How much thicker the scene's fog gets as the wall arrives (x (1 + this * strength)), then settles back. */
    density: 0.35,
    /** Strength by round in Hold the Line: round 1, and (from `rounds` on) the most. */
    weak: 0.7, strong: 1.35, rounds: 13,
    /** The wall's puffs (one instanced draw): count per quality tier, size (m). */
    puffs: { low: 16, medium: 30, high: 44 },
    width: [26, 44] as [number, number], height: [15, 25] as [number, number],
    /** How bright the wall's moonlit top is (x the fog's colour), and its opacity at strength 1 (over 1 = denser puffs). */
    lift: 14, opacity: 1.3,
    /** How far the wall's colour is greyed (0 = the fog's own green, 1 = plain grey). */
    grey: 0.4,
  },
  /** Last Stand: walls roll in at these points of the night (share of the night) with these strengths; the small hours
   *  also keep the fog thicker (x (1 + smallFog)) until dawn. */
  stand: { at: [0.015, NIGHT.phases.smallHours] as number[], strength: [0.8, 1.5] as number[], smallFog: 0.22 },
  beams: {
    /** Beams show more in thick fog: gain = density / ref, kept between min and max. */
    ref: 0.013, min: 0.55, max: 1.7,
    /** The searchlight's cone brightness, and its lens glow (size m, brightness). */
    search: 0.36, lens: { size: 3.2, glow: 0.8 },
    /** The flare's shaft of light down to the ground: brightness, and the width at the ground (m). */
    flare: 0.3, flareWidth: 26,
    /** Beams fade in and out over this long (s): never a flash. */
    fade: 0.6,
  },
  dawn: {
    /** How much of the fog lifts at full dawn (Last Stand's last minute, the Signal Quest's ending). */
    lift: 0.6, signalLift: 0.85,
    /** The Signal Quest's ending: how far toward Last Stand's dawn look (rules/night.ts STAND_DAWN) the sky goes, and
     *  the light on the field (sun and sky colours); the Last Stand night gets all of it. */
    signalMix: 0.7, signalLight: 0.35,
    /** The lifting fog bank rises this high (m) as it thins. */
    rise: 9,
  },
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k) }

export interface WallState {
  /** Where the wall's front is (z). */
  z: number
  /** How visible the wall is (0..1, x strength). */
  alpha: number
  /** Extra scene fog density share (0 = none). */
  density: number
  /** How far it has risen (m), for dawn. */
  rise: number
}

const NONE: WallState = { z: FOGLIGHT.wall.from, alpha: 0, density: 0, rise: 0 }

/** The wall `t` seconds after it started rolling, at `strength` (1 = a middling round). Rolls in fast and slows near
 *  the wire (ease out), shows most while rolling, and thins out over `settleSec` once it has arrived. */
export function wallAt(t: number, strength = 1): WallState {
  const W = FOGLIGHT.wall
  if (!(t >= 0) || t > W.rollSec + W.settleSec || strength <= 0) return NONE
  const p = clamp01(t / W.rollSec)
  const ease = 1 - (1 - p) * (1 - p)
  const z = W.from + (W.to - W.from) * ease
  const settle = smooth((t - W.rollSec) / W.settleSec)
  const alpha = smooth(t / W.fadeIn) * (1 - settle) * strength
  const density = W.density * strength * smooth(p * 1.25) * (1 - settle)
  return { z, alpha, density, rise: 0 }
}

/** Hold the Line: how strong the wall is in a round (thicker in later rounds). */
export function roundStrength(round: number): number {
  const W = FOGLIGHT.wall
  return W.weak + (W.strong - W.weak) * clamp01((round - 1) / Math.max(1, W.rounds - 1))
}

/** Last Stand: the wall at `nightT` seconds into the night (the latest one that has started). */
export function standWall(nightT: number): WallState {
  const S = FOGLIGHT.stand, T = CAMPAIGN.nightSec
  let best = NONE
  for (let i = 0; i < S.at.length; i++) {
    const w = wallAt(nightT - S.at[i] * T, S.strength[i] ?? 1)
    if (w.alpha > best.alpha || w.density > best.density) best = w
  }
  return best
}

/** Last Stand: how far into dawn (0..1), the same curve as the night's look (rules/night.ts lookAt). */
export function standDawn(nightT: number): number {
  const T = CAMPAIGN.nightSec
  return smooth((nightT - (T - CAMPAIGN.dawnSec)) / CAMPAIGN.dawnSec)
}

/** Last Stand: the small hours' thicker fog (x this on the scene fog), easing in and gone by dawn. */
export function smallHoursFog(nightT: number): number {
  const T = CAMPAIGN.nightSec, f = nightT / T
  const into = smooth((f - NIGHT.phases.smallHours) / NIGHT.blend.small)
  return 1 + FOGLIGHT.stand.smallFog * into * (1 - standDawn(nightT))
}

/** Dawn's fog bank: at dawn k (0..1) the fog lifts off the field: the bank rises and thins, the scene fog thins. */
export function dawnFog(k: number, signal = false): WallState & { mul: number } {
  const D = FOGLIGHT.dawn
  const e = smooth(k)
  return {
    z: (FOGLIGHT.wall.to + FOGLIGHT.wall.from) * 0.45,
    alpha: e * (1 - e) * 4 * 0.9, // shows while it lifts, gone at full light
    density: 0,
    rise: e * D.rise,
    mul: 1 - (signal ? D.signalLift : D.lift) * e,
  }
}

/** How visible beams are in fog of this density (1 = Hold the Line's first round). */
export function beamGain(density: number): number {
  const B = FOGLIGHT.beams
  return Math.min(B.max, Math.max(B.min, density / B.ref))
}

/** A beam's level eased toward `on` (0/1) at the fade rate: no instant flashes. */
export function beamFade(level: number, on: number, dt: number): number {
  const step = dt / Math.max(0.01, FOGLIGHT.beams.fade)
  return on > level ? Math.min(on, level + step) : Math.max(on, level - step)
}
