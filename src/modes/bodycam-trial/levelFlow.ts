// The Bodycam Trial from the door to the sign-off. Metres and simulation
// seconds on the floor plane, yaw 0 looking down -Z. No three import, so node
// can test it. The module maps each frame onto the zombies, the down module,
// the generator and the page.

export const LEVEL = {
  /** Just inside the shut entrance doors, under the warm lamp, looking down the hall. */
  start: { x: 0.2, z: 3.45, yaw: 0 },
  /** The generator's control panel on the left wall (wardGenerator.ts). */
  panel: { x: -1.74, z: -1.41 },
  operate: {
    /** Stand this far out from the wall at most, within `band` of the panel along it. */
    out: 1.05,
    band: 0.8,
    /** Cosine of the angle off the panel that still counts as working it. */
    facing: 0.6,
    seconds: 3.4,
    /** Share of the start-up lost per second away from the panel. */
    decay: 0.4,
  },
  /** The open double doors at the far end. */
  exit: { z: -6.45, x: 1.05 },
  /** After the HUD's own radio check. */
  briefAt: 4.6,
  /** Moving this far from the door ends the brief early. */
  briefWalk: 2,
  /** The partner can drag the wearer clear this many times less one. */
  maxDowns: 3,
  /** Seconds a body lies before it can come back during the surge. */
  surgeCorpse: 2.5,
  /** Seconds a wave waits on a reinforcement that cannot reach the hall. */
  stall: 40,
  /** The opening sweep gives up on a lurker that never loaded. */
  sweepGrace: 25,
  lull: 4.5,
  /** The engine takes this long to run up once it fires. */
  catchTime: 2.6,
  hint: 28,
  fade: 1.6,
  /** Input on the end card is ignored for this long, so a last shot cannot restart. */
  cardDelay: 1.2,
} as const

export type Phase = 'brief' | 'sweep' | 'power' | 'hold' | 'surge' | 'exit' | 'extract' | 'failed' | 'over'
/** How the zombies may come back. `enter` lets fresh ones in, `return` lets the dead get up. */
export type Release = 'hold' | 'enter' | 'return'
export type Outcome = 'cleared' | 'lost'

export interface Line { text: string; duration: number }

export interface Contact<T> {
  id: T
  alive: boolean
  /** In the scene. Fresh zombies wait unseen; bodies stay in view. */
  shown: boolean
}

export interface FlowInput<T> {
  time: number
  dt: number
  player: { x: number; z: number; yaw: number; down: boolean }
  /** The recording has cut out. */
  dark: boolean
  contacts: readonly Contact<T>[]
}

export interface Card { outcome: Outcome; elapsed: number; kills: number; rescues: number }

export interface FlowFrame {
  phase: Phase
  radio: Line[]
  release: Release
  /** Generator output, 0 to 1. */
  power: number
  /** The starter is turning this frame. */
  cranking: boolean
  starter: number
  /** Wall lamp level as the load comes on. 1 is steady. */
  lamps: number
  /** Black over the picture, 0 to 1. */
  blackout: number
  /** Hold the wearer's movement, trigger and reload. */
  hold: boolean
  /** Nothing can bring the wearer down. */
  spare: boolean
  /** Only this script is on the radio. */
  mute: boolean
  card: Card | null
}

export const SCRIPT = {
  brief: [
    'Control. You’re in the east hall. Ward power’s been out since the call.',
    'Generator’s on your left, just past the first door. Get it running.',
    'Then push through the double doors at the far end.',
    'Copy. Stay on my light.',
  ],
  sweepClear: ['Hall’s clear. Generator, left wall. Get it running.'],
  cranking: ['On the panel. Starting it up.'],
  stalled: ['Don’t stop now. Get back on it.'],
  caught: ['It caught. We’ve got power.', 'That’s loud. Everything in this wing heard that.'],
  holdClear: ['That’s two. Don’t relax, something else is moving.'],
  surge: ['Here they come. Watch both ends!'],
  surgeClear: ['That’s the last of them. Far end, through the double doors.'],
  extract: [
    'At the ward doors. Hall’s clear.',
    'Copy, Unit Four. Power’s showing on our board.',
    'Good work. Day shift can take it from here. Control out.',
  ],
  failed: ['Unit Four? Unit Four, respond.', 'Nothing. Control, we’ve lost the camera.'],
  hints: {
    brief: 'Generator’s on your left, just past the first door.',
    sweep: 'Something’s still in here. Find it.',
    power: 'Generator’s on the left wall, past the first door.',
    hold: 'They’re in the hall. Watch your back.',
    surge: 'More of them. Keep turning.',
    exit: 'Far end. Through the double doors.',
  } as Partial<Record<Phase, string>>,
  retry: {
    brief: 'It’s still in the hall. Find it.',
    sweep: 'It’s still in the hall. Find it.',
    power: 'Generator. Get back on the panel.',
    hold: 'They’re still coming. Hold the hall.',
    surge: 'They’re still coming. Hold the hall.',
    exit: 'Doors are right there. Go!',
  } as Partial<Record<Phase, string>>,
  lastChance: 'That’s twice. I can’t keep dragging you out.',
} as const

const FIGHTING: ReadonlySet<Phase> = new Set(['brief', 'sweep', 'power', 'hold', 'surge', 'exit'])

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const ease = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

/** Seconds a caption needs on screen. */
export function readTime(text: string): number {
  return clamp(1.9 + text.length / 15, 2.2, 6)
}

/** In the order a run goes through them. */
export const PHASES: readonly Phase[] = ['brief', 'sweep', 'power', 'hold', 'surge', 'exit', 'extract', 'failed', 'over']
const rank = (phase: Phase) => PHASES.indexOf(phase)

interface Queued extends Line { at: number; upto: number }
export interface Say {
  /** The last phase the line still makes sense in. Later than that it is dropped unsaid. */
  upto?: Phase
  /** An answer to something the wearer just did. It goes ahead of everything
   * still waiting, which follows on after it. */
  urgent?: boolean
}

/** Paces scripted lines one at a time, so a live callout only ever cuts the
 * one on screen, never the rest of the brief. */
export class RadioScript {
  private queue: Queued[] = []
  private free = -Infinity

  private push(at: number, text: string, upto: number) {
    const start = Math.max(at, this.free)
    const duration = readTime(text)
    this.queue.push({ text, duration, at: start, upto })
    // The next one comes up while this is still the lower of two lines.
    this.free = start + Math.max(1.6, duration - 0.7)
  }

  say(now: number, texts: readonly string[], { upto = 'over', urgent = false }: Say = {}) {
    const waiting = urgent ? this.queue.splice(0) : []
    if (urgent) this.free = now
    for (const text of texts) this.push(now, text, rank(upto))
    for (const line of waiting) this.push(line.at, line.text, line.upto)
  }

  due(now: number, phase: Phase = 'brief'): Line[] {
    const current = rank(phase)
    this.queue = this.queue.filter(line => line.upto >= current)
    const out: Line[] = []
    while (this.queue.length && this.queue[0].at <= now) {
      const { text, duration } = this.queue.shift()!
      out.push({ text, duration })
    }
    return out
  }

  /** Seconds of talk still to come, including the last line's time on screen. */
  left(now: number): number {
    const last = this.queue.at(-1)
    return last ? last.at + last.duration - now : Math.max(0, this.free + 0.7 - now)
  }

  get idle() { return this.queue.length === 0 }

  clear(now: number) {
    this.queue = []
    this.free = now
  }
}

/** Lamp level when the generator takes the load: a sag, a surge, then steady. */
export function brownout(t: number): number {
  if (!(t >= 0)) return 1
  if (t < 0.18) return 1 - 0.62 * ease(t / 0.18)
  if (t < 0.5) return 0.38 + 0.9 * ease((t - 0.18) / 0.32)
  if (t < 1.4) return 1.28 - 0.28 * ease((t - 0.5) / 0.9)
  return 1
}

/** Standing at the generator, looking at its panel. */
export function working(p: { x: number; z: number; yaw: number }): boolean {
  const { panel, operate } = LEVEL
  const dx = panel.x - p.x, dz = panel.z - p.z
  // The panel faces +X, into the hall.
  if (-dx > operate.out || dx > 0.05 || Math.abs(dz) > operate.band) return false
  const d = Math.hypot(dx, dz)
  // Facing along the floor. Yaw 0 looks down -Z, positive yaw turns left.
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw)
  // Up against the panel any look at the wall will do.
  const ux = d < 0.3 ? -1 : dx / d, uz = d < 0.3 ? 0 : dz / d
  return fx * ux + fz * uz > LEVEL.operate.facing
}

export function atExit(p: { x: number; z: number }): boolean {
  return p.z < LEVEL.exit.z && Math.abs(p.x) < LEVEL.exit.x
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

interface Wave { quota: number; arrivals: number; last: number; opens: number }

export class LevelFlow<T> {
  phase: Phase = 'brief'
  /** When the current phase began. */
  since = 0
  kills = 0
  downs = 0
  rescues = 0
  starter = 0
  poweredAt: number | null = null
  outcome: Outcome | null = null
  private began: number | null = null
  private endedAt = 0
  private fadeAt: number | null = null
  private briefed = false
  private cranked = false
  private hintAt = 0
  private downed = false
  private doomed = false
  private wave: Wave = { quota: 0, arrivals: 0, last: 0, opens: 0 }
  private readonly known = new Map<T, boolean>()
  private readonly script = new RadioScript()

  /** The end card is up and has been for long enough to take input. */
  canRestart(time: number): boolean {
    return this.phase === 'over' && time - this.endedAt >= LEVEL.cardDelay
  }

  private enter(phase: Phase, time: number) {
    this.phase = phase
    this.since = this.hintAt = time
    if (phase === 'hold' || phase === 'surge') this.wave = { quota: 0, arrivals: 0, last: time, opens: time }
  }

  private count(contacts: readonly Contact<T>[], time: number) {
    for (const { id, alive } of contacts) {
      const was = this.known.get(id)
      if (alive && was !== true) {
        this.wave.arrivals++
        this.wave.last = time
      }
      if (!alive && was === true) this.kills++
      this.known.set(id, alive)
    }
  }

  step(input: FlowInput<T>): FlowFrame {
    const { time, dt, player, dark, contacts } = input
    this.began ??= time
    const alive = contacts.filter(c => c.alive).length
    const waiting = contacts.filter(c => !c.alive && !c.shown).length
    this.count(contacts, time)
    let cranking = false

    if (FIGHTING.has(this.phase)) {
      if (player.down && !this.downed) {
        this.downed = true
        this.downs++
        this.doomed = this.downs >= LEVEL.maxDowns
        this.starter = 0
        this.script.clear(time)
      }
      if (this.downed && this.doomed && dark) {
        this.script.clear(time)
        this.script.say(time + 0.6, SCRIPT.failed)
        this.enter('failed', time)
      } else if (this.downed && !player.down) {
        this.downed = false
        this.rescues++
        const retry = SCRIPT.retry[this.phase]
        this.script.say(time + 0.25, retry ? [retry] : [], { upto: this.phase })
        if (this.downs === LEVEL.maxDowns - 1) this.script.say(time, [SCRIPT.lastChance], { upto: 'exit' })
        this.wave.last = this.hintAt = time
      }
    }

    if (FIGHTING.has(this.phase) && !this.downed) cranking = this.advance(time, dt, player, alive, waiting, contacts.length)

    if (this.phase === 'extract' && this.fadeAt === null && this.script.idle && this.script.left(time) <= 0.3) {
      this.fadeAt = time
    }
    if (this.phase === 'extract' && this.fadeAt !== null && time - this.fadeAt >= LEVEL.fade) this.finish('cleared', time)
    if (this.phase === 'failed' && this.script.idle && this.script.left(time) <= 0) this.finish('lost', time)

    const ended = this.phase === 'failed' || this.phase === 'over'
    const fading = this.phase === 'extract' && this.fadeAt !== null
    const blackout = ended ? 1 : fading ? ease((time - this.fadeAt!) / LEVEL.fade) : 0
    const since = this.poweredAt === null ? -1 : time - this.poweredAt
    return {
      phase: this.phase,
      radio: this.script.due(time, this.phase),
      release: this.release(time),
      power: since < 0 ? 0 : ease(since / LEVEL.catchTime),
      cranking,
      starter: this.starter,
      lamps: brownout(since),
      blackout,
      hold: ended || fading,
      spare: ended || this.phase === 'extract',
      mute: ended || this.phase === 'extract',
      card: this.phase === 'over' && this.outcome ? {
        outcome: this.outcome, elapsed: this.endedAt - (this.began ?? 0), kills: this.kills, rescues: this.rescues,
      } : null,
    }
  }

  private finish(outcome: Outcome, time: number) {
    this.outcome = outcome
    this.endedAt = time
    this.enter('over', time)
  }

  private release(time: number): Release {
    if (this.downed) return 'hold'
    const { quota, arrivals, opens } = this.wave
    if (time < opens || arrivals >= quota) return 'hold'
    if (this.phase === 'hold') return 'enter'
    if (this.phase === 'surge') return 'return'
    return 'hold'
  }

  /** Where the generator is stops mattering once it runs, the doors once they are reached. */
  private brief(time: number) {
    this.briefed = true
    const [where, what, doors, partner] = SCRIPT.brief
    this.script.say(time, [where, what], { upto: 'power' })
    this.script.say(time, [doors], { upto: 'exit' })
    this.script.say(time, [partner], { upto: 'surge' })
  }

  private hint(time: number) {
    const text = SCRIPT.hints[this.phase]
    if (!text || time - this.hintAt < LEVEL.hint || !this.script.idle) return
    this.hintAt = time
    this.script.say(time, [text], { upto: this.phase })
  }

  /** One step of the current objective. Returns true while the starter turns. */
  private advance(time: number, dt: number, player: FlowInput<T>['player'], alive: number, waiting: number,
    total: number): boolean {
    const wave = this.wave
    switch (this.phase) {
      case 'brief': {
        if (!this.briefed && time >= LEVEL.briefAt) {
          this.brief(time)
        }
        const walked = Math.hypot(player.x - LEVEL.start.x, player.z - LEVEL.start.z) > LEVEL.briefWalk
        if ((this.briefed && this.script.idle) || walked) {
          // Walking off before the radio has spoken still hears all of it.
          if (!this.briefed) this.brief(time)
          this.enter('sweep', time)
        }
        return false
      }
      case 'sweep':
        if (alive === 0 && (this.kills > 0 || time - this.since >= LEVEL.sweepGrace)) {
          this.script.say(time, SCRIPT.sweepClear, { upto: 'power' })
          this.enter('power', time)
        } else this.hint(time)
        return false
      case 'power': {
        if (this.poweredAt !== null) {
          if (time - this.poweredAt >= LEVEL.catchTime) {
            this.enter('hold', time)
            // Whoever has not come in yet heard that.
            this.wave.quota = waiting
          }
          return false
        }
        const on = working(player)
        if (on) {
          if (!this.cranked) this.script.say(time, SCRIPT.cranking, { upto: 'power', urgent: true })
          this.cranked = true
          this.starter = Math.min(1, this.starter + dt / LEVEL.operate.seconds)
          this.hintAt = time
          if (this.starter >= 1) {
            this.poweredAt = time
            this.script.say(time, SCRIPT.caught, { upto: 'hold', urgent: true })
          }
          return this.starter < 1
        }
        if (this.starter > 0.25 && this.starter - LEVEL.operate.decay * dt <= 0.25) {
          this.script.say(time, SCRIPT.stalled, { upto: 'power', urgent: true })
        }
        this.starter = Math.max(0, this.starter - LEVEL.operate.decay * dt)
        this.hint(time)
        return false
      }
      case 'hold':
      case 'surge': {
        // A reinforcement that cannot get into the hall is not worth waiting for.
        if (wave.arrivals < wave.quota && time >= wave.opens && time - Math.max(wave.last, wave.opens) > LEVEL.stall) {
          wave.quota = wave.arrivals
        }
        if (wave.arrivals >= wave.quota && alive === 0 && time >= wave.opens) {
          if (this.phase === 'hold') {
            if (wave.quota > 0) this.script.say(time, SCRIPT.holdClear, { upto: 'surge' })
            this.enter('surge', time)
            // Everyone who has fallen in here gets up once more, and one twice.
            this.wave.quota = total > 0 ? total + 1 : 0
            this.wave.opens = time + (total > 0 ? LEVEL.lull : 0)
            if (total > 0) this.script.say(this.wave.opens, SCRIPT.surge, { upto: 'surge' })
          } else {
            this.script.say(time, SCRIPT.surgeClear, { upto: 'exit' })
            this.enter('exit', time)
          }
        } else this.hint(time)
        return false
      }
      case 'exit':
        if (atExit(player)) {
          this.script.clear(time)
          this.script.say(time, SCRIPT.extract, { upto: 'extract' })
          this.enter('extract', time)
        } else this.hint(time)
        return false
    }
    return false
  }
}
