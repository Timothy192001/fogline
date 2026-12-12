// What the game is doing right now. One place instead of scattered flags (plan Step 4).
// Plain code: no three, no page, so it can be tested.

export type GameState = 'title' | 'modeSelect' | 'playing' | 'paused' | 'break' | 'gameOver' | 'campaignDay' | 'campaignNight'
export type Mode = 'hold' | 'stand' | 'endure' // 'endure': genre plan (lane), built in Phase D

/** Which states can follow which. Anything not listed is refused (and reported in ?debug). */
const NEXT: Record<GameState, GameState[]> = {
  title: ['modeSelect', 'playing', 'break', 'campaignDay', 'campaignNight'],
  modeSelect: ['title', 'playing', 'break', 'campaignDay', 'campaignNight'],
  playing: ['paused', 'break', 'gameOver'],
  break: ['paused', 'playing', 'gameOver'],
  paused: ['playing', 'break', 'campaignDay', 'campaignNight', 'title', 'gameOver'],
  gameOver: ['title'],
  campaignDay: ['campaignNight', 'paused', 'title'],
  campaignNight: ['campaignDay', 'paused', 'gameOver'],
}

export class StateMachine {
  state: GameState = 'title'
  mode: Mode = 'hold'
  /** Where to go back to when the pause menu closes. */
  private before: GameState = 'playing'
  private listeners: ((to: GameState, from: GameState) => void)[] = []

  on(fn: (to: GameState, from: GameState) => void): void { this.listeners.push(fn) }

  /** Move to `to`. Returns false (and changes nothing) if that move isn't allowed. */
  go(to: GameState): boolean {
    const from = this.state
    if (from === to) return true
    if (!NEXT[from].includes(to)) return false
    if (to === 'paused') this.before = from
    this.state = to
    for (const f of this.listeners) f(to, from)
    return true
  }

  /** Leave the pause menu back to whatever was going on. */
  resume(): boolean { return this.state === 'paused' ? this.go(this.before) : false }

  /** The player is in the trench with the fight going on or between waves (not a menu, not paused, not over). */
  get inGame(): boolean { return this.state === 'playing' || this.state === 'break' || this.state === 'campaignNight' }
  /** Left the title screen (playing, paused, between waves or over). */
  get started(): boolean { return this.state !== 'title' && this.state !== 'modeSelect' }
  get over(): boolean { return this.state === 'gameOver' }
  get paused(): boolean { return this.state === 'paused' }
}

/** `?mode=hold` / `?mode=stand` in the address, or null. */
export function modeFromQuery(search: string): Mode | null {
  const m = new URLSearchParams(search).get('mode')
  return m === 'hold' || m === 'stand' ? m : null
}
