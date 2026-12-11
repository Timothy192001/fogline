// Last Stand's campaign (plan Step 56): nights in the line, a day between them, saved at the start of each day.
// Plain code: no three, no page; the store is handed in (save.ts's SafeStore), so it can be tested.
import type { KV } from '../save.ts'
import { roundMakeup, type Kind } from './rounds.ts'
import { newBase, loadBase, type BaseData } from '../base.ts'
import { loadHealth } from './aidpost.ts'
import { startStock, loadStock, SUPPLY_IDS, type Stock, type Supply } from './supplies.ts'
import { NESTS } from './nests.ts'
import { difficulty, toDifficulty, type DifficultyId } from './difficulty.ts'

/** Tim: change these. */
export const CAMPAIGN = {
  /** Where the campaign is saved (its own key, apart from Hold the Line's save file). */
  key: 'fogline.campaign.v1',
  /** Step 85: version 2 (saves from version 1 are moved on by `migrateCampaign`). */
  version: 2,
  /** How long a night lasts, dusk to dawn (s of play). */
  nightSec: 720,
  /** Nights in a campaign. The last one is the great Big Push (Step 85). */
  nights: 14,
  /** Step 85: the last night: how many come in its Big Push (instead of the usual), and when the Mudborn rises out of
   *  no-man's-land (share of the night). */
  finale: { push: 60, mudbornAt: 0.5 },
  /** The steady flow of zombies: seconds between two at the quietest (dusk, dawn) and the busiest (the small hours). */
  gap: { quiet: 7, busy: 2.2 },
  /** When the night is busiest (share of the night). */
  peakAt: 0.72,
  /** Night n is as tough as Hold the Line's wave `toughness.base + toughness.perNight * n` (health, makeup, specials). */
  toughness: { base: 1, perNight: 1.5 },
  /** No zombies for the first seconds of a night (time to get to the fire step). */
  calm: 20,
  /** Last part of the night: no new zombies, the light comes up (s). */
  dawnSec: 45,
}

export interface CampaignData {
  version: number
  /** The next night to fight (1 = the first). */
  night: number
  /** Squad men lost for good (their place in the squad, 0..23). */
  dead: number[]
  /** Zombies put down by the whole line over the campaign. */
  kills: number
  /** What the player carries (inventory.ts `toJSON()`, read back with `load()`), Step 58. */
  inv: unknown
  /** The section's supplies (Step 61), and what ran short last night. */
  supplies: Stock
  short: Supply[]
  /** Step 63: what lies in the supply dump's store (inventory.ts `toJSON()` shape). */
  store: unknown
  /** Step 64: the facilities in the base slots. */
  base: BaseData
  /** Step 65: each squad man's health (share of full) carried into the next night; missing = 1. */
  health: number[]
  /** Step 66: the guns carried (with mods), the blade, and every weapon's wear (workshop.ts `Wear`); game.ts reads it. */
  gear: unknown
  /** Step 68: the player's wounds kept over the day (only bites: wounds.ts `toJSON()`). */
  wounds: unknown
  /** Step 69: Trench Rot (how far along; -1 none). */
  rot: number
  /** Step 70: hunger, thirst and tiredness at the start of the next night (needs.ts). */
  needs: unknown
  /** Step 71: nerve at the start of the next night (0..100; -1: a fresh start). */
  nerve: number
  /** Step 74: the men of the section, by place in the line (people.ts). */
  people: unknown
  /** Step 75: your skills, and the skill a manual is teaching faster (and for how many more nights). */
  me: unknown
  /** Step 77: the men you were who fell (or turned), in order. */
  fallen: string[]
  /** Step 80: the defences placed in the sockets, and their health (rules/defences.ts `loadDefences`). */
  defences: unknown[]
  /** Step 81: tonight's raid targets (rules/raids.ts `loadRaids`), and how many raids have been brought home. */
  raids: string[]
  raidsDone: number
  /** Step 83: the nests blown up (rules/nests.ts ids). */
  nests: string[]
  /** Step 84: today's orders from HQ (rules/hq.ts), medals won, and what HQ said at the last dawn. */
  orders: unknown[]
  medals: number
  hqNote: string[]
  /** Step 84: a gun HQ sent, laid by the dump at the next dusk (rules/guns.ts id), or null. */
  hqGun: string | null
  /** Step 85: the night the last nest was blown up (0: not yet). Hold one more night after it and the campaign is won. */
  clearedOn: number
  /** Step 87: the difficulty the campaign was started on (kept for its whole run). */
  difficulty: DifficultyId
  /** Step 88: the section's men lost, by name, in order (for the end card), and HQ orders done. */
  lost?: string[]
  ordersDone?: number
}

export function newCampaign(): CampaignData {
  return { version: CAMPAIGN.version, night: 1, dead: [], kills: 0, inv: null, supplies: startStock(), short: [], store: null, base: newBase(), health: [], gear: null, wounds: [], rot: -1, needs: null, nerve: -1, people: [], me: null, fallen: [], defences: [], raids: [], raidsDone: 0, nests: [], orders: [], medals: 0, hqNote: [], hqGun: null, clearedOn: 0, difficulty: difficulty().id }
}

/** A night is over at dawn: the next one, the men lost so far (no repeats, sorted), and the kills added up. */
export function nightDone(c: CampaignData, deadNow: number[], kills: number): CampaignData {
  const dead = [...new Set([...c.dead, ...deadNow])].sort((a, b) => a - b)
  return { ...c, night: c.night + 1, dead, kills: c.kills + Math.max(0, Math.floor(kills)) }
}

/** Step 85: has the campaign been won at the dawn after night `held`? By the nights (the last one held), or by the
 *  nests (all gone, and a whole night held after the one they went on). */
export function won(held: number, clearedOn: number): 'nights' | 'nests' | null {
  if (held >= CAMPAIGN.nights) return 'nights'
  if (clearedOn > 0 && held > clearedOn) return 'nests'
  return null
}

/** Step 85: is night n the last one (the great Big Push, and the Mudborn)? */
export function isFinale(night: number): boolean { return night >= CAMPAIGN.nights }

/** Night n's toughness, as a Hold the Line wave number (rules/rounds.ts uses it for health, makeup and specials). */
export function nightWave(night: number): number {
  return Math.max(1, Math.round(CAMPAIGN.toughness.base + CAMPAIGN.toughness.perNight * (night - 1)))
}

/** Seconds between two zombies at time t (s) into the night: slow at dusk, quickest in the small hours, none at dawn. */
export function flowGap(t: number): number {
  const T = CAMPAIGN.nightSec
  if (t < CAMPAIGN.calm || t > T - CAMPAIGN.dawnSec) return Infinity
  const f = t / T, p = CAMPAIGN.peakAt
  const k = f < p ? f / p : Math.max(0, (1 - f) / (1 - p)) // 0 at the ends, 1 at the peak
  const s = k * k * (3 - 2 * k)
  return CAMPAIGN.gap.quiet + (CAMPAIGN.gap.busy - CAMPAIGN.gap.quiet) * s
}

/** The next batch of zombies for the flow (a wave's makeup at the night's toughness, shuffled by roundMakeup). */
export function flowBatch(night: number, rnd: () => number = Math.random): Kind[] {
  return roundMakeup(nightWave(night), rnd)
}

/** How dark it is at time t into the night (0 = dusk/dawn light, 1 = deepest night). Step 57 makes this beautiful. */
export function nightDark(t: number): number {
  const T = CAMPAIGN.nightSec, f = Math.min(1, Math.max(0, t / T))
  const dusk = Math.min(1, f / 0.15), dawn = Math.min(1, Math.max(0, (T - t) / CAMPAIGN.dawnSec))
  return Math.min(dusk, dawn)
}

/** "3:42" until dawn. */
export function clock(t: number): string {
  const s = Math.max(0, Math.ceil(CAMPAIGN.nightSec - t))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Bring any saved campaign up to the current shape; null if there is none worth keeping. Never throws. */
export function migrateCampaign(raw: unknown): CampaignData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<CampaignData>
  if (typeof r.night !== 'number' || !isFinite(r.night) || r.night < 1) return null
  const c = newCampaign()
  c.night = Math.floor(r.night)
  if (Array.isArray(r.dead)) c.dead = [...new Set(r.dead.filter((x) => Number.isInteger(x) && x >= 0 && x < 100))].sort((a, b) => a - b)
  if (typeof r.kills === 'number' && isFinite(r.kills)) c.kills = Math.max(0, Math.floor(r.kills))
  if (r.inv && typeof r.inv === 'object') c.inv = r.inv
  c.supplies = loadStock(r.supplies)
  if (r.store && typeof r.store === 'object') c.store = r.store
  c.base = loadBase(r.base)
  if (r.gear && typeof r.gear === 'object') c.gear = r.gear
  if (Array.isArray(r.wounds)) c.wounds = r.wounds
  if (r.needs && typeof r.needs === 'object') c.needs = r.needs
  if (typeof r.rot === 'number' && isFinite(r.rot)) c.rot = Math.max(-1, Math.min(1, r.rot))
  if (typeof r.nerve === 'number' && isFinite(r.nerve)) c.nerve = Math.max(-1, Math.min(100, r.nerve))
  if (Array.isArray(r.people)) c.people = r.people
  if (r.me && typeof r.me === 'object') c.me = r.me
  if (Array.isArray(r.nests)) c.nests = r.nests.filter((x): x is string => typeof x === 'string').slice(0, 10)
  if (Array.isArray(r.orders)) c.orders = r.orders.slice(0, 5)
  if (typeof r.medals === 'number' && isFinite(r.medals)) c.medals = Math.max(0, Math.floor(r.medals))
  if (Array.isArray(r.hqNote)) c.hqNote = r.hqNote.filter((x): x is string => typeof x === 'string').slice(0, 5)
  if (typeof r.hqGun === 'string') c.hqGun = r.hqGun
  c.difficulty = toDifficulty(r.difficulty) // Step 87: saves from before it were Hot Sector
  if (typeof r.clearedOn === 'number' && isFinite(r.clearedOn)) c.clearedOn = Math.max(0, Math.min(c.night, Math.floor(r.clearedOn)))
  // version 1 (Steps 56-84): no clearedOn; a save with every nest already gone counts them gone before this night
  if ((typeof r.version === 'number' ? r.version : 1) < 2 && c.nests.length >= NESTS.spots.length) c.clearedOn = Math.max(1, c.night - 1)
  if (Array.isArray(r.raids)) c.raids = r.raids.filter((x): x is string => typeof x === 'string').slice(0, 4)
  if (typeof r.raidsDone === 'number' && isFinite(r.raidsDone)) c.raidsDone = Math.max(0, Math.floor(r.raidsDone))
  if (Array.isArray(r.defences)) c.defences = r.defences.slice(0, 20)
  if (Array.isArray(r.fallen)) c.fallen = r.fallen.filter((x): x is string => typeof x === 'string').slice(0, 100)
  if (Array.isArray(r.health)) c.health = loadHealth(r.health, Math.min(100, r.health.length))
  if (Array.isArray(r.lost)) c.lost = r.lost.filter((x): x is string => typeof x === 'string').slice(0, 100) // Step 88
  if (typeof r.ordersDone === 'number' && isFinite(r.ordersDone)) c.ordersDone = Math.max(0, Math.floor(r.ordersDone))
  if (Array.isArray(r.short)) c.short = r.short.filter((x): x is Supply => (SUPPLY_IDS as string[]).includes(x as string))
  return c
}

/** The saved campaign: load, save (at the start of each day), wipe (lost or won). */
export class CampaignStore {
  private store: KV
  constructor(store: KV) { this.store = store }
  load(): CampaignData | null {
    try { return migrateCampaign(JSON.parse(this.store.getItem(CAMPAIGN.key) ?? 'null')) } catch { return null }
  }
  save(c: CampaignData): void { this.store.setItem(CAMPAIGN.key, JSON.stringify({ ...c, version: CAMPAIGN.version })) }
  wipe(): void { this.store.removeItem(CAMPAIGN.key) }
}
