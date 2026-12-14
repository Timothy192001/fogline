// Medals and unlocks (plan Step 86). Medals are earned for feats and only ever unlock looks: soldier faces,
// helmet covers, gun finishes and title-screen scenes. Nothing here makes you stronger. Also the lifetime
// records shown on the Records screen (best round, best campaign, total kills...).
// Plain code: no three, no page. Tim: change the tables below.

export type Slot = 'face' | 'helmet' | 'finish' | 'title'
export const SLOTS: Slot[] = ['face', 'helmet', 'finish', 'title']
export const SLOT_NAMES: Record<Slot, string> = { face: 'Soldier', helmet: 'Helmet cover', finish: 'Gun finish', title: 'Title scene' }

export interface Cosmetic {
  id: string
  slot: Slot
  name: string
  /** Faces: the soldier model you wear. */
  model?: string
}

/** Everything a medal can unlock. The first of each slot is the one everybody starts with. */
export const COSMETICS: Record<string, Cosmetic> = {
  face_hale: { id: 'face_hale', slot: 'face', name: 'Private Hale', model: 'models/eb_soldier.json' },
  face_mercer: { id: 'face_mercer', slot: 'face', name: 'Corporal Mercer', model: 'models/soldier_2.json' },
  face_okafor: { id: 'face_okafor', slot: 'face', name: 'Private Okafor', model: 'models/soldier_3.json' },
  face_byrne: { id: 'face_byrne', slot: 'face', name: 'Lance Corporal Byrne', model: 'models/soldier_4.json' },
  face_novak: { id: 'face_novak', slot: 'face', name: 'Sergeant Novak', model: 'models/soldier_5.json' },
  face_lin: { id: 'face_lin', slot: 'face', name: 'Private Lin', model: 'models/soldier_6.json' },
  helm_paint: { id: 'helm_paint', slot: 'helmet', name: 'Khaki paint' },
  helm_sacking: { id: 'helm_sacking', slot: 'helmet', name: 'Sacking cover' },
  helm_scrim: { id: 'helm_scrim', slot: 'helmet', name: 'Scrim netting' },
  helm_mud: { id: 'helm_mud', slot: 'helmet', name: 'Mud-caked' },
  fin_issue: { id: 'fin_issue', slot: 'finish', name: 'Army issue' },
  fin_blued: { id: 'fin_blued', slot: 'finish', name: 'Blued steel' },
  fin_oiled: { id: 'fin_oiled', slot: 'finish', name: 'Oiled walnut' },
  fin_trench: { id: 'fin_trench', slot: 'finish', name: 'Trench rust' },
  title_fog: { id: 'title_fog', slot: 'title', name: 'Into the fog' },
  title_flares: { id: 'title_flares', slot: 'title', name: 'Flares over the wire' },
  title_along: { id: 'title_along', slot: 'title', name: 'Along the line' },
}

export const DEFAULT_KIT: Record<Slot, string> = { face: 'face_hale', helmet: 'helm_paint', finish: 'fin_issue', title: 'title_fog' }

/** What has happened so far: this game's run, plus the lifetime totals. */
export interface Facts {
  mode: 'hold' | 'stand'
  /** Hold the Line: the most rounds held in a row without going down this game. */
  cleanRounds: number
  /** Rounds held this game. */
  rounds: number
  /** Head-shot kills this game. */
  heads: number
  signal: boolean
  bossMelee: boolean
  /** Last Stand: nights held this campaign, and won. */
  nights: number
  won: boolean
  nests: number
  /** Lifetime kills (all games, this one included). */
  totalKills: number
}

/** Tim: the feats' numbers. */
export const MEDAL_RULES = { cleanRounds: 10, heads: 100, rounds: 20, totalKills: 1000, nights: 1, nests: 1 }

export interface MedalDef {
  id: string
  name: string
  /** How to earn it (shown on the Records screen, even before it is earned). */
  feat: string
  unlocks: string[]
  earned(f: Facts): boolean
}

const R = MEDAL_RULES
export const MEDALS: MedalDef[] = [
  { id: 'stood_fast', name: 'Stood Fast', feat: `Hold ${R.cleanRounds} rounds in a row without going down`, unlocks: ['helm_sacking'], earned: (f) => f.mode === 'hold' && f.cleanRounds >= R.cleanRounds },
  { id: 'despatches', name: 'Mentioned in Despatches', feat: 'Finish the Signal Quest', unlocks: ['title_flares'], earned: (f) => f.signal },
  { id: 'relieved', name: 'Relieved', feat: 'Win Last Stand', unlocks: ['face_byrne', 'title_along'], earned: (f) => f.mode === 'stand' && f.won },
  { id: 'dead_eye', name: 'Dead Eye', feat: `${R.heads} head shots in one game`, unlocks: ['fin_blued'], earned: (f) => f.heads >= R.heads },
  { id: 'back_to_mud', name: 'Back to the Mud', feat: 'Kill the Mudborn with a melee blow', unlocks: ['helm_mud', 'fin_trench'], earned: (f) => f.bossMelee },
  { id: 'first_night', name: 'First Night', feat: 'Hold a whole night in Last Stand', unlocks: ['face_mercer'], earned: (f) => f.mode === 'stand' && f.nights >= R.nights },
  { id: 'twenty', name: 'Twenty Rounds', feat: `Hold ${R.rounds} rounds in Hold the Line`, unlocks: ['face_okafor'], earned: (f) => f.mode === 'hold' && f.rounds >= R.rounds },
  { id: 'thousand', name: 'A Thousand Dead', feat: `${R.totalKills.toLocaleString('en-GB')} kills over all your games`, unlocks: ['face_novak', 'fin_oiled'], earned: (f) => f.totalKills >= R.totalKills },
  { id: 'sapper', name: 'Sapper', feat: 'Blow up a nest in Last Stand', unlocks: ['face_lin', 'helm_scrim'], earned: (f) => f.nests >= R.nests },
]
export const MEDAL_BY_ID: Record<string, MedalDef> = Object.fromEntries(MEDALS.map((m) => [m.id, m]))

export function newFacts(mode: 'hold' | 'stand', totalKills = 0): Facts {
  return { mode, cleanRounds: 0, rounds: 0, heads: 0, signal: false, bossMelee: false, nights: 0, won: false, nests: 0, totalKills }
}

/** Medals the facts earn that `have` doesn't hold yet, in table order. */
export function newMedals(have: readonly string[], f: Facts): MedalDef[] {
  return MEDALS.filter((m) => !have.includes(m.id) && m.earned(f))
}

/** Every look the medals held unlock (the starting ones included). */
export function unlockedSet(medals: readonly string[]): Set<string> {
  const s = new Set(Object.values(DEFAULT_KIT))
  for (const id of medals) for (const u of MEDAL_BY_ID[id]?.unlocks ?? []) s.add(u)
  return s
}

/** A saved kit made safe: unknown, wrong-slot or locked picks fall back to the starting look. */
export function cleanKit(kit: Partial<Record<string, unknown>> | null | undefined, medals: readonly string[]): Record<Slot, string> {
  const open = unlockedSet(medals), out = { ...DEFAULT_KIT }
  for (const slot of SLOTS) {
    const v = kit?.[slot]
    if (typeof v === 'string' && COSMETICS[v]?.slot === slot && open.has(v)) out[slot] = v
  }
  return out
}

/** Wear `id` (in its own slot); null if it's unknown or still locked. */
export function equip(kit: Record<Slot, string>, id: string, medals: readonly string[]): Record<Slot, string> | null {
  const c = COSMETICS[id]
  if (!c || !unlockedSet(medals).has(id)) return null
  return { ...kit, [c.slot]: id }
}

/** Lifetime records kept in the save file's `records` (best round lives in `best`). */
export const RECORD_KEYS = ['games', 'kills', 'heads', 'bestNights', 'wins', 'nests'] as const
export type RecordKey = (typeof RECORD_KEYS)[number]

/** What one finished game (or campaign night) adds to the records. */
export interface RunTotals { kills: number; heads: number; nights?: number; won?: boolean; nests?: number; game?: boolean }

/** Add a run's totals to the records (counts add up; best nights keeps the highest). Returns a new object. */
export function addRecords(rec: Readonly<Record<string, number>>, r: RunTotals): Record<string, number> {
  const n = (k: RecordKey) => rec[k] ?? 0
  return {
    ...rec,
    games: n('games') + (r.game ? 1 : 0),
    kills: n('kills') + Math.max(0, r.kills),
    heads: n('heads') + Math.max(0, r.heads),
    bestNights: Math.max(n('bestNights'), r.nights ?? 0),
    wins: n('wins') + (r.won ? 1 : 0),
    nests: n('nests') + Math.max(0, r.nests ?? 0),
  }
}
