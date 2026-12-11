// The supply dump (plan Step 63): a pile of crates in the support line that holds everything the section owns.
// Drop off what you carry there: supplies (food, medicine, rounds, materials, fuel) go into the section's stock,
// other materials and finds go into the dump's store (taken back out on the day screen), your own kit stays on you.
// Plain code: no three, no page, so it can be tested.
import { ITEMS, type ItemId, type Stack } from '../inventory.ts'
import { worthOf, type Stock } from './supplies.ts'

/** Tim: change these. */
export const DUMP = {
  /** Where it stands on the support trench floor (x, z) and which way it faces. */
  at: [-12, 40.35] as [number, number],
  yaw: 0,
  /** How close you must be to use it (m). */
  reach: 1.8,
  /** Your own kit: never dropped off (you keep it for the night). Worn packs are kept too. */
  keep: ['bandage', 'splint', 'serum', 'petrolBomb', 'demoCharge', 'cleaningKit', 'repairKit', 'manual'] as ItemId[],
}

export interface DropOff {
  /** Added to the section's supplies. */
  add: Stock
  /** Put in the dump's store. */
  store: Stack[]
  /** Everything that leaves you (supplies and store together). */
  out: Stack[]
}

/** Sort what you carry for the dump. `worn`: the pack on your back (kept). */
export function dropOff(carried: Stack[], worn: string): DropOff {
  const tally = new Map<ItemId, number>()
  for (const s of carried) if (s.n > 0 && ITEMS[s.id]) tally.set(s.id, (tally.get(s.id) ?? 0) + s.n)
  const leave: Stack[] = []
  for (const [id, n] of tally) {
    if (DUMP.keep.includes(id)) continue
    if (id === worn) { if (n > 1) leave.push({ id, n: n - 1 }); continue }
    leave.push({ id, n })
  }
  const { add, used } = worthOf(leave)
  const supply = new Set(used.map((u) => u.id))
  const store = leave.filter((s) => !supply.has(s.id))
  return { add, store, out: leave }
}
