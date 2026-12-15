// Which clip the WW2 rifleman (the player's third-person body, engine/rifleman.ts) plays, from Fogline's own player
// state. Adapted from GameCharacterStudio's SoldierController.js state machine, but with no movement of its own:
// fps.ts stays the only movement and physics; this only reads speed, ground contact and posture each frame.
// Pure (no three, no page) so it can be tested: riflemanstate.test.ts.

export type Posture = 'stand' | 'crouch' | 'prone'
export type RState =
  | 'Idle' | 'Walk' | 'Sprint' | 'JumpStart' | 'JumpAir' | 'JumpLand' | 'CrouchIdle' | 'CrouchWalk' | 'ProneIdle' | 'ProneCrawl'
  | 'StandToCrouch' | 'CrouchToProne' | 'ProneToStand' | 'StandToProne'

/** Clip names in ww2_rifleman.glb. */
export const RIFLEMAN_CLIPS: Record<RState, string> = {
  Idle: 'Idle_Combat', Walk: 'Walk_Forward', Sprint: 'Run_Sprint',
  JumpStart: 'Jump_Start', JumpAir: 'Jump_Air_Loop', JumpLand: 'Jump_Land',
  CrouchIdle: 'Crouch_Idle', CrouchWalk: 'Crouch_Walk', ProneIdle: 'Prone_Idle', ProneCrawl: 'Prone_Crawl',
  StandToCrouch: 'Stand_To_Crouch', CrouchToProne: 'Crouch_To_Prone', ProneToStand: 'Prone_To_Stand', StandToProne: 'Stand_To_Prone',
}
/** Played once (then the machine moves on by itself). */
export const ONE_SHOT: ReadonlySet<RState> = new Set(['JumpStart', 'JumpLand', 'StandToCrouch', 'CrouchToProne', 'ProneToStand', 'StandToProne'])

export const RIFLEMAN = {
  /** Ground speed (m/s) each locomotion clip was authored at (SoldierController.js clipSpeeds). */
  clipSpeed: { Walk: 0.957, Sprint: 6.18, CrouchWalk: 0.954, ProneCrawl: 0.352 } as Partial<Record<RState, number>>,
  /** Playback rate limits (SoldierController maxTimeScale 2.2; the crawl may go a little faster: Fogline crawls at 0.9 m/s). */
  minRate: 0.5,
  maxRate: 2.2,
  maxCrawlRate: 2.6,
  /** Moving above this (m/s) plays a moving clip (third.ts uses the same 0.25). */
  moving: 0.25,
  /** Standing: Walk_Forward below this speed (m/s), Run_Sprint above (Fogline's 3 m/s walk is a jog: Run_Sprint at 0.5x). */
  runAbove: 2.2,
  /** Tim: "he runs slow and it looks robotic". At Fogline's 3.3 m/s jog the run clip at its matched rate (0.53x)
   *  was a slow-motion sprint; above runAbove it never plays slower than this (a livelier, shorter-looking stride). */
  jogRate: 0.84,
  /** Posture transitions are skipped when moving faster than this (the clips are in place). */
  transitionMax: 0.6,
  /** Off the ground this long without a jump (s): falling (Jump_Air_Loop). */
  fallAfter: 0.25,
  /** Jump_Start plays faster: Fogline's jump is a short hop. */
  jumpStartRate: 1.6,
  /** Default cross-fade (s). */
  fade: 0.25,
}

export interface RiflemanIn {
  speed: number
  grounded: boolean
  jumped: boolean
  landed: boolean
  crouching: boolean
  proning: boolean
  sliding: boolean
  sprinting: boolean
  climbing: boolean
}

export interface RiflemanOut {
  state: RState
  /** True on the frame the state changed (start the clip with `fade`). */
  changed: boolean
  fade: number
  /** Clip playback rate (negative never: backing away is the caller's choice). */
  rate: number
}

export function postureOf(i: Pick<RiflemanIn, 'crouching' | 'proning' | 'sliding'>): Posture {
  return i.proning ? 'prone' : i.crouching || i.sliding ? 'crouch' : 'stand'
}

export function idleFor(p: Posture): RState {
  return p === 'crouch' ? 'CrouchIdle' : p === 'prone' ? 'ProneIdle' : 'Idle'
}

/** The posture change clip, or null for a plain cross-fade (crouch to stand has none). */
export function transitionFor(from: Posture, to: Posture): RState | null {
  if (from === to) return null
  if (from === 'prone') return 'ProneToStand' // to a crouch too, then Crouch_Idle
  if (to === 'prone') return from === 'stand' ? 'StandToProne' : 'CrouchToProne'
  if (from === 'stand' && to === 'crouch') return 'StandToCrouch'
  return null
}

export class RiflemanStates {
  state: RState = 'Idle'
  posture: Posture = 'stand'
  private left = 0 // seconds left of the playing one-shot
  private air = 0
  private run = false
  /** durations: each one-shot clip's length in seconds at rate 1 (missing clips fall back to a plain cross-fade). */
  private durations: Partial<Record<RState, number>>
  constructor(durations: Partial<Record<RState, number>>) { this.durations = durations }

  private go(s: RState, fade: number, rate = 1): RiflemanOut {
    const changed = s !== this.state
    this.state = s
    if (ONE_SHOT.has(s) && changed) this.left = (this.durations[s] ?? 0) / rate
    return { state: s, changed, fade, rate }
  }

  private locomotion(i: RiflemanIn): RState {
    const moving = i.speed > RIFLEMAN.moving
    if (this.posture === 'prone') return moving ? 'ProneCrawl' : 'ProneIdle'
    if (this.posture === 'crouch') return i.sliding ? 'CrouchIdle' : moving ? 'CrouchWalk' : 'CrouchIdle'
    if (!moving) return 'Idle'
    // a little hysteresis so a speed near the line doesn't flick between walk and run
    this.run = i.speed > RIFLEMAN.runAbove + (this.run ? -0.2 : 0.2) || (i.sprinting && i.speed > 1.5)
    return this.run ? 'Sprint' : 'Walk'
  }

  rateFor(s: RState, speed: number): number {
    const authored = RIFLEMAN.clipSpeed[s]
    if (!authored) return 1
    const max = s === 'ProneCrawl' ? RIFLEMAN.maxCrawlRate : RIFLEMAN.maxRate
    const min = s === 'Sprint' && speed > RIFLEMAN.runAbove ? RIFLEMAN.jogRate : RIFLEMAN.minRate
    return Math.min(max, Math.max(min, speed / authored))
  }

  step(dt: number, i: RiflemanIn): RiflemanOut {
    this.left -= dt
    this.air = i.grounded || i.climbing ? 0 : this.air + dt
    const want = postureOf(i)
    const s = this.state
    // ladders: stand still in the idle (third.ts places the body on the rungs)
    if (i.climbing) { this.posture = 'stand'; return this.go('Idle', 0.3) }
    // jumping: start, in the air, land
    if (i.jumped && want !== 'prone') { this.posture = want === 'crouch' ? 'stand' : want; return this.go('JumpStart', 0.1, RIFLEMAN.jumpStartRate) }
    if (s === 'JumpStart') {
      if (this.left > 0 && !i.landed) return this.go(s, 0)
      return i.grounded ? this.go('JumpLand', 0.12) : this.go('JumpAir', 0.15)
    }
    if (s === 'JumpAir') {
      if (!i.grounded && !i.landed) return this.go(s, 0)
      return this.go('JumpLand', 0.1)
    }
    if (!i.grounded && this.air > RIFLEMAN.fallAfter && want !== 'prone') return this.go('JumpAir', 0.3)
    if (s === 'JumpLand') {
      if (this.left > 0 && i.speed < 2 && want === this.posture) return this.go(s, 0)
    }
    // posture changes: the transition clip (standing still) or a cross-fade (moving)
    if (want !== this.posture) {
      const from = this.posture
      this.posture = want
      const t = transitionFor(from, want)
      if (t && this.durations[t] && i.speed < RIFLEMAN.transitionMax) return this.go(t, 0.2)
      const next = this.locomotion(i)
      return this.go(next, 0.35, this.rateFor(next, i.speed))
    }
    if (ONE_SHOT.has(s) && s !== 'JumpLand') {
      if (this.left > 0 && i.speed < RIFLEMAN.transitionMax) return this.go(s, 0)
    }
    const next = this.locomotion(i)
    return this.go(next, RIFLEMAN.fade, this.rateFor(next, i.speed))
  }
}
