// End screens (plan Step 88): plain rules, tested. What the card at the end of a game says, in what order, and how
// the numbers are written; which short epitaph a Last Stand ends with; the words and file name of the shared picture.
// hud.ts shows the card, endshare.ts draws it onto a picture. Plain code: no three, no page.

/** Tim: change these. */
export const ENDCARD = {
  /** Last Stand: the most names listed under "Men lost" (the rest are "and N more"). */
  maxNames: 6,
  /** Last Stand: a night count at or below this is a short stand (its own epitaphs). */
  shortStand: 2,
  /** The epitaph lines (original wording). One is picked from the right list by the stand's numbers, so the same
   *  ending always gets the same line. */
  epitaphs: {
    won: [
      'The fog gave ground before they did.',
      'Relieved at dawn, they walked out of the line on their own feet.',
      'Whatever comes up the line next, this stretch of it was held.',
      'They kept the lamp lit until the morning came for them.',
    ],
    fell: [
      'The fog took the trench, but it paid for every yard.',
      'No one came to relieve them. They never left their posts.',
      'Here the section stood. The mud keeps their names now.',
      'They held until there was nobody left to hold.',
      'The line went quiet one night, and the fog moved on.',
    ],
    short: [
      'A short watch, and a hard one.',
      'They came up the line at dusk and stayed in it.',
      'Some nights are longer than others. This was the longest.',
    ],
    turned: [
      'The Rot finished what the fog began.',
      'Bitten, not beaten. Not until the very end.',
      'He fought it to the last, and then it fought for him.',
    ],
  } as Record<EpitaphKind, string[]>,
  /** The shared picture: file name (a date is added) and the words that go with it. */
  file: 'fogline-end',
  shareTitle: 'Fogline',
}

export type EpitaphKind = 'won' | 'fell' | 'short' | 'turned'

export interface CardRow { label: string; value: string; medal?: boolean }
/** One end card: title (OVERRUN...), a big headline ("You held for 6 nights"), a note, an epitaph and the rows. */
export interface EndCard { mode: 'hold' | 'stand'; title: string; headline: string; note: string; epitaph: string; rows: CardRow[] }

/** A whole number written the British way: 12,450. */
export function num(n: number): string {
  const v = Math.max(0, Math.round(isFinite(n) ? n : 0))
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Hits over shots as a percentage ("0%" with no shots). */
export function accuracy(hits: number, shots: number): string {
  return `${shots > 0 ? Math.round((Math.min(hits, shots) / shots) * 100) : 0}%`
}

/** Seconds as m:ss (or h:mm:ss past an hour). */
export function timeLine(sec: number): string {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** "1 night", "6 nights". */
export function plural(n: number, one: string, many = `${one}s`): string { return `${num(n)} ${n === 1 ? one : many}` }

/** Names in a line: "Hale, Mercer and Lin"; past `max`: "Hale, Mercer, Lin and 4 more"; none: "none". */
export function namesLine(names: readonly string[], max = ENDCARD.maxNames): string {
  if (!names.length) return 'none'
  if (names.length > max) return `${names.slice(0, max).join(', ')} and ${names.length - max} more`
  if (names.length === 1) return names[0]!
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Every man of the section lost, in order, once each: those lost on earlier nights, tonight's dead, the men you were. */
export function menLost(before: readonly string[], tonight: readonly string[], you: readonly string[]): string[] {
  const out: string[] = []
  for (const n of [...before, ...tonight, ...you]) if (n && !out.includes(n)) out.push(n)
  return out
}

/** Which epitaph list a Last Stand ending uses. */
export function epitaphKind(won: boolean, turned: boolean, nights: number): EpitaphKind {
  return won ? 'won' : turned ? 'turned' : nights <= ENDCARD.shortStand ? 'short' : 'fell'
}

/** The epitaph: picked by the stand's numbers, so the same ending always reads the same. */
export function pickEpitaph(kind: EpitaphKind, seed: number): string {
  const list = ENDCARD.epitaphs[kind]
  const s = Math.abs(Math.floor(isFinite(seed) ? seed : 0))
  return list[(s * 7 + 3) % list.length]!
}

export interface HoldEnd {
  rounds: number; difficulty: string; seconds: number
  alive: number; squad: number
  kills: number; lineKills: number; headshots: number; limbs: number; downed: number
  pay: number; hits: number; shots: number
  /** The Signal Quest: 'sent', 'calling' (all parts in, the guns not yet answered) or 'hunting' (parts found). */
  quest: 'sent' | 'calling' | 'hunting'; parts: number; partsOf: number
  medals: string[]
  turned: boolean; best: number
}

/** Hold the Line's end card (Step 88.1). */
export function holdCard(e: HoldEnd): EndCard {
  const quest = e.quest === 'sent' ? 'Signal sent: mentioned in despatches' : e.quest === 'calling' ? 'Calling the guns' : e.parts ? `Not done (${e.parts} of ${e.partsOf} parts)` : 'Not done'
  const best = e.rounds > e.best && e.best > 0 ? `New best: ${plural(e.rounds, 'round')} held (was ${num(e.best)})` : e.rounds > e.best ? '' : `Your best: ${plural(e.best, 'round')} held`
  return {
    mode: 'hold',
    title: e.turned ? 'Turned' : 'Overrun',
    headline: `You held ${plural(e.rounds, 'round')}`,
    note: e.turned ? `The Trench Rot took you.${best ? ' ' + best : ''}` : best,
    epitaph: '',
    rows: [
      { label: 'Rounds held', value: num(e.rounds) },
      { label: 'Pay earned', value: num(e.pay) },
      { label: 'Your kills', value: num(e.kills) },
      { label: 'Head shots', value: num(e.headshots) },
      { label: 'Accuracy', value: accuracy(e.hits, e.shots) },
      { label: 'Men still standing', value: `${num(e.alive)} / ${num(e.squad)}` },
      { label: 'Signal Quest', value: quest, medal: e.quest === 'sent' },
      { label: 'Medals earned', value: e.medals.length ? e.medals.join(', ') : 'none', medal: e.medals.length > 0 },
      { label: 'Difficulty', value: e.difficulty },
      { label: 'Time in the line', value: timeLine(e.seconds) },
      { label: "Whole line's kills", value: num(e.lineKills) },
      { label: 'Limbs shot off', value: num(e.limbs) },
      { label: 'Times downed', value: num(e.downed) },
    ],
  }
}

export interface StandEnd {
  won: 'nights' | 'nests' | null; turned: boolean
  /** Nights held to the end (a lost night doesn't count). */
  nights: number; fellOn: number; fellAt: string; difficulty: string
  alive: number; squad: number
  lost: string[]
  nests: number; nestsOf: number; orders: number; hqMedals: number
  kills: number; lineKills: number; raids: number; downed: number
  medals: string[]
}

/** Last Stand's end card, lost or won (Step 88.2). */
export function standCard(e: StandEnd): EndCard {
  const won = !!e.won
  const kind = epitaphKind(won, e.turned, e.nights)
  return {
    mode: 'stand',
    title: won ? 'Relieved' : e.turned ? 'Turned' : 'Overrun',
    headline: `You held for ${plural(e.nights, 'night')}`,
    note: won ? (e.won === 'nights' ? 'Dawn on the last night. Fresh troops are coming up the communication trench: the section is relieved.' : 'With the nests gone the dead thin out. The section is relieved.')
      : e.turned ? 'The Trench Rot took you. The campaign is over.' : 'The campaign is over.',
    epitaph: pickEpitaph(kind, e.nights * 31 + e.lineKills + e.lost.length),
    rows: [
      won ? { label: 'Won by', value: e.won === 'nights' ? 'holding to the last night' : 'blowing every nest' } : { label: 'Fell on night', value: `${num(e.fellOn)}, ${e.fellAt} to dawn` },
      { label: 'Men still standing', value: `${num(e.alive)} / ${num(e.squad)}` },
      { label: `Men lost (${num(e.lost.length)})`, value: namesLine(e.lost) },
      { label: 'Nests destroyed', value: `${num(e.nests)} / ${num(e.nestsOf)}` },
      { label: 'HQ orders done', value: num(e.orders) },
      { label: 'Your kills', value: num(e.kills) },
      { label: "Whole line's kills", value: num(e.lineKills) },
      { label: 'Raids brought home', value: num(e.raids) },
      ...(won ? [] : [{ label: 'Times downed', value: num(e.downed) }]),
      { label: 'Medals from HQ', value: num(e.hqMedals), medal: e.hqMedals > 0 },
      { label: 'Medals earned', value: e.medals.length ? e.medals.join(', ') : 'none', medal: e.medals.length > 0 },
      { label: 'Difficulty', value: e.difficulty },
    ],
  }
}

/** Text safe to put in HTML. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** The rows as hud.gameOver takes them (label HTML, value HTML), a medal ribbon before medal rows. */
export function hudRows(card: EndCard): [string, string][] {
  return card.rows.map((r) => [`${r.medal ? '<span class="medal"></span>' : ''}${esc(r.label)}`, esc(r.value)])
}

/** The words shared with the picture. */
export function shareText(card: EndCard): string {
  return `${card.headline} in Fogline${card.mode === 'stand' ? ' (Last Stand)' : ' (Hold the Line)'}. ${card.title}.`
}

/** The picture's file name: fogline-end-hold-2026-12-11.png. */
export function fileName(card: EndCard, d: { y: number; m: number; d: number }): string {
  return `${ENDCARD.file}-${card.mode}-${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}.png`
}

/** Break text into lines no wider than `max` (measured by `width`); a word too long stays on its own line. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w
    if (line && width(next) > max) { out.push(line); line = w } else line = next
  }
  if (line) out.push(line)
  return out
}
