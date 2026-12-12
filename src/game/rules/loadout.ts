// Hold the Line loadout (plan Step 91.1): the guns you start with. Everyone starts with the service rifle and the
// revolver; holding out longer (your best round) and some medals unlock other choices for each slot, picked on
// the mode screen and kept in the save file. The Daily Challenge always starts with the standard kit (the same for
// everyone), and Last Stand keeps its own kit. Plain code: no three, no page. Tim: change the table.
import type { GunId } from './guns.ts'
import { MEDALS } from './medals.ts'

export type LoadSlot = 'long' | 'side'

/** Tim: each slot's choices, in the order shown. `best`: rounds held in Hold the Line to unlock; `medal`: a medal id
 *  (rules/medals.ts) that unlocks it. Neither: always open. The first choice of each slot is the standard kit. */
export const LOADOUT: Record<LoadSlot, { id: GunId; best?: number; medal?: string }[]> = {
  long: [
    { id: 'rifle' },
    { id: 'shotgun', best: 8 },
    { id: 'scoped', medal: 'dead_eye' },
    { id: 'smg', medal: 'twenty' },
  ],
  side: [
    { id: 'pistol' },
    { id: 'semi', best: 5 },
  ],
}

export const SLOT_LABEL: Record<LoadSlot, string> = { long: 'Long gun', side: 'Sidearm' }
export const LOAD_SLOTS: LoadSlot[] = ['long', 'side']

export type Loadout = Record<LoadSlot, GunId>
export const STANDARD: Loadout = { long: LOADOUT.long[0].id, side: LOADOUT.side[0].id }

/** Why a choice is still locked ('' when open). */
export function lockedWhy(slot: LoadSlot, id: string, best: number, medals: readonly string[]): string {
  const c = LOADOUT[slot].find((x) => x.id === id)
  if (!c) return 'not a choice'
  if (c.best !== undefined && best < c.best) return `hold ${c.best} rounds`
  if (c.medal && !medals.includes(c.medal)) return `earn ${MEDALS.find((m) => m.id === c.medal)?.name ?? 'a medal'}`
  return ''
}

/** Any choice besides the standard kit open yet? (The mode screen shows the loadout once one is.) */
export function anyUnlocked(best: number, medals: readonly string[]): boolean {
  return LOAD_SLOTS.some((s) => LOADOUT[s].slice(1).some((c) => !lockedWhy(s, c.id, best, medals)))
}

/** A saved loadout made safe: unknown or still-locked choices fall back to the standard gun for that slot. */
export function cleanLoadout(raw: unknown, best: number, medals: readonly string[]): Loadout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = { ...STANDARD }
  for (const s of LOAD_SLOTS) {
    const id = r[s]
    if (typeof id === 'string' && LOADOUT[s].some((c) => c.id === id) && !lockedWhy(s, id, best, medals)) out[s] = id as GunId
  }
  return out
}

/** The guns to start a Hold the Line game with (in hand first), or null for the standard kit. */
export function startGuns(l: Loadout, daily: boolean): GunId[] | null {
  if (daily || (l.long === STANDARD.long && l.side === STANDARD.side)) return null
  return [l.long, l.side]
}
