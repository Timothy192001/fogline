// The day's action as a script, played over every section of the repeating
// front (assault.ts): stand to, sit out their bombardment, hold the fire step
// against their assault, then our own guns on their line and the whistle.
// From there the crossing, the drop into their trench and its capture are the
// assault's own, and the script only follows along: signal rockets over the
// open, the officer's shouts, and the end of the section when it is taken or
// the line goes down. The first section plays the whole day; later sections
// are brisker (our guns, the whistle, now and then a counter-attack first), so
// the front keeps rolling forward as it did before the script existed.
//
// Pure (no three, no page): each frame it reads what the front did and hands
// back cues (radio lines, whistles, shells, rockets, waves) for the modules to
// play out. modules/mission.ts runs it.
import type { Assault, Loss } from './assault.ts'
import { PITCH } from './assault.ts'
import { inTrench } from './layout.ts'

export type Phase = 'standTo' | 'barrage' | 'assault' | 'lull' | 'bombard' | 'whistle' | 'push' | 'storm' | 'won' | 'lost'
export const PHASES: readonly Phase[] = ['standTo', 'barrage', 'assault', 'lull', 'bombard', 'whistle', 'push', 'storm', 'won', 'lost']
/** Phases before the whistle: the script holds the line on its fire step. */
const STANDING: readonly Phase[] = ['standTo', 'barrage', 'assault', 'lull', 'bombard']

export type Vec3 = readonly [number, number, number]

export type Cue =
  /** A line on the radio captions, shown for `time` seconds. */
  | { kind: 'radio'; text: string; time: number }
  /** A sound somewhere (whistles taken up down the line). `delay` seconds from now. */
  | { kind: 'sound'; name: string; at?: Vec3; volume: number; rate?: number; delay?: number }
  /** A shell lands at (x, z) in `fall` seconds; `size` 0..1. `ours` for our own guns. */
  | { kind: 'shell'; x: number; z: number; size: number; fall: number; ours: boolean }
  /** A signal rocket fired from (x, z) to burst over no-man's-land: theirs
   * calling down their guns, ours lifting our barrage onto their line. */
  | { kind: 'flare'; x: number; z: number; ours: boolean }
  /** Send `count` of their men across at our fire step. */
  | { kind: 'wave'; wave: number; count: number }
  /** The line is broken before the whistle. */
  | { kind: 'lose'; reason: Loss }

/** What the front did this frame, gathered by modules/mission.ts. */
export interface MissionInput {
  dt: number
  /** The wearer's feet (section-local metres, as assault.ts keeps them). */
  x: number
  z: number
  phase: Assault['phase']
  stage: Assault['stage']
  /** How far the wearer is stood up to the fire step (infantry.ts lift, 0..1). */
  standing: number
  /** Their men of the waves on their feet, those at our wire, and those yet to leave their line. */
  attackers: number
  atWire: number
  pending: number
  /** Held up by wire this frame. */
  snagged: boolean
}

/** How long each part of a section's script runs (s), and the waves of their attack. */
export interface Script {
  standTo: number
  barrage: number
  waves: readonly number[]
  lull: number
  bombard: number
}

export const SCRIPT = {
  /** Seconds after a wave is down before the next leaves their line. */
  waveGap: 3.5,
  /** Or this long after it set out, if it is still out there. */
  waveTimeout: 28,
  /** And this long after the last one set out, the attack is spent either way. */
  spent: 40,
  /** Signal rockets go up every this many seconds while men are out in the open. */
  flareEvery: [5.5, 9.5] as readonly [number, number],
  /** This many of theirs at our wire at once, for this long (s), and the line is broken. */
  breach: 3,
  hold: 5,
  /** Seconds between reminders to go over, once the whistle has gone. */
  nag: 8.5,
  /** Their guns open on this section every so many sections, and then they come. */
  counter: 3,
} as const

/** The first section plays the whole day; later ones are brisker. `lite`
 * (phones and low quality) has fewer men to send, so smaller waves. */
export function scriptFor(section: number, lite: boolean): Script {
  if (section <= 1) {
    return { standTo: 8, barrage: 15, waves: lite ? [2, 3] : [3, 4], lull: 5, bombard: 11 }
  }
  if (section % SCRIPT.counter === 0) {
    const n = Math.min(lite ? 3 : 5, 2 + Math.floor(section / SCRIPT.counter))
    return { standTo: 2.6, barrage: 6, waves: [n], lull: 3, bombard: 5 }
  }
  return { standTo: 2.6, barrage: 0, waves: [], lull: 0, bombard: 5 }
}

const RADIO = {
  standTo: ['Stand to. Heads below the bags till they come.', 'Quiet out there... too quiet.'],
  regroup: 'Ladders up. Our guns first, then we go again.',
  incoming: 'Incoming! Get down, get down!',
  barrage: ['Hold on! Stay low, it will lift!', 'Stretcher bearers to the next bay!'],
  lifted: 'It\'s lifted! Up on the fire step, here they come!',
  wave: ['More of them, left front!', 'Second line coming through the holes!', 'Keep firing! Don\'t let them reach the wire!'],
  getUp: 'Get up on the step and fire, man!',
  wire: 'They\'re at the wire! Shoot them down!',
  lull: 'They\'re falling back... Cease fire. Cease fire.',
  bombard: ['That\'s our guns on their wire.', 'Bayonets fixed. When the whistle goes, we go together.'],
  nag: ['Up the step and over the bags, lad!', 'Don\'t leave them out there alone! Over!', 'Over the left wall! Go!'],
  push: ['Stay with me! Keep low, use the holes!', 'Their wire is cut! Find the gaps!'],
  snag: 'You\'re on the wire! Work along it to a gap!',
  overrun: 'They\'re through the wire! Fall back!',
} as const

/** Seeded generator, so a section's script plays the same every time. */
export function seeded(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

/** Near our trench, opened out a little: none of their shells lands in it in
 * this script (it would be the end of the section). */
function nearOurs(x: number, z: number, margin: number) {
  for (const dx of [-margin, 0, margin]) for (const dz of [-margin, 0, margin]) if (inTrench(x + dx, z + dz)) return true
  return false
}

/** Where one of their shells lands during the bombardment: all round our
 * line, mostly short or long, now and then close enough to rain earth into the bay. */
export function barrageTarget(random: () => number, nearZ: number): { x: number; z: number; size: number } {
  for (let i = 0; i < 12; i++) {
    const close = random() < 0.22
    const r = close ? 3.5 + random() * 5 : 8 + random() * 26
    const a = random() * Math.PI * 2
    const x = 0.9 + Math.cos(a) * r * 1.2, z = nearZ + Math.sin(a) * r
    // Short of our line, not beyond their own: their gunners know where we are.
    if (x < -PITCH + 6 || nearOurs(x, z, 2.4)) continue
    return { x, z, size: close ? 0.75 + random() * 0.25 : 0.35 + random() * 0.5 }
  }
  return { x: -12, z: nearZ, size: 0.5 }
}

/** Where one of our shells lands on their line before the whistle: on their
 * trench, their wire and the ground behind, along the stretch we go for. */
export function bombardTarget(random: () => number, nearZ: number): { x: number; z: number; size: number } {
  return { x: -PITCH + 7 - random() * 16, z: nearZ - 20 + random() * 30, size: 0.5 + random() * 0.5 }
}

export class Mission {
  readonly section: number
  readonly script: Script
  phase: Phase
  /** Seconds in the current phase, and since the start. */
  clock = 0
  total = 0
  /** Waves sent so far. */
  wave = 0
  private sinceWave = 0
  private waveClear = 0
  private nextShell = 0
  private nextFlare = 4
  private nextNag: number = SCRIPT.nag
  private snagNag = 0
  private breached = 0
  private said = new Set<string>()
  private cues: Cue[] = []
  private readonly random: () => number

  constructor(section = 1, lite = false, start: Phase = 'standTo', seed = 1916) {
    this.section = section
    this.script = scriptFor(section, lite)
    this.random = seeded(seed + section * 7919)
    // Parts this section's script leaves out are passed straight through.
    this.phase = this.next(start, true)
    if (PHASES.indexOf(this.phase) > PHASES.indexOf('assault')) this.wave = this.script.waves.length
  }

  /** The whistle has not gone yet: the line stands to on its fire step and fights from there. */
  get holding() { return STANDING.includes(this.phase) }

  /** `phase` if this section's script plays it, else the next part that it does. */
  private next(phase: Phase, inclusive = false): Phase {
    const s = this.script
    for (let i = PHASES.indexOf(phase) + (inclusive ? 0 : 1); i < PHASES.length; i++) {
      const p = PHASES[i]
      if (p === 'barrage' && !s.barrage) continue
      if ((p === 'assault' || p === 'lull') && !s.waves.length) continue
      return p
    }
    return 'won'
  }

  private radio(text: string, time = 2.7) { this.cues.push({ kind: 'radio', text, time }) }
  /** A line said once per section, at most. */
  private once(key: string, text: string, time?: number) {
    if (this.said.has(key)) return
    this.said.add(key)
    this.radio(text, time)
  }
  /** `seconds` into the phase, once. */
  private at(seconds: number, key: string, run: () => void) {
    if (this.clock < seconds || this.said.has(`${this.phase}:${key}`)) return
    this.said.add(`${this.phase}:${key}`)
    run()
  }
  private enter(phase: Phase) {
    if (phase === 'lost') this.fell = this.phase
    this.phase = phase
    this.clock = 0
    this.onEnter()
  }
  private whistles(x: number, z: number, count: number, spread: number, volume: number) {
    for (let i = 0; i < count; i++) {
      const dz = (i - (count - 1) / 2) * spread + (this.random() - 0.5) * spread * 0.5
      this.cues.push({ kind: 'sound', name: 'whistle', at: [x + (this.random() - 0.5) * 3, 2.2, z + dz],
        volume, rate: 0.92 + this.random() * 0.16, delay: 0.2 + i * (0.25 + this.random() * 0.5) })
    }
  }

  /** Each part of the day opens with its own sounds and words. */
  private onEnter() {
    const z = this.z
    if (this.phase === 'assault') {
      // Their whistles, far off across the wire: they are coming.
      this.whistles(-PITCH + 1, z, 5, 14, 0.35)
      this.radio(RADIO.lifted, 3)
      this.nextFlare = 2.5
      this.sinceWave = 0
    } else if (this.phase === 'bombard') this.nextShell = 0.6
    else if (this.phase === 'whistle') {
      // The officer's whistle is the assault's own; the line takes it up either side.
      this.whistles(0.4, z, 4, 26, 0.6)
      this.nextNag = SCRIPT.nag
      this.nextFlare = 3
    }
  }

  private z = 0
  private started = false
  /** The part of the day the line went down in. */
  fell: Phase = 'standTo'

  step(input: MissionInput): Cue[] {
    const { dt } = input
    this.cues = []
    this.z = input.z
    this.clock += dt
    this.total += dt
    // The front decides how a section ends: taken, or the wearer down.
    if (input.phase === 'secured' && this.phase !== 'won') this.enter('won')
    if (input.phase === 'down' && this.phase !== 'lost') this.enter('lost')
    if (this.phase === 'won' || this.phase === 'lost') return this.cues
    if (!this.started) {
      this.started = true
      this.onEnter()
    }
    const r = this.random, s = this.script
    switch (this.phase) {
      case 'standTo': {
        if (this.section === 1) {
          // After the front's own word about the whistle (modules/advance.ts).
          this.at(3.8, 'a', () => this.radio(RADIO.standTo[0], 3))
          this.at(2.2, 'whistles', () => this.whistles(0.4, input.z, 4, 22, 0.55))
          this.at(6.2, 'b', () => this.radio(RADIO.standTo[1], 1.6))
        } else this.at(2.4, 'a', () => this.radio(RADIO.regroup))
        if (s.barrage) {
          this.at(s.standTo - 1.4, 'first', () => {
            const t = barrageTarget(r, input.z)
            this.cues.push({ kind: 'shell', ...t, size: 0.8, fall: 1.3, ours: false })
          })
          this.at(s.standTo - 0.6, 'incoming', () => this.radio(RADIO.incoming, 2.2))
        }
        if (this.clock >= s.standTo) this.enter(this.next('standTo'))
        break
      }
      case 'barrage': {
        // Drumfire building to its height and dying away.
        const k = this.clock / s.barrage
        const rate = 0.7 + 2.6 * Math.sin(Math.PI * Math.min(1, k * 1.15))
        this.nextShell -= dt * rate
        if (this.nextShell <= 0 && k < 0.93) {
          this.nextShell = 0.5 + r() * 0.8
          const t = barrageTarget(r, input.z)
          this.cues.push({ kind: 'shell', ...t, fall: 0.9 + r() * 0.6, ours: false })
        }
        this.at(Math.min(3, s.barrage * 0.3), 'a', () => this.radio(RADIO.barrage[0]))
        if (s.barrage > 10) this.at(8.5, 'b', () => this.radio(RADIO.barrage[1]))
        if (this.clock >= s.barrage) this.enter(this.next('barrage'))
        break
      }
      case 'assault': {
        if (this.broken(input)) break
        if (input.atWire > 0) this.once('wire', RADIO.wire)
        this.flares(dt, input, false)
        this.sinceWave += dt
        const out = input.attackers + input.pending
        if (this.wave === 0 && this.clock > 2.2) this.send()
        else if (this.wave > 0 && this.wave < s.waves.length) {
          this.waveClear = out === 0 ? this.waveClear + dt : 0
          if (this.waveClear > SCRIPT.waveGap || this.sinceWave > SCRIPT.waveTimeout) {
            this.radio(RADIO.wave[(this.wave - 1) % RADIO.wave.length])
            this.send()
          }
        } else if (this.wave >= s.waves.length) {
          this.waveClear = out === 0 ? this.waveClear + dt : 0
          if (this.waveClear > 1.5 || this.sinceWave > SCRIPT.spent) this.enter(this.next('assault'))
        }
        if (this.clock > 14 && input.standing < 0.5) this.once('getUp', RADIO.getUp)
        break
      }
      case 'lull': {
        if (this.broken(input)) break
        this.at(0.5, 'a', () => this.radio(RADIO.lull))
        if (this.clock >= s.lull) this.enter(this.next('lull'))
        break
      }
      case 'bombard': {
        this.nextShell -= dt
        if (this.nextShell <= 0 && this.clock < s.bombard - 1) {
          this.nextShell = 0.25 + r() * 0.55
          const t = bombardTarget(r, input.z)
          // Our guns are miles behind: the shells come over our heads.
          this.cues.push({ kind: 'shell', ...t, fall: 1.4 + r() * 0.5, ours: true })
        }
        if (this.section === 1) {
          this.at(1.2, 'a', () => this.radio(RADIO.bombard[0]))
          this.at(5.5, 'b', () => this.radio(RADIO.bombard[1], 3))
        }
        if (this.clock >= s.bombard) this.enter('whistle')
        break
      }
      case 'whistle': {
        this.flares(dt, input, true)
        if (input.phase === 'advance' && input.stage !== 'ready') {
          this.enter('push')
          break
        }
        if (input.phase !== 'advance') break
        this.nextNag -= dt
        if (this.nextNag <= 0) {
          this.nextNag = SCRIPT.nag
          this.radio(RADIO.nag[Math.floor(r() * RADIO.nag.length)])
        }
        break
      }
      case 'push': {
        this.flares(dt, input, true)
        this.at(4, 'a', () => this.radio(RADIO.push[0]))
        this.at(10, 'b', () => this.radio(RADIO.push[1]))
        this.snagNag -= dt
        if (input.snagged && this.snagNag <= 0) {
          this.snagNag = 10
          this.radio(RADIO.snag)
        }
        if (input.stage === 'drop' || input.stage === 'clear') this.enter('storm')
        break
      }
      case 'storm':
        break
    }
    return this.cues
  }

  /** Their men at our wire in strength, and not shot down in time: the line is broken. */
  private broken(input: MissionInput) {
    this.breached = input.atWire >= SCRIPT.breach ? this.breached + input.dt : 0
    if (this.breached >= SCRIPT.hold) this.lose('overrun')
    else if (this.breached > 0) this.once('breach', RADIO.wire)
    return this.phase === 'lost'
  }

  private lose(reason: Loss) {
    this.radio(RADIO.overrun, 3)
    this.cues.push({ kind: 'lose', reason })
    this.enter('lost')
  }

  private send() {
    const count = this.script.waves[this.wave]
    this.wave++
    this.sinceWave = 0
    this.waveClear = 0
    this.cues.push({ kind: 'wave', wave: this.wave, count })
  }

  /** Signal rockets over no-man's-land: theirs while they come at us, both
   * sides' while we are out in the open. */
  private flares(dt: number, input: MissionInput, push: boolean) {
    this.nextFlare -= dt
    if (this.nextFlare > 0) return
    const [a, b] = SCRIPT.flareEvery
    this.nextFlare = a + this.random() * (b - a)
    const ours = this.random() < (push ? 0.4 : 0.3)
    this.cues.push({ kind: 'flare', x: ours ? 0.3 : -PITCH - 0.4, z: input.z - 14 + this.random() * 22, ours })
  }
}

/** Where a section's script starts again after the line went down: their
 * attack again if it fell before our whistle, our guns if it fell after. */
export function retryPhase(mission: Mission): Phase {
  const i = PHASES.indexOf(mission.fell)
  return mission.script.waves.length && i <= PHASES.indexOf('lull') ? 'assault' : 'bombard'
}

/** `&phase=bombard` in the address starts the first section part-way through
 * (for checks). Anything past the whistle starts at the whistle. */
export function startPhase(search: string): Phase {
  const p = new URLSearchParams(search).get('phase')
  const phase = PHASES.find(phase => phase === p)
  if (!phase) return 'standTo'
  return PHASES.indexOf(phase) > PHASES.indexOf('whistle') ? 'whistle' : phase
}

/** Radio lines from any module: modules/advance.ts shows them on its captions. */
export const RADIO_EVENT = 'bodycam-trench:radio'
export interface RadioLine { text: string; time?: number }

/** Sound requests from any module: modules/audio.ts plays them. */
export const SOUND_EVENT = 'bodycam-trench:sound'
export interface SoundRequest {
  name: string
  at?: Vec3
  volume?: number
  rate?: number
  /** Seconds from now. */
  delay?: number
  /** Distance where it starts to fall off (m). */
  ref?: number
  /** Ambience sits under the action in the mix. */
  ambience?: boolean
}
