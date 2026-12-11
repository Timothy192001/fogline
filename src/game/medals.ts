// Medals in the game (plan Step 86): listens on the event bus for feats, awards medals (rules/medals.ts) with a
// call-out, keeps the lifetime records in the save file, puts the chosen looks on (face, helmet cover, gun
// finish, title scene) and draws the Records screen on the title menu.
import { bus } from './events.ts'
import { gameSave } from './save.ts'
import { setGunFinish } from './guns.ts'
import { coverHelmet } from './gear.ts'
import { COSMETICS, MEDALS, SLOTS, SLOT_NAMES, newFacts, newMedals, unlockedSet, cleanKit, equip, addRecords, type Facts, type MedalDef, type Slot } from './rules/medals.ts'
import type { Character } from '../engine/character.ts'
import { runsHtml } from './holdruns.ts'

export class MedalKeeper {
  facts: Facts = newFacts('hold', gameSave().data.records.kills ?? 0)
  /** Medals earned this game (for the end card). */
  readonly earned: MedalDef[] = []
  /** Told when a medal is earned (the game shows a call-out). */
  onMedal?: (m: MedalDef, unlocks: string) => void
  /** The body you wear in third person (for the helmet cover). */
  body: () => Character | null = () => null
  private wave = 0
  private lastDown = 0
  /** Step 89: rounds before the one this game started at (Start at round 10) don't count toward medals. */
  private skipped = 0
  private kills = 0
  private heads = 0
  private nests = 0
  private nights = 0
  private won = false

  constructor() {
    bus.on('waveStart', (e) => { this.wave = e.n })
    bus.on('waveEnd', (e) => {
      const f = this.facts
      f.rounds = Math.max(f.rounds, e.n - this.skipped)
      f.cleanRounds = Math.max(f.cleanRounds, e.n - this.lastDown)
      this.check(); this.flush()
    })
    bus.on('playerDowned', () => { this.lastDown = this.wave })
    bus.on('zombieKilled', (e) => {
      if (e.by !== 'player') return
      this.kills++; this.facts.totalKills++
      if (e.head) { this.heads++; this.facts.heads++ }
      this.check()
    })
    bus.on('bossHit', (e) => { if (e.killed && e.weapon === 'melee') { this.facts.bossMelee = true; this.check() } })
    bus.on('signalSent', () => { this.facts.signal = true; this.check() })
    bus.on('dawn', (e) => { this.facts.nights = Math.max(this.facts.nights, e.night); this.nights = this.facts.nights; this.check(); this.flush() })
    bus.on('campaignWon', () => { this.facts.won = true; this.won = true; this.check(); this.flush() })
    bus.on('nestDestroyed', () => { this.facts.nests++; this.nests++; this.check() })
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.flush())
  }

  /** A new game (or a campaign carried on): this run's feats start again. */
  newGame(mode: 'hold' | 'stand', nightsHeld = 0, fresh = true, fromRound = 1): void {
    this.flush()
    this.facts = newFacts(mode, gameSave().data.records.kills ?? 0)
    this.facts.nights = nightsHeld
    this.earned.length = 0
    this.skipped = mode === 'hold' ? Math.max(0, fromRound - 1) : 0
    this.wave = this.skipped; this.lastDown = this.skipped
    if (fresh) { const sv = gameSave(); sv.data.records = addRecords(sv.data.records, { kills: 0, heads: 0, game: true }); sv.save() }
  }

  /** Write what this game added to the lifetime records. */
  flush(): void {
    if (!this.kills && !this.heads && !this.nests && !this.nights && !this.won) return
    const sv = gameSave()
    sv.data.records = addRecords(sv.data.records, { kills: this.kills, heads: this.heads, nests: this.nests, nights: this.nights, won: this.won })
    sv.save()
    this.kills = this.heads = this.nests = this.nights = 0; this.won = false
  }

  private check(): void {
    const sv = gameSave()
    const got = newMedals(sv.data.medals, this.facts)
    if (!got.length) return
    for (const m of got) {
      sv.data.medals.push(m.id); this.earned.push(m)
      this.onMedal?.(m, m.unlocks.map((u) => COSMETICS[u].name).join(', '))
    }
    sv.save()
    this.apply() // a look already chosen goes on as soon as it's unlocked
  }

  /** The looks chosen (locked ones fall back to the starting look). */
  get kit(): Record<Slot, string> { const d = gameSave().data; return cleanKit(d.kit, d.medals) }
  get faceModel(): string { return COSMETICS[this.kit.face].model ?? 'models/soldier_1.json' }

  /** Put the chosen gun finish and helmet cover on now. */
  apply(): void {
    const k = this.kit
    setGunFinish(k.finish)
    const c = this.body(); if (c) coverHelmet(c.root, k.helmet)
  }
  dressed(c: Character): void { coverHelmet(c.root, this.kit.helmet) }

  /** The Records screen: best round, best campaign, totals, every medal (how to earn the ones still missing) and
   *  the looks to choose from. Tapping an unlocked look wears it. */
  buildRecords(el: HTMLElement, onKit?: () => void): void {
    const d = gameSave().data, r = d.records, have = new Set(d.medals), open = unlockedSet(d.medals), kit = this.kit
    const n = (k: string) => (r[k] ?? 0).toLocaleString('en-GB')
    const rows: [string, string][] = [
      ['Best in Hold the Line', d.best ? `${d.best} round${d.best === 1 ? '' : 's'} held` : 'none yet'],
      ['Best Last Stand', r.bestNights ? `${r.bestNights} night${r.bestNights === 1 ? '' : 's'} held${r.wins ? ` · won ${r.wins}` : ''}` : 'none yet'],
      ['Games played', n('games')], ['Your kills, all games', n('kills')], ['Head shots', n('heads')], ['Nests blown', n('nests')],
      ['Medals', `${have.size} / ${MEDALS.length}`],
    ]
    el.innerHTML = `
      <h2>Records</h2>
      <table class="records">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>
      ${runsHtml()}
      <h3>Medals</h3>
      <ul class="medals">${MEDALS.map((m) => `<li class="${have.has(m.id) ? 'got' : 'not'}"><span class="medal"></span><b>${m.name}</b><small>${m.feat}${have.has(m.id) ? '' : ' · unlocks ' + m.unlocks.map((u) => COSMETICS[u].name).join(', ')}</small></li>`).join('')}</ul>
      <h3>Your kit <small>(looks only)</small></h3>
      ${SLOTS.map((s) => `<div class="kit-row"><span>${SLOT_NAMES[s]}</span>${Object.values(COSMETICS).filter((c) => c.slot === s).map((c) =>
        `<button data-kit="${c.id}" class="${kit[s] === c.id ? 'on' : ''}" ${open.has(c.id) ? '' : 'disabled title="Locked: earn its medal"'}>${open.has(c.id) ? c.name : '🔒 ' + c.name}</button>`).join('')}</div>`).join('')}`
    el.onclick = (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-kit]')?.dataset.kit
      if (!id) return
      const sv = gameSave(), k = equip(this.kit, id, sv.data.medals)
      if (!k) return
      sv.update({ kit: k })
      this.apply(); onKit?.()
      this.buildRecords(el, onKit)
    }
  }
}
