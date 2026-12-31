// The day's action as a script: stand to, sit out their bombardment, hold
// the fire step against their assault, then our own guns, the whistle, over
// the top, across no-man's-land and into their trench. Pure (no three, no
// page): each frame it reads what the world did and hands back cues (radio
// lines, whistles, shells, flares, waves) for the modules to play out.
import { ENEMY, seeded } from './field.ts'
import { WALKWAY } from './layout.ts'
import type { Zone } from './ground.ts'

export type Phase = 'standTo' | 'barrage' | 'assault' | 'lull' | 'bombard' | 'whistle' | 'push' | 'storm' | 'won' | 'lost'
export const PHASES: readonly Phase[] = ['standTo', 'barrage', 'assault', 'lull', 'bombard', 'whistle', 'push', 'storm', 'won', 'lost']

export type Vec3 = readonly [number, number, number]

export type Cue =
  | { kind: 'radio'; text: string }
  /** A sound somewhere (whistles, far guns). `delay` seconds from now. */
  | { kind: 'sound'; name: string; at?: Vec3; volume: number; rate?: number; delay?: number }
  /** A shell will land at (x, z) in `fall` seconds; `size` 0..1. `ours` for our own guns. */
  | { kind: 'shell'; x: number; z: number; size: number; fall: number; ours: boolean }
  /** A signal rocket fired up from (x, z) to burst over no-man's-land: theirs
   * calling down their guns, ours lifting our barrage onto their line. */
  | { kind: 'flare'; x: number; z: number; ours: boolean }
  /** Send `count` men across at us. */
  | { kind: 'wave'; wave: number; count: number }
  /** The order to go: our men climb their ladders. */
  | { kind: 'over' }
  | { kind: 'end'; won: boolean; reason: Reason }

export type Reason = 'taken' | 'killed' | 'overrun'

/** What the world did this frame, gathered by the modules. */
export interface MissionInput {
  dt: number
  zone: Zone
  /** The wearer is down and will not get up. */
  dead: boolean
  /** Snagged on uncut wire this frame. */
  snagged: boolean
  x: number
  z: number
  /** Their attackers still on their feet, and how many of the wave are yet to come. */
  attackers: number
  pending: number
  /** Their men loose inside our trench. */
  raiders: number
  /** Their men still holding their own trench. */
  defenders: number
}

export const SCRIPT = {
  standTo: 6.5,
  barrage: 15,
  lull: 5,
  bombard: 11,
  /** Men in each wave of their assault. */
  waves: [4, 5, 6] as readonly number[],
  /** Seconds after a wave is down before the next leaves their trench. */
  waveGap: 3.5,
  /** Or this long after it set out, if it is still out there. */
  waveTimeout: 42,
  /** Signal rockets go up every this many seconds while someone is out in the open. */
  flareEvery: [5.5, 9.5] as readonly [number, number],
  /** This many of theirs in our trench at once and the line is broken. */
  breach: 3,
  /** Seconds between reminders to go over, once the whistle has gone. */
  nag: 8.5,
  /** Seconds after the end until the recording stops. */
  card: { won: 6.5, lost: 3.2 },
} as const

const RADIO = {
  standTo: ['Stand to. Bayonets fixed, heads below the bags.', 'Quiet out there... too quiet.'],
  incoming: 'Incoming! Get down, get down!',
  barrage: ['Hold on! Stay low, it will lift!', 'Stretcher bearers to bay four!'],
  lifted: 'It\'s lifted! Up on the fire step, here they come!',
  wave: ['More of them, left front!', 'Second line coming through the wire!', 'Keep firing! Don\'t let them in!'],
  getUp: 'Get up on the step and fire, man!',
  raid: 'They\'re in the trench! Bayonets!',
  lull: 'They\'re falling back... Cease fire. Cease fire.',
  bombard: ['That\'s our guns on their wire.', 'Ladders up. When the whistle goes, we go together.'],
  over: 'Over the top! Go, go, go!',
  nag: ['Up the ladder! Over, lad!', 'Don\'t leave them out there alone! Over!', 'Up on the step and over the bags!'],
  push: ['Stay with me! Keep low, use the holes!', 'Machine gun, front! Get into a shell hole!', 'Keep moving! Through the gaps in their wire!'],
  snag: 'You\'re on the wire! Find the gap, it\'s cut further along!',
  storm: 'In the trench! Clear it! Clear it!',
  clear: 'It\'s clear... it\'s clear.',
  won: 'Trench taken. Hold here, they\'ll come back for it.',
  lost: { killed: 'Man down! Man down!', overrun: 'They\'re through! Fall back, fall back!' },
} as const

/** Our trench, opened out a little: no shell of theirs lands inside it in this
 * script (it would be the end of the recording). */
function inOurTrench(x: number, z: number, margin: number) {
  return WALKWAY.some(r => x > r.x0 - margin && x < r.x1 + margin && z > r.z0 - margin && z < r.z1 + margin)
}

/** Where one of their shells lands during the bombardment: all round the line,
 * mostly short or long, now and then close enough to rain earth into the bay. */
export function barrageTarget(random: () => number, nearZ: number): { x: number; z: number; size: number } {
  for (let i = 0; i < 12; i++) {
    const close = random() < 0.22
    const r = close ? 3.5 + random() * 5 : 8 + random() * 30
    const a = random() * Math.PI * 2
    const x = 0.5 + Math.cos(a) * r * 1.2, z = nearZ + Math.sin(a) * r
    if (inOurTrench(x, z, 2.4)) continue
    return { x, z, size: close ? 0.75 + random() * 0.25 : 0.35 + random() * 0.5 }
  }
  return { x: -14, z: nearZ, size: 0.5 }
}

/** Where one of our shells lands on their line before the push. */
export function bombardTarget(random: () => number, nearZ: number): { x: number; z: number; size: number } {
  return { x: ENEMY.x1 + 6 - random() * 16, z: nearZ - 26 + random() * 44, size: 0.5 + random() * 0.5 }
}

export class Mission {
  phase: Phase
  /** Seconds in the current phase, and since the start. */
  clock = 0
  total = 0
  /** The whistle has gone: the wearer may climb out. */
  out = false
  /** Waves sent so far. */
  wave = 0
  ended: { won: boolean; reason: Reason; at: number } | null = null
  private sinceWave = 0
  private waveClear = 0
  private nextShell = 0
  private nextFlare = 4
  private nextNag = SCRIPT.nag
  private snagNag = 0
  private said = new Set<string>()
  private cues: Cue[] = []
  private readonly random: () => number

  constructor(start: Phase = 'standTo', seed = 1918) {
    this.random = seeded(seed)
    this.phase = start
    // Starting part-way through (for checks): what the earlier phases left behind.
    const i = PHASES.indexOf(start)
    if (i >= PHASES.indexOf('assault')) this.wave = start === 'assault' ? 0 : SCRIPT.waves.length
    if (i >= PHASES.indexOf('whistle') && start !== 'lost') this.out = true
    if (start === 'won' || start === 'lost') this.ended = { won: start === 'won', reason: start === 'won' ? 'taken' : 'killed', at: 0 }
  }

  /** Seconds until the recording should stop, or null while it runs. */
  cardIn(): number | null {
    if (!this.ended) return null
    const wait = this.ended.won ? SCRIPT.card.won : SCRIPT.card.lost
    return Math.max(0, this.ended.at + wait - this.total)
  }

  private radio(text: string) { this.cues.push({ kind: 'radio', text }) }
  /** A line said once per run, at most. */
  private once(key: string, text: string) {
    if (this.said.has(key)) return
    this.said.add(key)
    this.radio(text)
  }
  /** `at` seconds into the phase, once. */
  private at(seconds: number, key: string, run: () => void) {
    if (this.clock < seconds || this.said.has(`${this.phase}:${key}`)) return
    this.said.add(`${this.phase}:${key}`)
    run()
  }
  private enter(phase: Phase) {
    this.phase = phase
    this.clock = 0
  }
  private whistles(x: number, z: number, count: number, spread: number, volume: number) {
    for (let i = 0; i < count; i++) {
      const dz = (i - (count - 1) / 2) * spread + (this.random() - 0.5) * spread * 0.5
      this.cues.push({ kind: 'sound', name: 'whistle', at: [x + (this.random() - 0.5) * 3, 2.2, z + dz],
        volume, rate: 0.92 + this.random() * 0.16, delay: i * (0.25 + this.random() * 0.5) })
    }
  }
  private end(won: boolean, reason: Reason) {
    if (this.ended) return
    this.ended = { won, reason, at: this.total }
    this.radio(won ? RADIO.won : RADIO.lost[reason === 'overrun' ? 'overrun' : 'killed'])
    this.cues.push({ kind: 'end', won, reason })
    this.enter(won ? 'won' : 'lost')
  }

  step(input: MissionInput): Cue[] {
    const { dt } = input
    this.cues = []
    this.clock += dt
    this.total += dt
    if (this.ended) return this.cues
    if (input.dead) {
      this.end(false, 'killed')
      return this.cues
    }
    const r = this.random
    switch (this.phase) {
      case 'standTo': {
        this.at(0.6, 'a', () => this.radio(RADIO.standTo[0]))
        // Whistles up and down our own line: stand to.
        this.at(2.2, 'whistles', () => this.whistles(0.4, input.z, 4, 22, 0.55))
        this.at(3.6, 'b', () => this.radio(RADIO.standTo[1]))
        this.at(5.2, 'first', () => {
          const t = barrageTarget(r, input.z)
          this.cues.push({ kind: 'shell', ...t, size: 0.8, fall: 1.3, ours: false })
        })
        this.at(5.9, 'incoming', () => this.radio(RADIO.incoming))
        if (this.clock >= SCRIPT.standTo) this.enter('barrage')
        break
      }
      case 'barrage': {
        // Drumfire building to its height and dying away.
        const k = this.clock / SCRIPT.barrage
        const rate = 0.7 + 2.6 * Math.sin(Math.PI * Math.min(1, k * 1.15))
        this.nextShell -= dt * rate
        if (this.nextShell <= 0 && k < 0.93) {
          this.nextShell = 0.5 + r() * 0.8
          const t = barrageTarget(r, input.z)
          this.cues.push({ kind: 'shell', ...t, fall: 0.9 + r() * 0.6, ours: false })
        }
        this.at(3, 'a', () => this.radio(RADIO.barrage[0]))
        this.at(8.5, 'b', () => this.radio(RADIO.barrage[1]))
        if (this.clock >= SCRIPT.barrage) {
          this.enter('assault')
          // Their whistles, far off across the wire: they are coming.
          this.whistles(ENEMY.x1 + 1, input.z, 5, 14, 0.35)
          this.radio(RADIO.lifted)
          this.nextFlare = 2.5
          this.sinceWave = 0
        }
        break
      }
      case 'assault': {
        if (input.raiders >= SCRIPT.breach) { this.end(false, 'overrun'); break }
        if (input.raiders > 0) this.once('raid', RADIO.raid)
        this.flares(dt, input, false)
        this.sinceWave += dt
        const out = input.attackers + input.pending
        if (this.wave === 0 && this.clock > 2.2) this.send()
        else if (this.wave > 0 && this.wave < SCRIPT.waves.length) {
          this.waveClear = out === 0 ? this.waveClear + dt : 0
          if (this.waveClear > SCRIPT.waveGap || this.sinceWave > SCRIPT.waveTimeout) {
            this.radio(RADIO.wave[(this.wave - 1) % RADIO.wave.length])
            this.send()
          }
        } else if (this.wave >= SCRIPT.waves.length) {
          this.waveClear = out === 0 ? this.waveClear + dt : 0
          if (this.waveClear > 1.5) this.enter('lull')
        }
        if (this.clock > 14 && input.zone === 'trench') this.once('getUp', RADIO.getUp)
        break
      }
      case 'lull': {
        if (input.raiders >= SCRIPT.breach) { this.end(false, 'overrun'); break }
        this.at(0.5, 'a', () => this.radio(RADIO.lull))
        if (this.clock >= SCRIPT.lull) {
          this.enter('bombard')
          this.nextShell = 0.6
        }
        break
      }
      case 'bombard': {
        this.nextShell -= dt
        if (this.nextShell <= 0 && this.clock < SCRIPT.bombard - 1) {
          this.nextShell = 0.25 + r() * 0.55
          const t = bombardTarget(r, input.z)
          // Our guns are miles behind: the shells come over our heads.
          this.cues.push({ kind: 'shell', ...t, fall: 1.4 + r() * 0.5, ours: true })
        }
        this.at(1.2, 'a', () => this.radio(RADIO.bombard[0]))
        this.at(5.5, 'b', () => this.radio(RADIO.bombard[1]))
        if (this.clock >= SCRIPT.bombard) {
          this.enter('whistle')
          this.out = true
          // The officer's whistle, right here in the bay, and the line taking it up.
          this.cues.push({ kind: 'sound', name: 'whistle', at: [0.3, 1.6, input.z - 3], volume: 1, rate: 1 })
          this.cues.push({ kind: 'sound', name: 'whistle', at: [0.3, 1.6, input.z - 3], volume: 1, rate: 1.02, delay: 0.8 })
          this.whistles(0.4, input.z, 4, 26, 0.6)
          this.cues.push({ kind: 'over' })
          this.radio(RADIO.over)
          this.nextNag = SCRIPT.nag
        }
        break
      }
      case 'whistle': {
        this.flares(dt, input, true)
        if (input.zone === 'climb' || input.zone === 'field') {
          this.enter('push')
          break
        }
        this.nextNag -= dt
        if (this.nextNag <= 0) {
          this.nextNag = SCRIPT.nag
          this.radio(RADIO.nag[Math.floor(r() * RADIO.nag.length)])
        }
        break
      }
      case 'push': {
        this.flares(dt, input, true)
        this.at(2.5, 'a', () => this.radio(RADIO.push[0]))
        this.at(9, 'b', () => this.radio(RADIO.push[1]))
        if (input.x < -30) this.once('wire', RADIO.push[2])
        this.snagNag -= dt
        if (input.snagged && this.snagNag <= 0) {
          this.snagNag = 10
          this.radio(RADIO.snag)
        }
        if (input.zone === 'drop' || input.zone === 'enemy') {
          this.enter('storm')
          this.radio(RADIO.storm)
        }
        break
      }
      case 'storm': {
        if (input.defenders === 0) {
          this.at(0.8, 'clear', () => this.radio(RADIO.clear))
          if (this.clock > 2.6) this.end(true, 'taken')
        }
        break
      }
      case 'won':
      case 'lost':
        break
    }
    return this.cues
  }

  private send() {
    const count = SCRIPT.waves[this.wave]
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
    const ours = push ? this.random() < 0.4 : this.random() < 0.3
    const x = ours ? 0.3 : ENEMY.x0 - 2
    this.cues.push({ kind: 'flare', x, z: input.z - 14 + this.random() * 22, ours })
  }
}

/** `&phase=push` in the address starts the day part-way through (for checks). */
export function startPhase(search: string): Phase {
  const p = new URLSearchParams(search).get('phase')
  return PHASES.find(phase => phase === p) ?? 'standTo'
}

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

/** A wound to the wearer (0 .. 1 of what he can take), and where it came from. */
export const WOUND_EVENT = 'bodycam-trench:wound'
export interface Wound { amount: number; x: number; z: number; kind: 'round' | 'bayonet' | 'blast' }

/** Sent by the end of the recording to play it again (index.ts listens). */
export const RESTART_EVENT = 'bodycam-trench:restart'
