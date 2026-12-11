// A small typed event bus (plan Step 6): systems tell each other what happened without knowing about each
// other. Pay, noise-hearing zombies, the tutorial, medals and the debug overlay all listen here.
// Plain code: no three, no page.

import { GUNS } from './rules/guns.ts'

export interface At { x: number; y: number; z: number }
export type By = 'player' | 'squad' | 'trap' | 'other'

export interface GameEvents {
  /** One trigger pull (a shotgun's pellets are one shot). `mounted`: from a mounted machine gun. */
  shotFired: { gun: string; at: At; mounted: boolean }
  /** A bullet or blow hit a zombie. `result`: hit, or the kill it caused. */
  zombieHit: { kind: string; part: string; weapon: string; by: By; result: 'hit' | 'kill' | 'head'; at: At; target?: number }
  zombieKilled: { kind: string; part: string; weapon: string; by: By; head: boolean; at: At }
  waveStart: { n: number; big: boolean; gas?: boolean }
  waveEnd: { n: number; breakSec: number }
  /** Last Stand (Step 56): a night begins at dusk / ends at dawn (`lost`: squad men lost that night). */
  nightStart: { night: number }
  dawn: { night: number; lost: number; kills: number }
  /** Step 59: a spot searched (`way`: careful or quick), and how many things were found. */
  searched: { spot: string; place: string; way: string; items: number }
  crafted: { recipe: string; item: string; n: number }
  droppedOff: { items: number; stored: number }
  built: { slot: number; facility: string; level: number }
  repaired: { weapon: string; cost: number }
  /** Step 73: a worn gun jammed; a worn blade snapped. */
  jammed: { weapon: string }
  broke: { weapon: string }
  /** Step 75: a skill went up a level. */
  skillUp: { who: string; skill: string; level: number }
  /** Step 76: an order given to a squad man (`who`). */
  ordered: { order: string; who: string }
  /** Step 77: you play as another man (day screen), or took over when you fell / turned. */
  playAs: { name: string }
  tookOver: { from: string; to: string; how: string }
  /** Step 78: a bitten squad man turned. */
  manTurned: { name: string }
  /** Step 79: a Stalker caught in the searchlight backed off. */
  lightScared: { kind: string }
  /** Step 80: a defence placed (or repaired) on the day screen, and one worn out in the night. */
  defencePlaced: { kind: string; socket: number; repair: boolean }
  defenceBroke: { kind: string; socket: number }
  /** Step 81: a raid target searched out and brought home; the Big Push at the small hours (out: you were still out there). */
  raidHome: { site: string }
  bigPush: { n: number; out: boolean }
  /** Step 83: a charge planted on a nest, and a nest blown up (`left`: how many still grow). */
  chargePlanted: { nest: string }
  nestDestroyed: { nest: string; left: number }
  /** Step 84: an order from HQ taken (or dropped) on the day screen, and judged at dawn. */
  orderTaken: { order: string; taken: boolean }
  orderJudged: { order: string; done: boolean; reward: string }
  /** Step 85: Last Stand won at dawn (how: 'nights' or 'nests'). */
  campaignWon: { how: string; nights: number }
  wounded: { part: string; kind: string; by: string }
  rotStart: { mode: string }
  rotCured: { by: string }
  turned: { mode: string }
  playerHurt: { dmg: number; hp: number }
  /** Down at 0 health (Hold the Line): crawling with the revolver until revived or bled out (Step 15). */
  playerDowned: { times: number }
  /** The Signal Quest's ending (Step 35). */
  signalSent: Record<string, never>
  /** A drop was taken (Step 31). */
  dropTaken: { kind: string; at: At }
  playerRevived: { by: string }
  /** Something loud enough for the dead to hear. `radius` (m): how far it carries; `loudness` 0..1 decides which sound wins. */
  noise: { at: At; radius: number; loudness: number; source: string }
  /** A Howler screamed (Step 50): the player near it is stunned (game.ts). */
  howl: { at: At }
  /** A Gasbag burst (Step 51): a gas cloud at `at`. */
  gasBurst: { at: At }
  /** A Stalker (Step 53): growled (its warning), or landed on the player and pinned them. */
  growl: { at: At }
  pinned: { at: At }
  /** The Brute (Step 54): it roared (a charge is coming), or its charge knocked the player down for `secs`. */
  roar: { at: At }
  knocked: { secs: number }
  /** The Mudborn (Step 55): it rose; it was hit (on a weak spot or the mud); a mud bomb burst; its wire caught the
   *  player (or missed); it died. */
  bossRise: { at: At }
  bossHit: { weak: boolean; weapon: string; at: At; killed: boolean }
  bossBomb: { at: At }
  bossLash: { caught: boolean }
  bossDead: { at: At }
  /** Pay changed (economy.ts): + earned, - spent; `total` after it. */
  pay: { amount: number; total: number; why: string }
}
export type EventName = keyof GameEvents

/** How far each sound carries (m) and how loud it is (0..1). Tim: change these. Guns by gun id. */
export const NOISE = {
  /** Each gun's noise lives in GUNS (Step 36); the mounted HMG's here. */
  gun: { ...Object.fromEntries(Object.values(GUNS).map((g) => [g.id, g.noise])), hmg: [150, 1] } as Record<string, [number, number]>,
  /** Unknown guns. */
  gunDefault: [100, 0.8] as [number, number],
  flare: [70, 0.5] as [number, number],
  shell: [90, 1] as [number, number],
  /** Moving (Step 12): how far each step carries [m, loudness]. */
  move: { sprint: [14, 0.3], walk: [6, 0.15], crouch: [2, 0.05], land: [8, 0.25], ladder: [5, 0.12] } as Record<string, [number, number]>,
  /** Seconds between footstep noises. */
  stepEvery: 0.45,
}

type Handler<K extends EventName> = (e: GameEvents[K]) => void

export class EventBus {
  private handlers = new Map<EventName, Set<Handler<EventName>>>()
  private any = new Set<(name: EventName, e: unknown) => void>()
  /** The last few events (newest last), for the ?debug overlay. */
  readonly recent: { name: EventName; e: unknown }[] = []
  keep = 5

  on<K extends EventName>(name: K, fn: Handler<K>): () => void {
    let s = this.handlers.get(name)
    if (!s) { s = new Set(); this.handlers.set(name, s) }
    s.add(fn as Handler<EventName>)
    return () => this.off(name, fn)
  }

  off<K extends EventName>(name: K, fn: Handler<K>): void { this.handlers.get(name)?.delete(fn as Handler<EventName>) }

  /** Hear every event (debug). */
  onAny(fn: (name: EventName, e: unknown) => void): () => void { this.any.add(fn); return () => this.any.delete(fn) }

  emit<K extends EventName>(name: K, e: GameEvents[K]): void {
    this.recent.push({ name, e })
    if (this.recent.length > this.keep) this.recent.shift()
    const s = this.handlers.get(name)
    if (s) for (const fn of [...s]) fn(e)
    for (const fn of this.any) fn(name, e)
  }

  clear(): void { this.handlers.clear(); this.any.clear(); this.recent.length = 0 }
}

/** The game's one bus. */
export const bus = new EventBus()

/** Copy a position (so a listener keeping it isn't surprised when a pooled vector moves). */
export const at = (p: At): At => ({ x: p.x, y: p.y, z: p.z })

/** A gunshot's noise. */
export function gunNoise(gun: string, p: At): GameEvents['noise'] {
  const [radius, loudness] = NOISE.gun[gun] ?? NOISE.gunDefault
  return { at: at(p), radius, loudness, source: gun }
}
