// Last Stand campaigns with no graphics (plan Step 98): the nights are fought by tools/sim.ts's Hold the Line model
// (`playGame` with a night: the flow, nests, the Big Push, the finale's Mudborn), and the days around them are played
// from the same rules files the game reads: supplies (rules/supplies.ts), finds (loot.ts), the base (base.ts:
// kitchen, Aid Post, workshop, bunks), healing (rules/aidpost.ts), nests and charges (rules/nests.ts, crafting.ts),
// new men (rules/people.ts), how a campaign is won (rules/campaign.ts). What it leaves out: reference/balance.md.
//
//   npm run sim -- stand 20          # 20 campaigns per difficulty, the typical player
//   npm run sim -- stand 20 steady 3 # another model, seed 3
//   TRACE=1 npm run sim -- stand 2   # every night of every campaign, one line each
import { playGame, PLAYER_MODELS, setSeed } from './sim.ts'
import { CAMPAIGN, won, isFinale } from '../src/game/rules/campaign.ts'
import { startStock, nightCost, spendNight, addStock, worthOf, SUPPLIES, type Stock } from '../src/game/rules/supplies.ts'
import { rollLoot, tableFor, type Table } from '../src/game/loot.ts'
import { RAIDS, RAID_IDS } from '../src/game/rules/raids.ts'
import { HQ } from '../src/game/rules/hq.ts'
import { newBase, order, finishWork, upkeep, levels, jobs, slotCount, slotSize, BASE, type BaseData, type FacilityId } from '../src/game/base.ts'
import { foodMul } from '../src/game/rules/kitchen.ts'
import { healDay, isWounded } from '../src/game/rules/aidpost.ts'
import { NESTS, nestsOn } from '../src/game/rules/nests.ts'
import { RECIPES } from '../src/game/crafting.ts'
import { newManDue } from '../src/game/rules/people.ts'
import { SEARCH } from '../src/game/rules/search.ts'
import { SQUAD } from '../src/game/rules/squad.ts'
import { DIFFICULTY_IDS, DIFFICULTY, setDifficulty } from '../src/game/rules/difficulty.ts'
import type { GunId } from '../src/game/rules/guns.ts'

/** Tim: how the simulated player runs the campaign. searches: spots searched each dusk, in this order (the fire
 *  trench's and support line's crates, the HQ dugout's shelves, then the packs out in no-man's-land); walk: seconds
 *  between two; builds: what they build, in order, whenever the section can pay for it; guns: found guns worth
 *  carrying, best first (the night model only knows the shotgun and the Lewis gun apart from the rifle). */
export const STAND_SIM = {
  searches: { typical: 9, steady: 12, good: 15, idle: 0 } as Record<string, number>,
  spots: [...Array(7).fill('trenchCrate'), 'officerDugout', 'officerDugout', ...Array(6).fill('deadSoldier')] as Table[],
  walk: 4,
  builds: ['kitchen', 'aidPost', 'workshop', 'shelter', 'kitchen', 'aidPost', 'bunks', 'shelter'] as FacilityId[],
  guns: ['mg', 'shotgun'] as GunId[],
  /** Chance a night they go on a raid and bring a target home (its bonus and its search spots), and the seconds out
   *  there (gun down); chance a day they carry out an HQ order and take the supplies reward (rules/hq.ts). */
  raids: { typical: 0.3, steady: 0.5, good: 0.7, idle: 0 } as Record<string, number>,
  raidSec: 120,
  orders: { typical: 0.4, steady: 0.6, good: 0.8, idle: 0 } as Record<string, number>,
}

export interface Campaign { won: 'nights' | 'nests' | null; nights: number; falls: number; menLeft: number; shortNights: number; nestsBlown: number; died: string }

/** One campaign on the current difficulty. */
export function playCampaign(model: string): Campaign {
  let supplies: Stock = startStock(), base: BaseData = newBase()
  const health: number[] = new Array(SQUAD.men).fill(1)
  const store: Record<string, number> = {}
  const gone: string[] = []
  const guns: GunId[] = []
  let short: string[] = [], clearedOn = 0, falls = 0, shortNights = 0, built = 0
  const searches = STAND_SIM.searches[model] ?? 9
  for (let night = 1; night <= CAMPAIGN.nights; night++) {
    // dusk: the men building tonight are off the line; hungry men start hurt
    const away = jobs(base).length * BASE.workers
    const men = health.map((h) => (h > 0 && short.includes('food') ? h * SUPPLIES.hungryHp : h))
    const offLine: number[] = []
    for (let i = men.length - 1; i >= 0 && offLine.length < away; i--) if (men[i] > 0) { offLine.push(i); men[i] = 0 }
    const nests = nestsOn(night, gone).length
    const blow = nests > 0 && (store.demoCharge ?? 0) > 0 && !isFinale(night)
    const raid = !isFinale(night) && rnd01() < (STAND_SIM.raids[model] ?? 0) ? RAID_IDS[Math.floor(rnd01() * RAID_IDS.length)] : null
    const r = playGame(model, { night, men, fire: short.includes('ammo') || supplies.ammo <= 0 ? SUPPLIES.outOfAmmoFire : 1, nests, blow, searchSec: searches * (SEARCH.time.quick + STAND_SIM.walk) + (raid ? STAND_SIM.raidSec : 0), guns }).night!
    falls += r.falls
    if (TRACE) console.log(`night ${night}: men in ${men.filter((h) => h > 0).length} (away ${offLine.length}) -> alive ${r.men.filter((h) => h > 0).length}, falls ${r.falls}, kills ${r.kills}${r.lost ? ' LOST' : ''}; supplies ${JSON.stringify(supplies)} short ${short} nests ${nests} blow ${blow} guns ${guns}`)
    if (r.lost) return { won: null, nights: night - 1, falls, menLeft: 0, shortNights, nestsBlown: gone.length, died: `night ${night}` }
    for (let i = 0; i < health.length; i++) health[i] = offLine.includes(i) ? health[i] : r.men[i]
    if (blow) { store.demoCharge--; gone.push(nestsOn(night, gone)[0].id); if (gone.length >= NESTS.spots.length && !clearedOn) clearedOn = night }
    // dawn: the night's cost, the work finished, the finds handed in
    const alive = health.filter((h) => h > 0)
    const kitchen = levels(base).kitchen ?? 0
    const spent = spendNight(supplies, addStock(nightCost(alive.length + 1, r.kills, alive.filter((h) => isWounded(h * SQUAD.hp, SQUAD.hp)).length, foodMul(kitchen)), upkeep(base)))
    supplies = spent.stock; short = spent.short
    if (short.length) shortNights++
    base = finishWork(base).base
    const finds: { id: string; n: number }[] = []
    const tables = Array.from({ length: r.cutShort ? Math.floor(searches / 2) : searches }, (_, i) => STAND_SIM.spots[i % STAND_SIM.spots.length])
    if (raid && !r.cutShort) { supplies = addStock(supplies, RAIDS.sites[raid].bonus); for (const id of RAIDS.sites[raid].spots) tables.push(tableFor(SEARCH.spots.find((q) => q.id === id)!.place)) }
    if (rnd01() < (STAND_SIM.orders[model] ?? 0)) supplies = addStock(supplies, HQ.rewards.supplies.gives)
    for (const t of tables) for (const f of rollLoot(t, night, rnd01)) {
      if (f.id.startsWith('gun:')) { const g = f.id.slice(4) as GunId; if (STAND_SIM.guns.includes(g) && !guns.includes(g)) { guns.push(g); guns.sort((a, b) => STAND_SIM.guns.indexOf(a) - STAND_SIM.guns.indexOf(b)) } }
      else finds.push({ id: f.id, n: f.n })
    }
    const w = worthOf(finds)
    supplies = addStock(supplies, w.add)
    for (const f of finds) if (!w.used.some((u) => u.id === f.id)) store[f.id] = (store[f.id] ?? 0) + f.n
    // a demolition charge at the Workshop when there's what it needs
    const dc = RECIPES.demoCharge
    while ((levels(base).workshop ?? 0) >= dc.level && dc.needs.every(([id, n]) => (store[id] ?? 0) >= n)) { for (const [id, n] of dc.needs) store[id] -= n; store.demoCharge = (store.demoCharge ?? 0) + 1 }
    // the day's healing; a new man every few nights
    const aid = levels(base).aidPost ?? 0
    for (let i = 0; i < health.length; i++) if (health[i] > 0) health[i] = healDay(Math.round(health[i] * SQUAD.hp), SQUAD.hp, aid, !short.includes('medicine')) / SQUAD.hp
    const dead = health.flatMap((h, i) => (h > 0 ? [] : [i]))
    if (newManDue(night, dead.length)) health[dead[0]] = 1
    const win = won(night, clearedOn)
    if (win) return { won: win, nights: night, falls, menLeft: health.filter((h) => h > 0).length, shortNights, nestsBlown: gone.length, died: '' }
    // the day screen: build what's next on the list, if it can be paid for (one job a day)
    while (built < STAND_SIM.builds.length) {
      const id = STAND_SIM.builds[built]
      let slot = base.slots.findIndex((s) => s && s.id === id && !s.next)
      const fresh = slot < 0
      if (fresh) slot = Array.from({ length: slotCount() }, (_, i) => i).find((i) => !base.slots[i] && slotSize(i) === BASE.facilities[id].size) ?? -1
      if (slot < 0) { built++; continue }
      const o = order(base, slot, supplies, fresh ? id : undefined)
      if (!o) break
      base = o.base; supplies = o.stock; built++
      break
    }
  }
  return { won: null, nights: CAMPAIGN.nights, falls, menLeft: 0, shortNights, nestsBlown: gone.length, died: 'never' } // (won() always says so on the last night)
}

let s = 7
const TRACE = !!(globalThis as { process?: { env: Record<string, string> } }).process?.env.TRACE
function rnd01(): number { s = (s * 16807) % 2147483647; return s / 2147483647 }

/** `npm run sim -- stand n [model] [seed]`: n campaigns per difficulty. */
export function standReport(n: number, model = 'typical', seed = 1): void {
  if (!PLAYER_MODELS[model]) { console.log(`no model "${model}"`); return }
  console.log(`Last Stand, simulated: ${n} campaigns per difficulty, the ${model} player, seed ${seed}`)
  console.log('| Difficulty | won | won by the nests | nights held (median) | lost on night (median of losses) | times you fell (mean) | men left at the end (won) | nights something ran short (mean) |')
  console.log('|---|---|---|---|---|---|---|---|')
  for (const id of DIFFICULTY_IDS) {
    setDifficulty(id); setSeed(seed); s = 7 + seed
    const cs: Campaign[] = []
    for (let i = 0; i < n; i++) cs.push(playCampaign(model))
    const med = (xs: number[]) => (xs.length ? xs.sort((a, b) => a - b)[xs.length >> 1] : '-')
    const w = cs.filter((c) => c.won), l = cs.filter((c) => !c.won)
    const mean = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-')
    console.log(`| ${DIFFICULTY[id].name} | ${w.length}/${n} (${Math.round((w.length / n) * 100)}%) | ${w.filter((c) => c.won === 'nests').length} | ${med(cs.map((c) => c.nights))} | ${med(l.map((c) => c.nights + 1))} | ${mean(cs.map((c) => c.falls))} | ${mean(w.map((c) => c.menLeft))} | ${mean(cs.map((c) => c.shortNights))} |`)
  }
  setDifficulty('hot')
}
