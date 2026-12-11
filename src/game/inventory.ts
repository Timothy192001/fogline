// What the player carries (plan Step 58): items with weight and stack size, a carry limit (18 kg, more with a pack),
// slowed down when over it. Guns and the rounds loaded in them are weighed too (the game hands those in).
// Plain code: no three, no page, so it can be tested.

export type ItemType = 'weapon' | 'ammo' | 'medical' | 'food' | 'material' | 'kit' | 'quest'

export type ItemId =
  | 'rifleRounds' | 'pistolRounds' | 'shells'
  | 'bandage' | 'splint' | 'medicine' | 'serum' | 'sample'
  | 'ration' | 'water' | 'rum'
  | 'cloth' | 'rag' | 'bottle' | 'petrol' | 'explosive' | 'timer' | 'sack' | 'wire' | 'timber' | 'casings' | 'powder' | 'lead' | 'scrap'
  | 'petrolBomb' | 'demoCharge' | 'sandbag' | 'wireCoil' | 'repairKit' | 'cleaningKit'
  | 'haversack' | 'largePack' | 'manual'
  | 'dispatch'

export interface ItemDef {
  name: string
  type: ItemType
  /** Weight of one (kg). */
  kg: number
  /** Most in one stack. */
  stack: number
  /** What it's for, one line. */
  note: string
}

/** Every item. Tim: change these. */
export const ITEMS: Record<ItemId, ItemDef> = {
  rifleRounds: { name: 'Rifle rounds', type: 'ammo', kg: 0.025, stack: 100, note: 'Loose rounds: use to load them into a rifle you carry' },
  pistolRounds: { name: 'Pistol rounds', type: 'ammo', kg: 0.015, stack: 100, note: 'For the revolver and the pistol' },
  shells: { name: 'Shotgun shells', type: 'ammo', kg: 0.04, stack: 50, note: 'For the trench gun' },
  bandage: { name: 'Bandage', type: 'medical', kg: 0.1, stack: 10, note: 'Stops bleeding, patches you up' },
  splint: { name: 'Splint', type: 'medical', kg: 0.4, stack: 5, note: 'For a broken limb' },
  medicine: { name: 'Medicine', type: 'medical', kg: 0.3, stack: 10, note: 'Heals more than a bandage' },
  serum: { name: 'Serum', type: 'medical', kg: 0.2, stack: 5, note: 'Cures Trench Rot' },
  sample: { name: 'Tissue sample', type: 'quest', kg: 0.3, stack: 5, note: 'From a Howler or a Gasbag: the Aid Post makes serum from it' },
  ration: { name: 'Ration tin', type: 'food', kg: 0.5, stack: 10, note: 'Bully beef and biscuit' },
  water: { name: 'Water can', type: 'food', kg: 1.2, stack: 4, note: 'A drink of clean water' },
  rum: { name: 'Tot of rum', type: 'food', kg: 0.3, stack: 5, note: 'Steadies the nerves' },
  cloth: { name: 'Cloth', type: 'material', kg: 0.2, stack: 20, note: 'Bandages and rags' },
  rag: { name: 'Rag', type: 'material', kg: 0.1, stack: 20, note: 'A wick for a petrol bomb' },
  bottle: { name: 'Empty bottle', type: 'material', kg: 0.4, stack: 10, note: 'For a petrol bomb' },
  petrol: { name: 'Petrol tin', type: 'material', kg: 1, stack: 5, note: 'Fuel for petrol bombs' },
  explosive: { name: 'Explosive', type: 'material', kg: 1.5, stack: 5, note: 'For a demolition charge' },
  timer: { name: 'Timer', type: 'material', kg: 0.3, stack: 5, note: 'Clockwork fuse for a demolition charge' },
  sack: { name: 'Empty sack', type: 'material', kg: 0.3, stack: 20, note: 'Fill with earth for a sandbag' },
  wire: { name: 'Wire', type: 'material', kg: 1, stack: 10, note: 'Makes a wire coil' },
  timber: { name: 'Timber', type: 'material', kg: 2, stack: 10, note: 'For building' },
  casings: { name: 'Brass casings', type: 'material', kg: 0.01, stack: 200, note: 'Rifle rounds at the Workshop' },
  powder: { name: 'Powder', type: 'material', kg: 0.2, stack: 10, note: 'Rifle rounds at the Workshop' },
  lead: { name: 'Lead', type: 'material', kg: 0.5, stack: 10, note: 'Rifle rounds at the Workshop' },
  scrap: { name: 'Scrap metal', type: 'material', kg: 0.8, stack: 10, note: 'Repairs' },
  petrolBomb: { name: 'Petrol bomb', type: 'kit', kg: 0.7, stack: 5, note: 'Thrown, it bursts into flame' },
  demoCharge: { name: 'Demolition charge', type: 'kit', kg: 2.5, stack: 3, note: 'Blows a nest' },
  sandbag: { name: 'Sandbag', type: 'material', kg: 4, stack: 10, note: 'For defences' },
  wireCoil: { name: 'Wire coil', type: 'material', kg: 3, stack: 5, note: 'For the wire belts' },
  repairKit: { name: 'Repair kit', type: 'kit', kg: 0.8, stack: 5, note: 'Mends a gun or a blade' },
  cleaningKit: { name: 'Cleaning kit', type: 'kit', kg: 0.3, stack: 5, note: 'Keeps a gun from jamming' },
  haversack: { name: 'Haversack', type: 'kit', kg: 0.6, stack: 1, note: 'Wear it to carry more' },
  largePack: { name: 'Large pack', type: 'kit', kg: 1.5, stack: 1, note: 'Wear it to carry a lot more' },
  manual: { name: 'Training manual', type: 'kit', kg: 0.3, stack: 5, note: 'Learn a skill faster' },
  dispatch: { name: 'Dispatch case', type: 'quest', kg: 0.8, stack: 1, note: 'HQ wants this back' },
}

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[]

/** Carrying. Tim: change these. */
export const INVENTORY = {
  /** What you can carry before you slow down (kg). */
  carry: 18,
  /** What a worn pack adds (kg). */
  packs: { haversack: 6, largePack: 12 } as Record<'haversack' | 'largePack', number>,
  /** Over the limit: speed x (1 - slowPerKg x kg over), never below `minSpeed`. */
  slowPerKg: 0.05,
  minSpeed: 0.45,
  /** Guns' weight (kg), by gun id; anything not listed weighs `gunDefault`. */
  guns: { rifle: 4, pistol: 1.1, mg: 12, shotgun: 3.6, semi: 1, smg: 4.6, scoped: 5, flamer: 16, coil: 7 } as Record<string, number>,
  gunDefault: 4,
  /** Weight of one round in a carried gun, by its ammunition kind. */
  rounds: { rifle: 0.025, pistol: 0.015, shell: 0.04, drum: 0.025, fuel: 0.05, cell: 0.1 } as Record<string, number>,
  /** The order the screen groups things in, and their headings. */
  groups: [['weapon', 'Weapons'], ['ammo', 'Ammunition'], ['medical', 'Medical'], ['food', 'Food and drink'], ['kit', 'Kit'], ['material', 'Materials'], ['quest', 'Quest']] as [ItemType, string][],
}

export interface Stack { id: ItemId; n: number }

export type Pack = 'none' | 'haversack' | 'largePack'

export class Inventory {
  stacks: Stack[] = []
  /** The pack worn (it's in `stacks` too, so it's weighed). */
  pack: Pack = 'none'

  /** Add `n` of `id`, filling stacks then starting new ones. Never refuses (weight only slows you). Returns n. */
  add(id: ItemId, n = 1): number {
    if (!ITEMS[id] || !(n > 0)) return 0
    n = Math.floor(n)
    const max = ITEMS[id].stack
    let left = n
    for (const s of this.stacks) {
      if (s.id !== id || s.n >= max) continue
      const k = Math.min(left, max - s.n)
      s.n += k; left -= k
      if (!left) break
    }
    while (left > 0) { const k = Math.min(left, max); this.stacks.push({ id, n: k }); left -= k }
    return n
  }

  /** Take away up to `n` of `id` (from the last stacks first). Returns how many were taken. */
  remove(id: ItemId, n = 1): number {
    let left = Math.floor(n), took = 0
    for (let i = this.stacks.length - 1; i >= 0 && left > 0; i--) {
      const s = this.stacks[i]
      if (s.id !== id) continue
      const k = Math.min(left, s.n)
      s.n -= k; left -= k; took += k
      if (!s.n) this.stacks.splice(i, 1)
    }
    if (this.count(this.pack as ItemId) === 0 && this.pack !== 'none') this.pack = 'none' // the worn pack was dropped
    return took
  }

  count(id: ItemId): number {
    let n = 0
    for (const s of this.stacks) if (s.id === id) n += s.n
    return n
  }

  has(id: ItemId, n = 1): boolean { return this.count(id) >= n }

  /** Weight of the items (kg). */
  get itemsKg(): number {
    let kg = 0
    for (const s of this.stacks) kg += ITEMS[s.id].kg * s.n
    return kg
  }

  /** The carry limit (kg), with the pack worn. */
  get limit(): number { return INVENTORY.carry + (this.pack === 'none' ? 0 : INVENTORY.packs[this.pack]) }

  /** Wear a pack you carry ('none' takes it off). */
  wear(p: Pack): boolean {
    if (p !== 'none' && !this.has(p)) return false
    this.pack = p
    return true
  }

  /** What you carry, one row per item (stacks added up), grouped by type in the screen's order. */
  grouped(): { type: ItemType; label: string; items: { id: ItemId; n: number }[] }[] {
    const out: { type: ItemType; label: string; items: { id: ItemId; n: number }[] }[] = []
    for (const [type, label] of INVENTORY.groups) {
      const seen = new Map<ItemId, number>()
      for (const s of this.stacks) if (ITEMS[s.id].type === type) seen.set(s.id, (seen.get(s.id) ?? 0) + s.n)
      if (seen.size) out.push({ type, label, items: [...seen].map(([id, n]) => ({ id, n })) })
    }
    return out
  }

  /** For the save file. */
  toJSON(): { stacks: Stack[]; pack: Pack } { return { stacks: this.stacks.map((s) => ({ ...s })), pack: this.pack } }

  /** From a save file: unknown items and bad numbers are dropped. */
  load(raw: unknown): void {
    this.stacks = []; this.pack = 'none'
    if (!raw || typeof raw !== 'object') return
    const r = raw as { stacks?: unknown; pack?: unknown }
    if (Array.isArray(r.stacks)) for (const s of r.stacks) {
      const q = s as Partial<Stack>
      if (q && typeof q.id === 'string' && q.id in ITEMS && typeof q.n === 'number' && q.n > 0) this.add(q.id as ItemId, q.n)
    }
    if ((r.pack === 'haversack' || r.pack === 'largePack') && this.has(r.pack)) this.pack = r.pack
  }
}

/** Weight of the guns you carry and the rounds in them (kg). */
export function gunsKg(guns: { id: string; ammo: string; rounds: number }[]): number {
  let kg = 0
  for (const g of guns) kg += (INVENTORY.guns[g.id] ?? INVENTORY.gunDefault) + (INVENTORY.rounds[g.ammo] ?? 0.02) * Math.max(0, g.rounds)
  return kg
}

/** Speed multiplier for carrying `kg` with this limit (1 at or under it). */
export function speedFor(kg: number, limit: number): number {
  const over = kg - limit
  return over <= 0 ? 1 : Math.max(INVENTORY.minSpeed, 1 - INVENTORY.slowPerKg * over)
}
