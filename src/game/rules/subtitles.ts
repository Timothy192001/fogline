// Subtitles (plan Step 92): what a key sound says on screen ("[Howler screams, left]"), which side it came from, and
// the few lines showing at once (call-outs and officers' lines with who is speaking). Plain code: no three, no page.

/** Tim: change these. How many lines show at once, how long each stays (s: a base, plus a bit per letter, at most
 *  `max`), how soon the same sound may be captioned again (s), and inside how many metres a sound gets no side. */
export const SUBS = { lines: 3, secs: 3, perChar: 0.05, max: 7, again: 4, near: 2.5 }

export interface Caption {
  text: string
  /** Quieter plays than this are not captioned (far-off rumbles). */
  minVolume?: number
  /** Seconds before this one can show again (default SUBS.again). */
  again?: number
}

/**
 * Tim: change these. Keyed by the sound's name (audio.play) or by the `cap` a call site gives when one sound means
 * several things (a 'drag' can be a crate, a gate or a barricade). Sounds not listed show nothing.
 */
export const CAPTIONS: Record<string, Caption> = {
  // gas
  siren: { text: 'Gas alarm' },
  gong: { text: 'Gas gong beaten' },
  gasBurst: { text: 'Gasbag bursts' },
  // the special dead
  howl: { text: 'Howler screams' },
  growl: { text: 'Stalker growls' },
  bruteRoar: { text: 'Brute roars' },
  mudRise: { text: 'Mudborn rises from the mud', again: 8 },
  mudCall: { text: 'Mudborn calls the dead up' },
  mudDie: { text: 'Mudborn sinks, roaring' },
  wirelash: { text: 'Barbed wire lashes' },
  // the war
  shellBurst: { text: 'Shell bursts', minVolume: 0.5, again: 3 },
  grenadeBlast: { text: 'Grenade goes off', again: 2 },
  thunder: { text: 'Thunder', again: 6 },
  flare_up: { text: 'Flare goes up' },
  whistle: { text: 'Whistles blow along the line', again: 8 },
  whistle_short: { text: 'Whistle: stand down', again: 8 },
  // the line's machines
  engine_cough: { text: 'Generator coughs' },
  engine: { text: 'Generator starts' },
  crateMove: { text: "Quartermaster's whistle: the crate is moving" },
  crateSink: { text: 'Crate sinks into the mud' },
  crateUp: { text: 'Crate drags up out of the mud' },
  gate: { text: 'Gate opens' },
  barricade: { text: 'Sandbags torn from the barricade' },
  phone: { text: 'Field telephone rings' },
  coil: { text: 'Storm Coil crackles', again: 3 },
  zap: { text: 'Live wire crackles', again: 6 },
  blaze: { text: 'Petrol burns', again: 6 },
  spring: { text: 'Mine jumps up', again: 2 },
  // you
  ring: { text: 'Ears ringing', again: 6 },
  heartbeat: { text: 'Heart pounding', again: 10 },
  sdie: { text: 'A man cries out', again: 3 },
  // Step 99: the Step 94 sounds that carry news. buzz, chime, medal and pickup always come with text on screen,
  // and rip and burst play beside sounds already captioned (barricade, gasBurst), so they have no line of their own.
  gasbag: { text: 'Gasbag wheezes', again: 8 },
  static: { text: 'Radio crackles', again: 6 },
  fuse: { text: 'Fuse fizzing' },
  build: { text: 'Hammering and sawing', again: 4 },
  grind: { text: 'Blade on the grindstone', again: 6 },
}

export type Side = 'ahead' | 'left' | 'right' | 'behind'

/** Which way a sound is: `dx, dz` from the listener to it, `fx, fz` the way the listener faces (flat). */
export function sideOf(dx: number, dz: number, fx: number, fz: number): Side {
  const fwd = dx * fx + dz * fz
  const right = dx * -fz + dz * fx
  if (Math.abs(fwd) >= Math.abs(right)) return fwd >= 0 ? 'ahead' : 'behind'
  return right >= 0 ? 'right' : 'left'
}

/** The bracketed line for a sound: "[Howler screams, left]"; null if it has no caption. */
export function soundLine(id: string, side?: Side | null): string | null {
  const c = CAPTIONS[id]
  if (!c) return null
  return `[${c.text}${side ? `, ${side}` : ''}]`
}

export interface SubLine { key: string; who: string; text: string; t: number }

/** The lines on screen now: newest last; a repeat of what's showing refreshes it instead of stacking. */
export class SubQueue {
  lines: SubLine[] = []
  private last = new Map<string, number>()
  private time = 0

  private add(key: string, who: string, text: string): void {
    const t = Math.min(SUBS.max, SUBS.secs + (who.length + text.length) * SUBS.perChar)
    const i = this.lines.findIndex((l) => l.key === key)
    if (i >= 0) this.lines.splice(i, 1)
    this.lines.push({ key, who, text, t })
    while (this.lines.length > SUBS.lines) this.lines.shift()
  }

  /** Someone speaks. */
  say(who: string, text: string): void { this.add(`${who}|${text}`, who, text) }

  /** A key sound (`id`: a CAPTIONS key) at `volume`, from `side`. False if nothing was added. */
  sound(id: string, side: Side | null, volume = 1): boolean {
    const c = CAPTIONS[id]
    if (!c || volume < (c.minVolume ?? 0)) return false
    const at = this.last.get(id)
    if (at !== undefined && this.time - at < (c.again ?? SUBS.again)) return false
    this.last.set(id, this.time)
    this.add(id, '', soundLine(id, side)!)
    return true
  }

  /** Time passes; true if a line went. */
  tick(dt: number): boolean {
    this.time += dt
    const n = this.lines.length
    for (const l of this.lines) l.t -= dt
    this.lines = this.lines.filter((l) => l.t > 0)
    return this.lines.length !== n
  }

  clear(): void { this.lines = [] }
}
