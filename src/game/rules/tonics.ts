// Field Tonics (plan Step 29): plain rules, tested. Bottles in crates mounted on posts, one post in each area;
// each post's tonic is rolled per game from the six. They only work with the generator running. Drinking one
// changes how you play until you're downed, when you lose them all.

import { NET } from './trenchnet.ts'
import { DUGOUT } from './dugout.ts'
import { RUIN } from './ruin.ts'

export type TonicId = 'iron' | 'quick' | 'second' | 'legs' | 'mule' | 'steady'

export interface TonicDef {
  name: string
  cost: number
  /** What it does, for the prompt and the How to play page. */
  blurb: string
  /** Two letters on its HUD badge, and the badge (and bottle) colour. */
  short: string
  color: string
}

export interface TonicPost { area: string; x: number; z: number; facing: 'n' | 's' | 'e' | 'w' }

/** Tim: names, prices, what each does (the numbers in `effects`), and where the posts stand. */
export const TONICS = {
  list: {
    iron: { name: 'Iron Ration', cost: 2500, blurb: 'take two and a half times the hits before going down', short: 'IR', color: '#a8442e' },
    quick: { name: 'Quick Hands', cost: 3000, blurb: 'reload twice as fast', short: 'QH', color: '#3e7a52' },
    second: { name: 'Second Wind', cost: 500, blurb: 'get back up on your own, once', short: 'SW', color: '#c9a24a' },
    legs: { name: 'Long Legs', cost: 2000, blurb: 'sprint longer, get your breath back faster', short: 'LL', color: '#4a6aa8' },
    mule: { name: 'Pack Mule', cost: 4000, blurb: 'carry a third gun', short: 'PM', color: '#7a5a3a' },
    steady: { name: 'Steady Hand', cost: 2000, blurb: 'less sway and kick', short: 'SH', color: '#8a8a84' },
  } as Record<TonicId, TonicDef>,
  /** The numbers behind the blurbs. */
  numbers: { ironHurt: 1 / 2.5, quickReload: 0.5, legsDrain: 0.6, legsRefill: 1.7, muleCarry: 3, steadySway: 0.45, steadyKick: 0.55 },
  /** One post per area: the fire trench, the support line, the HQ dugout, the ruined farm. */
  posts: [
    { area: 'line', x: -38, z: 0.84, facing: 'n' },
    { area: 'support', x: NET.slots.tonic[0], z: NET.slots.tonic[1] + 0.12, facing: 'n' },
    { area: 'hq', x: DUGOUT.slots.tonic[0], z: DUGOUT.slots.tonic[1], facing: 'w' },
    { area: 'ruin', x: RUIN.slots.tonic[0], z: RUIN.slots.tonic[1], facing: 's' },
  ] as TonicPost[],
  /** Seconds the drink takes (the gun is down meanwhile). */
  drink: 1.4,
}

export const TONIC_IDS = Object.keys(TONICS.list) as TonicId[]

/** Which tonic stands on each post this game: all different, from the six. `rnd`: 0..1 rolls. */
export function rollPosts(rnd: () => number, n = TONICS.posts.length): TonicId[] {
  const pool = [...TONIC_IDS]
  const out: TonicId[] = []
  for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
  return out
}

export interface TonicEffects { hurtMul: number; reloadMul: number; drainMul: number; refillMul: number; carry: number; swayMul: number; kickMul: number; selfRevive: boolean }

export type BuyResult = 'drunk' | 'poor' | 'nopower' | 'have'

export class TonicSet {
  readonly have = new Set<TonicId>()
  /** Second Wind still unused (it's spent when it gets you up). */
  secondLeft = false

  buy(id: TonicId, spend: (cost: number) => boolean, powered: boolean): BuyResult {
    if (!powered) return 'nopower'
    if (this.have.has(id)) return 'have'
    if (!spend(TONICS.list[id].cost)) return 'poor'
    this.have.add(id)
    if (id === 'second') this.secondLeft = true
    return 'drunk'
  }

  /** Downed: every tonic is gone (Second Wind is used up getting you back up). */
  lose(): TonicId[] {
    const lost = [...this.have]
    this.have.clear()
    this.secondLeft = false
    return lost
  }

  effects(base = { carry: 2 }): TonicEffects {
    const N = TONICS.numbers, h = this.have
    return {
      hurtMul: h.has('iron') ? N.ironHurt : 1,
      reloadMul: h.has('quick') ? N.quickReload : 1,
      drainMul: h.has('legs') ? N.legsDrain : 1,
      refillMul: h.has('legs') ? N.legsRefill : 1,
      carry: h.has('mule') ? N.muleCarry : base.carry,
      swayMul: h.has('steady') ? N.steadySway : 1,
      kickMul: h.has('steady') ? N.steadyKick : 1,
      selfRevive: this.secondLeft,
    }
  }
}
