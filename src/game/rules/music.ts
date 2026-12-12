// Music that follows the fight (plan Step 95): which layers should be playing and how loud, from what is going on.
// Plain code: no three, no page, no Web Audio (src/game/music.ts makes the sound from these numbers), so it can be tested.
//
// Five layers, each 0..1 (the Music slider and mute sit on top, in the mixer's music group):
//   bed    the recorded ambience loop (music_1), always there underneath, louder in a round
//   calm   a soft low pad: breaks, the Last Stand day screen, the title
//   tense  a slow low pulse and a thin high hum: round start, thick fog, the small hours
//   fight  muted drums (a timpani and a damped snare): many zombies close to the line or to you
//   boss   a deeper, heavier drone and slow great drum: the Mudborn is up
// Each layer slides toward its target at a capped speed (no jumps), and the fight layer has hysteresis (it comes in
// above `fight.on`, and only leaves once the threat has stayed under `fight.off` for `fight.holdSec`).

/** Tim: change these. */
export const MUSIC = {
  /** Target level of each layer in each situation (0..1). `round` is a wave (Hold the Line) or the night (Last Stand). */
  scenes: {
    title: { bed: 0.3, calm: 0.75, tense: 0, fight: 0, boss: 0 },
    day: { bed: 0.25, calm: 0.85, tense: 0, fight: 0, boss: 0 },
    break: { bed: 0.3, calm: 0.7, tense: 0, fight: 0, boss: 0 },
    paused: { bed: 0.2, calm: 0.45, tense: 0, fight: 0, boss: 0 },
    round: { bed: 0.5, calm: 0.2, tense: 0.45, fight: 0, boss: 0 },
    over: { bed: 0, calm: 0, tense: 0, fight: 0, boss: 0 },
  } as Record<MusicScene, Levels>,
  /** Extra tension in a round: for the first `startSec` s of it, in thick fog, in the small hours (added, capped at 1). */
  tense: { start: 0.35, startSec: 18, fog: 0.3, smallHours: 0.4, inBreakFog: 0.15 },
  /** Fog counts as thick from this density (Hold the Line starts at 0.011, wave 13+ reaches 0.021). */
  fogThick: 0.016,
  /** What counts as close: zombies within `player` m of you, or within `line` m of the front wall. Brutes and tanks count `heavy`. */
  near: { player: 14, line: 12, heavy: 2.5 },
  /** Fight layer: comes in at `on` close zombies, full at `full`; leaves after `holdSec` s under `off`. */
  fight: { on: 5, off: 2.5, full: 12, holdSec: 5, min: 0.55 },
  /** While fighting, the calm and tense layers step back to these shares of their level. */
  underFight: { calm: 0.3, tense: 0.6, bed: 0.8 },
  /** While the Mudborn is up: boss layer level, and the others scaled to these shares. */
  boss: { level: 1, fight: 0.6, tense: 0.35, calm: 0, bed: 0.7 },
  /** How fast a layer may move (level per second): up, and down. 0.25 up = a 4 s fade in from silence. */
  rate: { up: 0.22, down: 0.12, bossUp: 0.3 },
  /** Stingers: how loud (0..1), and the least time between two (s). */
  stinger: { start: 0.8, end: 0.7, gap: 4 },
  /** Fight drums: beats per minute (calm-ish march) and how much faster at full threat / with the boss. */
  tempo: { bpm: 84, fightPlus: 14, boss: 66 },
}

export type MusicScene = 'title' | 'day' | 'break' | 'paused' | 'round' | 'over'
export type Layer = 'bed' | 'calm' | 'tense' | 'fight' | 'boss'
export type Levels = Record<Layer, number>
export const LAYERS: readonly Layer[] = ['bed', 'calm', 'tense', 'fight', 'boss']

/** What the music needs to know each frame (the game fills this in). */
export interface MusicInputs {
  scene: MusicScene
  /** Zombies close to the line or the player (weighted: see `nearCount`). */
  near: number
  /** The scene's fog density right now. */
  fog: number
  /** Last Stand: the small hours of the night. */
  smallHours: boolean
  /** The Mudborn is up. */
  boss: boolean
}

/** What nearCount reads from each zombie (a Zombie fits as it is). */
export interface NearZ { readonly alive: boolean; readonly camDist: number; readonly pos: { readonly z: number }; readonly kind: string; readonly brute?: boolean }

/** How many zombies are close to you or the front wall (at `frontZ`), weighted: tanks and Brutes count `near.heavy`. */
export function nearCount(zs: Iterable<NearZ>, frontZ: number): number {
  let n = 0
  for (const q of zs) {
    if (!q.alive) continue
    if (q.camDist <= MUSIC.near.player || q.pos.z >= frontZ - MUSIC.near.line) n += q.kind === 'tank' || q.brute ? MUSIC.near.heavy : 1
  }
  return n
}

const clamp01 = (v: number): number => (v > 1 ? 1 : v > 0 ? v : 0)

/** Where each layer wants to be, given the situation and whether the fight layer is on (hysteresis lives in MusicMind). */
export function targets(i: MusicInputs, fightOn: boolean, roundAge: number): Levels {
  const base = MUSIC.scenes[i.scene]
  const t: Levels = { ...base }
  const thick = i.fog >= MUSIC.fogThick
  if (i.scene === 'round') {
    let tense = base.tense
    if (roundAge < MUSIC.tense.startSec) tense += MUSIC.tense.start * (1 - roundAge / MUSIC.tense.startSec)
    if (thick) tense += MUSIC.tense.fog
    if (i.smallHours) tense += MUSIC.tense.smallHours
    t.tense = clamp01(tense)
    if (fightOn) {
      const F = MUSIC.fight
      t.fight = MUSIC.fight.min + (1 - F.min) * clamp01((i.near - F.on) / Math.max(0.001, F.full - F.on))
      t.calm *= MUSIC.underFight.calm
      t.tense *= MUSIC.underFight.tense
      t.bed *= MUSIC.underFight.bed
    }
    if (i.boss) {
      const B = MUSIC.boss
      t.boss = B.level
      t.fight = Math.max(t.fight * B.fight, fightOn ? 0 : 0.25)
      t.tense *= B.tense
      t.calm *= B.calm
      t.bed *= B.bed
    }
  } else if (i.scene === 'break' && thick) {
    t.tense = MUSIC.tense.inBreakFog
  }
  return t
}

/** One step of a layer toward its target, never faster than the rate cap. */
export function approach(cur: number, want: number, dt: number, up: number, down: number): number {
  if (want > cur) return Math.min(want, cur + up * dt)
  return Math.max(want, cur - down * dt)
}

/** The music's mind: hysteresis for the fight layer, smoothing for all of them, and the stingers at round start / end. */
export class MusicMind {
  readonly levels: Levels = { bed: 0, calm: 0, tense: 0, fight: 0, boss: 0 }
  fightOn = false
  /** Seconds the threat has been under `fight.off` (while the fight layer is on). */
  private quietT = 0
  /** Seconds since the round started (Infinity outside a round). */
  roundAge = Infinity
  private lastScene: MusicScene | null = null
  private sinceSting = Infinity

  /** Advance by `dt` s. Returns a stinger to play this frame ('start' a round began, 'end' one was held), or null. */
  update(dt: number, i: MusicInputs): 'start' | 'end' | null {
    let sting: 'start' | 'end' | null = null
    this.sinceSting += dt
    const was = this.lastScene
    // round start / end: only from break/day/title into a round, and from a round into a break or the day (not paused, not over)
    if (was !== null && was !== i.scene && i.scene !== 'paused' && was !== 'paused') {
      if (i.scene === 'round') sting = 'start'
      else if (was === 'round' && (i.scene === 'break' || i.scene === 'day')) sting = 'end'
    }
    if (i.scene !== 'paused') {
      if (i.scene === 'round' && was !== 'round') this.roundAge = 0
      else if (i.scene !== 'round') this.roundAge = Infinity
      this.lastScene = i.scene
    }
    if (i.scene === 'round') this.roundAge += dt
    if (sting && this.sinceSting < MUSIC.stinger.gap) sting = null
    if (sting) this.sinceSting = 0
    // the fight layer: in above `on`, out only after `holdSec` under `off`
    const F = MUSIC.fight
    if (i.scene !== 'round' && i.scene !== 'paused') { this.fightOn = false; this.quietT = 0 }
    else if (i.scene === 'round') {
      if (!this.fightOn && i.near >= F.on) { this.fightOn = true; this.quietT = 0 }
      else if (this.fightOn) {
        this.quietT = i.near < F.off ? this.quietT + dt : 0
        if (this.quietT >= F.holdSec) this.fightOn = false
      }
    }
    const want = i.scene === 'paused' && this.lastScene === 'round'
      ? scale(targets({ ...i, scene: 'round' }, this.fightOn, this.roundAge), 0.6)
      : targets(i, this.fightOn, this.roundAge)
    const R = MUSIC.rate
    for (const k of LAYERS) this.levels[k] = approach(this.levels[k], want[k], dt, k === 'boss' ? R.bossUp : R.up, R.down)
    return sting
  }
}

function scale(l: Levels, k: number): Levels {
  return { bed: l.bed * k, calm: l.calm * k, tense: l.tense * k, fight: l.fight * k, boss: l.boss * k }
}

/** Fight drum tempo (beats per minute) for the current levels. */
export function tempo(l: Levels): number {
  const T = MUSIC.tempo
  return l.boss > 0.5 ? T.boss : T.bpm + T.fightPlus * clamp01((l.fight - MUSIC.fight.min) / (1 - MUSIC.fight.min))
}
