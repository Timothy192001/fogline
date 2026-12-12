// Genre C14 (pure): Holdfast's dead. Each kind runs on a Fogline zombie's logic (rules/zombies.ts and the special
// files) and carries the modern numbers on top. Two are new: the Listener (blind, hunts by sound, a grab kills
// unless you carry a knife, which breaks) and the Armoured (front armour: shoot the back or the legs).
import { ZOMBIES } from '../../game/rules/zombies.ts'
import type { Kind } from '../../game/rules/rounds.ts'
import { NIGHT } from './night.ts'

export type DeadId = 'walker' | 'runner' | 'crawler' | 'screecher' | 'bloater' | 'armoured' | 'listener' | 'nightrunner' | 'bulwark'

/** Tim: the modern dead. logic = the Fogline kind whose code moves it; hp/speed override it where set; recipe = its
 *  Character Forge look (recipes/genre/modern/). */
export const MODERN_DEAD: Record<DeadId, { name: string; logic: Kind | 'mudborn'; hp?: number; speed?: [number, number]; recipe: string; does: string }> = {
  walker: { name: 'Walker', logic: 'shambler', recipe: 'civ', does: 'the shambling many' },
  runner: { name: 'Runner', logic: 'runner', recipe: 'civ', does: 'fast, weaker' },
  crawler: { name: 'Crawler', logic: 'crawler', recipe: 'civ', does: 'low and quiet' },
  screecher: { name: 'Screecher', logic: 'howler', recipe: 'civ', does: 'screams: stuns you and calls others' },
  bloater: { name: 'Bloater', logic: 'gasbag', recipe: 'civ', does: 'bursts in gas; 300 damage to walls within 4 m' },
  armoured: { name: 'Armoured', logic: 'tank', hp: 520, recipe: 'riot', does: 'riot armour in front: shoot the back or the legs' },
  listener: { name: 'Listener', logic: 'stalker', hp: 260, speed: [1.6, 2.0], recipe: 'civ', does: 'blind; hunts by sound; its grab kills unless you carry a knife' },
  nightrunner: { name: 'Nightrunner', logic: 'runner', hp: NIGHT.runner.hp, speed: [NIGHT.runner.speed, NIGHT.runner.speed], recipe: 'civ', does: 'night only; sees 50 m in a cone, calls others; hates light' },
  bulwark: { name: 'The Bulwark', logic: 'mudborn', recipe: 'riot', does: 'day 30: a huge armoured mass of bodies' },
}
export const DEAD_IDS = Object.keys(MODERN_DEAD) as DeadId[]

export function deadHp(id: DeadId): number {
  const d = MODERN_DEAD[id]
  if (d.hp) return d.hp
  return d.logic === 'mudborn' ? 0 : ZOMBIES.hp[d.logic]
}

/** Tim: Armoured front armour (share of damage that gets through from the front, and the front arc in degrees). */
export const ARMOUR = { frontShare: 0.15, frontArcDeg: 120 }
/** Damage share for a hit on an Armoured. `fromYaw`: where the shot comes from, relative to where it faces (0 = head-on). */
export function armourShare(fromYaw: number, part: 'head' | 'body' | 'limb'): number {
  if (part === 'limb') return 1
  let a = Math.abs(((fromYaw % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI)
  a = (a * 180) / Math.PI
  return a <= ARMOUR.frontArcDeg / 2 ? ARMOUR.frontShare : 1
}

/** Tim: the Listener. It hears a noise within its radius x loudness, and creeps toward the newest one. */
export const LISTENER = { hearM: 40, forgetSec: 8 }
export function listenerHears(l: { x: number; z: number }, n: { x: number; z: number; radius: number; loudness: number }): boolean {
  return Math.hypot(n.x - l.x, n.z - l.z) <= Math.min(LISTENER.hearM, n.radius) * Math.max(0.2, n.loudness) + 2
}
/** The Listener's grab: a kill, unless you carry a knife (it saves you once and breaks). */
export function listenerGrab(knives: number): { dead: boolean; knivesLeft: number } {
  return knives > 0 ? { dead: false, knivesLeft: knives - 1 } : { dead: true, knivesLeft: 0 }
}
