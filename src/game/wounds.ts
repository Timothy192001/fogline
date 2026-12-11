// Wounds (plan Step 68): a zombie's blow leaves a wound on the part it hit: a scratch (common), a cut (bleeds until
// bandaged) or a bite (rare; likelier on later rounds and nights and from Stalkers; Trench Rot follows, Step 69).
// Barbed wire scratches and cuts. Bandaging takes 3 s and stops the worst bleeding wound.
// Plain code: no three, no page, so it can be tested.

export type WoundKind = 'scratch' | 'cut' | 'bite'
export type Part = 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR'
export const PARTS: Part[] = ['head', 'torso', 'armL', 'armR', 'legL', 'legR']

/** Tim: change these. */
export const WOUNDS = {
  /** A zombie's blow: chance it's a cut, and a bite (round / night 1; bites grow each round up to `biteMax`). The rest are scratches. */
  cut: 0.25,
  bite: 0.03,
  bitePerRound: 0.004,
  biteMax: 0.12,
  /** A Stalker's pin bites this many times as often. */
  stalkerBite: 4,
  /** Barbed wire: chance a snag is a cut (else a scratch); only when it hurts. */
  wireCut: 0.3,
  /** Where blows land (weights). */
  parts: { head: 1, torso: 4, armL: 3, armR: 3, legL: 1.5, legR: 1.5 } as Record<Part, number>,
  /** Health lost a second by an open wound of each kind; all open wounds together at most `bleedMax`. */
  bleed: { scratch: 0, cut: 0.5, bite: 0.25 } as Record<WoundKind, number>,
  bleedMax: 2,
  /** An open cut clots on its own after this long (s); a bandage is much quicker. */
  clots: 75,
  /** Gone after (s): a scratch, a bandaged cut. Bites stay (Trench Rot, Step 69) until the Aid Post or serum. */
  scratchHeals: 60,
  bandagedHeals: 90,
  /** How long bandaging takes (s; no shooting meanwhile). What it heals is `USE.bandage` in game.ts. */
  bandageTime: 3,
  /** Most wounds kept (the oldest healed ones go first). */
  max: 8,
  /** Hold the Line: chance a zombie you kill leaves a bandage, and the price of one at the HQ dugout. */
  holdDrop: 0.03,
  price: 250,
}

export interface Wound { part: Part; kind: WoundKind; age: number; bandaged: boolean }

/** The kind of wound a zombie's blow leaves on round / night `round` (r: a 0..1 roll). */
export function woundKind(round: number, r: number, stalker = false): WoundKind {
  const bite = Math.min(WOUNDS.biteMax, WOUNDS.bite + WOUNDS.bitePerRound * Math.max(0, round - 1)) * (stalker ? WOUNDS.stalkerBite : 1)
  if (r < bite) return 'bite'
  if (r < bite + WOUNDS.cut) return 'cut'
  return 'scratch'
}

/** Where a blow lands (r: a 0..1 roll). */
export function woundPart(r: number): Part {
  let total = 0
  for (const p of PARTS) total += WOUNDS.parts[p]
  let x = r * total
  for (const p of PARTS) { x -= WOUNDS.parts[p]; if (x < 0) return p }
  return 'torso'
}

const OPEN_ORDER: WoundKind[] = ['cut', 'bite', 'scratch']

export class Wounds {
  list: Wound[] = []

  add(part: Part, kind: WoundKind): Wound {
    const w = { part, kind, age: 0, bandaged: false }
    this.list.push(w)
    while (this.list.length > WOUNDS.max) {
      const i = this.list.findIndex((x) => x.kind !== 'bite')
      this.list.splice(i >= 0 ? i : 0, 1)
    }
    return w
  }

  /** Health lost a second from open wounds. */
  get bleed(): number {
    let b = 0
    for (const w of this.list) if (!w.bandaged) b += WOUNDS.bleed[w.kind]
    return Math.min(WOUNDS.bleedMax, b)
  }

  get bleeding(): boolean { return this.bleed > 0 }

  /** The wound a bandage would go on: an open cut, then an open bite, then a scratch; null if nothing's open. */
  worst(): Wound | null {
    for (const k of OPEN_ORDER) { const w = this.list.find((x) => x.kind === k && !x.bandaged); if (w) return w }
    return null
  }

  /** Bandage the worst open wound. Returns it (null: nothing to bandage). */
  bandage(): Wound | null {
    const w = this.worst()
    if (w) { w.bandaged = true; w.age = 0 }
    return w
  }

  /** Time passes: open cuts clot on their own, scratches and bandaged cuts heal and go. Bites stay. */
  update(dt: number): void {
    for (const w of this.list) {
      w.age += dt
      if (w.kind === 'cut' && !w.bandaged && w.age >= WOUNDS.clots) { w.bandaged = true; w.age = 0 }
    }
    this.list = this.list.filter((w) => w.kind === 'bite' || !(w.kind === 'scratch' ? w.age >= WOUNDS.scratchHeals : w.bandaged && w.age >= WOUNDS.bandagedHeals))
  }

  /** Dawn in Last Stand: you're patched up; only bites stay (bandaged). */
  dawn(): void { this.list = this.list.filter((w) => w.kind === 'bite').map((w) => ({ ...w, bandaged: true })) }

  clear(): void { this.list = [] }

  has(kind: WoundKind): boolean { return this.list.some((w) => w.kind === kind) }

  toJSON(): Wound[] { return this.list.map((w) => ({ ...w })) }

  load(raw: unknown): void {
    this.list = []
    if (!Array.isArray(raw)) return
    for (const x of raw) {
      const w = x as Partial<Wound>
      if (w && PARTS.includes(w.part as Part) && (w.kind === 'scratch' || w.kind === 'cut' || w.kind === 'bite')) this.add(w.part as Part, w.kind).bandaged = !!w.bandaged
    }
  }
}
