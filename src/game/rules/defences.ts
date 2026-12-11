// Defences you place (plan Step 80): plain rules, tested. On the day screen (Base tab) you put defences in fixed
// sockets: out in no-man's-land a wire belt, a sandbag wall, a minefield or a petrol pit; on the fire step a third
// mounted gun. They are built from the section's supplies, wear down in the night (zombies tear the wire, claw the
// bags, set off the mines, the gun wears as it fires and is clawed at) and cost materials to put right again.
// Zombies are slowed through wire, steer round a sandbag wall (or claw through it when it's in the way), walk into
// a petrol pit and set it alight.

import type { Stock } from './supplies.ts'

export type DefenceId = 'wire' | 'sandbags' | 'mines' | 'petrol' | 'gun'
export const DEFENCE_IDS: DefenceId[] = ['wire', 'sandbags', 'mines', 'petrol', 'gun']

export interface Placed { s: number; id: DefenceId; hp: number }

export interface Socket { x: number; z: number; field: boolean }

/** Tim: what each costs and does, and where the sockets are. Metres, seconds, health points (100 = new). */
export const DEFENCES = {
  kinds: {
    wire: {
      name: 'Wire belt', cost: { materials: 6 } as Partial<Stock>, does: 'slows them while they tear through it',
      /** Half its width and depth (m); how slow they go in it; health lost each second for each zombie in it. */
      half: [5, 0.8] as [number, number], slow: 0.4, wear: 4,
    },
    sandbags: {
      name: 'Sandbag wall', cost: { materials: 8 } as Partial<Stock>, does: 'they go round it, or claw through',
      /** Half its width and depth (m); how far ahead of it they start to steer round (only those coming at its outer
       *  part: `middle` of the half width in the centre claw straight through); health lost per zombie a second at it. */
      half: [3.2, 0.45] as [number, number], look: 4, middle: 0.45, wear: 7,
    },
    mines: {
      name: 'Minefield', cost: { materials: 2, ammo: 40 } as Partial<Stock>, does: 'four spring mines in the mud',
      /** Mines laid and how far apart (m). Health is the share of them still in the ground. */
      count: 4, spread: 2.6,
    },
    petrol: {
      name: 'Petrol pit', cost: { materials: 2, fuel: 3 } as Partial<Stock>, does: 'lights when they walk in, and burns',
      /** Radius (m); seconds it burns once lit; damage a second to a zombie in it; health it loses each time it's lit. */
      r: 2.2, burn: 12, dps: 40, perLight: 50,
    },
    gun: {
      name: 'Mounted gun', cost: { materials: 10, ammo: 150 } as Partial<Stock>, does: 'a third machine gun on the fire step',
      /** Health lost for each round it fires, and each second for each zombie within `claw` m of it. */
      fireWear: 0.04, clawWear: 6, claw: 1.8,
    },
  },
  /** Field sockets (between the wire lines; not in front of the ladders over the top) and the gun's place on the fire step. */
  sockets: [
    { x: -36, z: -17, field: true }, { x: -9, z: -17, field: true }, { x: 14, z: -17, field: true }, { x: 40, z: -17, field: true },
    { x: -30, z: -10, field: true }, { x: 32, z: -10, field: true },
    { x: -17.6, z: 0, field: false },
  ] as Socket[],
  /** Repairs cost this share of the price for all the health lost (rounded up). */
  repairShare: 0.8,
}

export function canBe(s: number, id: DefenceId): boolean {
  const k = DEFENCES.sockets[s]
  return !!k && (id === 'gun' ? !k.field : k.field)
}

const scale = (c: Partial<Stock>, f: number): Partial<Stock> => {
  const o: Partial<Stock> = {}
  for (const [k, v] of Object.entries(c) as [keyof Stock, number][]) { const n = Math.ceil(v * f - 1e-9); if (n > 0) o[k] = n }
  return o
}
export const afford = (have: Stock, c: Partial<Stock>): boolean => (Object.entries(c) as [keyof Stock, number][]).every(([k, v]) => have[k] >= v)
export const pay = (have: Stock, c: Partial<Stock>): Stock => {
  const o = { ...have }
  for (const [k, v] of Object.entries(c) as [keyof Stock, number][]) o[k] -= v
  return o
}

/** Why it can't go in socket `s` ('' if it can). */
export function whyNotPlace(list: Placed[], s: number, id: DefenceId, stock: Stock): string {
  if (!canBe(s, id)) return id === 'gun' ? 'Only on the fire step' : 'Only out in the field'
  if (list.some((p) => p.s === s)) return 'Something is there already'
  return afford(stock, DEFENCES.kinds[id].cost) ? '' : 'Not enough supplies'
}

/** Put it in: the new list and stock (null if it can't). */
export function place(list: Placed[], s: number, id: DefenceId, stock: Stock): { list: Placed[]; stock: Stock } | null {
  if (whyNotPlace(list, s, id, stock)) return null
  return { list: [...list, { s, id, hp: 100 }], stock: pay(stock, DEFENCES.kinds[id].cost) }
}

/** What putting it right costs (nothing if it's whole). */
export function repairCost(p: Placed): Partial<Stock> {
  const lost = (100 - p.hp) / 100
  return lost <= 0 ? {} : scale(DEFENCES.kinds[p.id].cost, lost * DEFENCES.repairShare)
}

export function repair(list: Placed[], s: number, stock: Stock): { list: Placed[]; stock: Stock } | null {
  const p = list.find((q) => q.s === s)
  if (!p || p.hp >= 100) return null
  const c = repairCost(p)
  if (!afford(stock, c)) return null
  return { list: list.map((q) => (q === p ? { ...q, hp: 100 } : q)), stock: pay(stock, c) }
}

/** Take some health off; true when this wore it out. */
export function wear(p: Placed, n: number): boolean {
  if (p.hp <= 0 || n <= 0) return false
  p.hp = Math.max(0, p.hp - n)
  return p.hp === 0
}

/** Inside a wire belt's or sandbag wall's box? */
export function inBox(p: Placed, x: number, z: number, pad = 0): boolean {
  if (p.id !== 'wire' && p.id !== 'sandbags') return false
  const k = DEFENCES.sockets[p.s], [hx, hz] = DEFENCES.kinds[p.id].half
  return Math.abs(x - k.x) < hx + pad && Math.abs(z - k.z) < hz + pad
}

/** A zombie crossing no-man's-land (heading +z) at x, z: a sideways nudge (round the ends of sandbag walls; at the
 *  middle they claw through) and how slow it goes. */
export function steer(list: Placed[], x: number, z: number): [number, number] {
  let nudge = 0, slow = 1
  for (const p of list) {
    if (p.hp <= 0) continue
    const k = DEFENCES.sockets[p.s]
    if (p.id === 'wire' && inBox(p, x, z)) slow *= DEFENCES.kinds.wire.slow
    if (p.id === 'sandbags') {
      const [hx, hz] = DEFENCES.kinds.sandbags.half
      const before = k.z - hz - z // how far short of the wall (it's coming toward +z)
      const off = Math.abs(x - k.x)
      if (before > -hz && before < DEFENCES.kinds.sandbags.look && off > hx * DEFENCES.kinds.sandbags.middle && off < hx + 0.6) nudge += (x >= k.x ? 1 : -1) * 1.4
    }
  }
  return [nudge, slow]
}

/** Out of a standing sandbag wall: pushed back to the face it came at (true if it was in it: it's clawing). */
export function pushOut(list: Placed[], pos: { x: number; z: number }): boolean {
  for (const p of list) {
    if (p.id !== 'sandbags' || p.hp <= 0 || !inBox(p, pos.x, pos.z, 0.25)) continue
    const k = DEFENCES.sockets[p.s], [, hz] = DEFENCES.kinds.sandbags.half
    pos.z = pos.z < k.z ? k.z - hz - 0.25 : k.z + hz + 0.25
    return true
  }
  return false
}

/** Where a minefield's mines go. */
export function minesAt(s: number): [number, number][] {
  const k = DEFENCES.sockets[s], m = DEFENCES.kinds.mines
  return Array.from({ length: m.count }, (_, i) => [k.x + (i - (m.count - 1) / 2) * m.spread, k.z + (i % 2 ? 0.9 : -0.9)] as [number, number])
}

export function inPit(p: Placed, x: number, z: number): boolean {
  const k = DEFENCES.sockets[p.s]
  return p.id === 'petrol' && Math.hypot(x - k.x, z - k.z) < DEFENCES.kinds.petrol.r
}

export function where(s: number): string {
  const k = DEFENCES.sockets[s]
  if (!k.field) return 'fire step, west of the comm trench'
  return `${k.z < -14 ? 'second' : 'first'} wire gap, ${k.x < 0 ? 'west' : 'east'} (${Math.abs(Math.round(k.x))} m)`
}

export function loadDefences(raw: unknown): Placed[] {
  if (!Array.isArray(raw)) return []
  const out: Placed[] = []
  for (const r of raw) {
    const p = r as Partial<Placed>
    if (typeof p?.s !== 'number' || !DEFENCE_IDS.includes(p.id as DefenceId) || !canBe(p.s, p.id as DefenceId) || out.some((q) => q.s === p.s)) continue
    out.push({ s: p.s, id: p.id as DefenceId, hp: Math.max(0, Math.min(100, Number(p.hp) || 0)) })
  }
  return out
}
