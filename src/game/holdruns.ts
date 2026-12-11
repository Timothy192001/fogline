// Hold the Line extras in the game (plan Step 89): the Daily Challenge (seeded crate, drops, rounds and fog for
// the date), "Start at round 10", writing each run into the top-ten table and the daily bests in the save file,
// and the HTML for the Records page. The rules are in rules/daily.ts and rules/runs.ts (tested).
import { gameSave } from './save.ts'
import { DIFFICULTY, setDifficulty, toDifficulty } from './rules/difficulty.ts'
import { nextGasRound } from './rules/gas.ts'
import { DAILY, dailyRun, dailyFromQuery, dayKey, dayName, type DailyRun } from './rules/daily.ts'
import { addRun, addDaily, canStartAt, startAt, START_AT, type RunRecord } from './rules/runs.ts'
import type { CrateState } from './rules/crate.ts'
import type { Horde } from './waves.ts'
import type { Wallet } from './economy.ts'

const roundsText = (n: number) => `${n} round${n === 1 ? '' : 's'}`
const pay = (n: number) => n.toLocaleString('en-GB')

export class HoldRuns {
  /** Today's (or ?daily=date's) challenge while one is being played. */
  daily: DailyRun | null = null
  /** The round this game started at. */
  from = 1
  /** Drop rolls: Math.random, or the daily's stream. */
  dropRnd: () => number = Math.random

  /** `?daily` / `?daily=YYYY-MM-DD` in the address: true if a daily was asked for (the game starts it at once). */
  fromQuery(search: string): boolean {
    const d = dailyFromQuery(search, dayKey(new Date()))
    if (d) this.daily = dailyRun(d)
    return !!d
  }

  /** The extra choices on the mode screen (Hold the Line only). */
  modeCards(bestHeld: number): { id: string; title: string; line: string }[] {
    const today = dayKey(new Date()), b = gameSave().data.daily[today]
    const cards = [{ id: 'daily', title: 'Daily Challenge', line: `${dayName(today)}: the same fog, crate and drops for everyone today. ${DIFFICULTY[toDifficulty(DAILY.difficulty)].name}. ${b ? `Your best today: ${roundsText(b.held)} held.` : 'Not played yet today.'}` }]
    if (canStartAt(bestHeld)) cards.push({ id: 'round10', title: `Start at round ${START_AT.round}`, line: `Hold the Line from round ${START_AT.round} with ${pay(START_AT.pay)} Pay. Unlocked: you reached round ${bestHeld + 1}.` })
    return cards
  }

  /** A mode-screen card was tapped. */
  choose(id: string): void {
    if (id === 'daily') this.daily = dailyRun(dayKey(new Date()))
    if (id === 'round10') { this.daily = null; this.from = START_AT.round }
  }

  /** A game starts (call right after the wallet is reset): seed the daily, or jump to round 10. Returns a banner (title, line), or null. */
  begin(mode: string, crate: CrateState, horde: Horde, wallet: Wallet): [string, string] | null {
    if (mode !== 'hold') { this.daily = null; this.from = 1; return null }
    if (this.daily) {
      this.from = 1
      crate.reseed(this.daily.rnd.crate)
      horde.rnd = this.daily.rnd.waves
      horde.nextGas = nextGasRound(0, horde.rnd())
      this.dropRnd = this.daily.rnd.drops
      setDifficulty(this.daily.difficulty) // the same for everyone (the save keeps your own choice)
    }
    const s = startAt(this.from, wallet.pay)
    if (this.from > 1) { horde.wave = s.wave; wallet.pay = s.pay; horde.nextGas = nextGasRound(s.wave, horde.rnd()) }
    return this.daily ? ['Daily Challenge', `${dayName(this.daily.date)}: the same fog, crate and drops for everyone`] : this.from > 1 ? [`Round ${this.from}`, `${pay(wallet.pay)} Pay to start with`] : null
  }

  /** Hold the Line is over: put the run in the top ten (and the daily bests). Rows for the game-over card. */
  finish(held: number, earned: number, kills: number, diff: string): [string, string][] {
    const sv = gameSave(), run: RunRecord = { held, pay: earned, kills, diff, date: this.daily?.date ?? dayKey(new Date()) }
    if (this.daily) run.daily = true
    if (this.from > 1) run.from = this.from
    const top = addRun(sv.data.runs, run)
    sv.data.runs = top.list
    const rows: [string, string][] = []
    if (this.daily) {
      const old = sv.data.daily[this.daily.date]
      const d = addDaily(sv.data.daily, this.daily.date, run)
      sv.data.daily = d.bests
      rows.push(['Daily Challenge', `${dayName(this.daily.date)} · ${d.best ? (old ? `new best (was ${roundsText(old.held)})` : 'your first today') : `your best: ${roundsText(old!.held)}`}`])
    }
    if (this.from > 1) rows.push(['Started at', `round ${this.from}`])
    rows.push(['Top ten', top.place ? `${top.place}${['st', 'nd', 'rd'][top.place - 1] ?? 'th'} place` : 'not this time'])
    sv.save()
    return rows
  }
}

/** The Records page's section: the top-ten runs and the latest daily bests. */
export function runsHtml(): string {
  const d = gameSave().data
  const diff = (id: string) => DIFFICULTY[toDifficulty(id)].name
  const top = d.runs.length
    ? `<table class="records runs"><tr><th>#</th><th>Rounds</th><th>Pay</th><th>Kills</th><th>Difficulty</th><th>Date</th></tr>${d.runs.map((r, i) =>
      `<tr><td>${i + 1}</td><td>${r.held}${r.from ? ` <small>(from ${r.from})</small>` : ''}</td><td>${pay(r.pay)}</td><td>${r.kills}</td><td>${diff(r.diff)}${r.daily ? ' <small>daily</small>' : ''}</td><td>${r.date}</td></tr>`).join('')}</table>`
    : '<p>No runs yet: play Hold the Line.</p>'
  const days = Object.keys(d.daily).sort().reverse().slice(0, 7)
  const daily = days.length
    ? `<table class="records">${days.map((k) => `<tr><td>${dayName(k)}</td><td>${roundsText(d.daily[k].held)} held · ${pay(d.daily[k].pay)} Pay</td></tr>`).join('')}</table>`
    : '<p>No daily challenges yet: Play, then Daily Challenge.</p>'
  return `<h3>Top ten: Hold the Line</h3>${top}<h3>Daily Challenge bests</h3>${daily}`
}
