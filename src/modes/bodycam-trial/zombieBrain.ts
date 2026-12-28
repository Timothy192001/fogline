// Bodycam Trial zombies: behaviour state machine. Pure (no three, no DOM).
//
// The reference shows the infected lurching slowly with a dragged leg, then without warning a short
// jerky sprint with arms flailing, then a stumbling stop. A shot snaps the body back at once (no blend-in)
// and often enrages it into another burst. The brain owns movement intent, timers and the spring state the
// pose reads (twitches and flinch), so a pose is a pure function of a brain.

export type ZombieMode = 'idle' | 'shamble' | 'windup' | 'burst' | 'stagger' | 'flinch' | 'attack' | 'dead'
export type ZombieKind = 'gaunt' | 'patient' | 'orderly'
export type HitPart = 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR'
export type ZombieEvent = 'notice' | 'windup' | 'burst' | 'strike' | 'groan' | 'flinch' | 'death'

type Range = readonly [number, number]
export const ZOMBIE = {
  /** Base walking speed (m/s) and how long a shamble lasts before the next decision (s). */
  shambleSpeed: [0.42, 0.78] as Range,
  shambleTime: [1.4, 3.8] as Range,
  /** The coil before a sprint: it all but stops and twitches. */
  windupTime: [0.12, 0.3] as Range,
  burstSpeed: [3.2, 4.4] as Range,
  burstTime: [0.55, 1.3] as Range,
  staggerTime: [0.35, 0.7] as Range,
  /** Bursts only fire between these distances (m); closer in it simply goes for you. */
  burstRange: [2.0, 11] as Range,
  /** Chance a finished shamble turns into a burst at the far / near end of burstRange. */
  burstChance: [0.35, 0.85] as Range,
  /** Notices the player inside this range on its own; a gunshot carries to hearRange. */
  awareRange: 8.5,
  hearRange: 22,
  attackRange: 0.95,
  /** Keeps a little air between it and the camera so it never clips the lens. */
  stopRange: 0.68,
  attackTime: 0.95,
  attackCooldown: 0.7,
  /** Turn rates (rad/s) and accelerations (m/s^2). */
  turn: { idle: 0.6, shamble: 1.7, burst: 6, attack: 4 },
  accel: { shamble: 2.4, burst: 15, brake: 10 },
  /** How long a non-lethal hit stuns, and the backward shove it gives (m/s). */
  flinchTime: [0.24, 0.38] as Range,
  knock: 1.1,
  /** Chance a flinch ends in an enraged burst rather than a shamble. */
  enrage: 0.55,
  health: { gaunt: 2.6, patient: 2.4, orderly: 3.4 } as Record<ZombieKind, number>,
  damage: { head: 99, torso: 1.05, armL: 0.6, armR: 0.6, legL: 0.8, legR: 0.8 } as Record<HitPart, number>,
  groanEvery: [4, 10] as Range,
}

export const TWITCH = 6 // headYaw, headRoll, headPitch, shoulderL, shoulderR, chestYaw
export const FLINCH = 8 // torsoPitch, torsoYaw, torsoRoll, headPitch, headYaw, armL, armR, knee
export const F = { torsoPitch: 0, torsoYaw: 1, torsoRoll: 2, headPitch: 3, headYaw: 4, armL: 5, armR: 6, knee: 7 } as const

/** Small seeded generator (mulberry32) so a zombie's quirks replay exactly. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (r: () => number, [a, b]: Range) => a + (b - a) * r()
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v
/** Shortest signed angle from a to b. */
export const angleTo = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

export interface Brain {
  seed: number
  random: () => number
  kind: ZombieKind
  mode: ZombieMode
  /** Seconds in the current mode and how long it was planned to last. */
  modeTime: number
  modeLength: number
  aware: boolean
  health: number
  /** Feet position (y is kept by the host from the floor probe). */
  x: number
  y: number
  z: number
  heading: number
  /** World velocity (m/s) after the brain's own intent; the host may cut it against walls. */
  vx: number
  vz: number
  speed: number
  /** Gait cycles travelled (1 = one full left+right stride). */
  gait: number
  /** Personal quirks. */
  quirk: {
    shamble: number
    burst: number
    hunch: number
    /** Leg that drags: 1 = left, -1 = right. */
    drag: number
    /** Lean of the head to one side (rad). */
    lean: number
    /** Random phase for wander and flail noise. */
    phase: number
  }
  /** Erratic twitch channels: value chases target with a stiff spring, target jumps at random times. */
  twitch: Float64Array
  twitchV: Float64Array
  twitchTarget: Float64Array
  twitchNext: number
  /** Hit flinch springs: value + velocity per channel. */
  flinch: Float64Array
  flinchV: Float64Array
  /** 0..1 attack swing progress, cooldown before the next. */
  attack: number
  attackCooldown: number
  struck: boolean
  /** Jaw opening 0..1. */
  jaw: number
  /** Running time (s) for noise. */
  t: number
  groanAt: number
  /** Events since the host last drained them. */
  events: ZombieEvent[]
  /** Last hit, for the death impulse. */
  lastHit: { part: HitPart; dx: number; dy: number; dz: number } | null
}

export interface BrainOptions {
  seed: number
  kind?: ZombieKind
  x?: number
  y?: number
  z?: number
  heading?: number
  aware?: boolean
}

const KINDS: ZombieKind[] = ['gaunt', 'patient', 'orderly']

export function createBrain(o: BrainOptions): Brain {
  const random = rng(o.seed * 7919 + 17)
  const kind = o.kind ?? KINDS[Math.floor(random() * KINDS.length)]
  const b: Brain = {
    seed: o.seed, random, kind,
    mode: o.aware ? 'shamble' : 'idle', modeTime: 0, modeLength: 0,
    aware: !!o.aware, health: ZOMBIE.health[kind],
    x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, heading: o.heading ?? 0,
    vx: 0, vz: 0, speed: 0, gait: random(),
    quirk: {
      shamble: pick(random, ZOMBIE.shambleSpeed),
      burst: pick(random, ZOMBIE.burstSpeed) * (kind === 'orderly' ? 0.92 : 1),
      hunch: 0.85 + random() * 0.3,
      drag: random() < 0.5 ? 1 : -1,
      lean: (random() - 0.5) * 0.5,
      phase: random() * 100,
    },
    twitch: new Float64Array(TWITCH), twitchV: new Float64Array(TWITCH), twitchTarget: new Float64Array(TWITCH),
    twitchNext: random() * 0.4,
    flinch: new Float64Array(FLINCH), flinchV: new Float64Array(FLINCH),
    attack: 0, attackCooldown: 0, struck: false, jaw: 0, t: 0,
    groanAt: pick(random, ZOMBIE.groanEvery) * 0.5,
    events: [], lastHit: null,
  }
  enter(b, b.mode)
  return b
}

function enter(b: Brain, mode: ZombieMode) {
  const r = b.random
  b.mode = mode
  b.modeTime = 0
  switch (mode) {
    case 'idle': b.modeLength = 1e9; break
    case 'shamble': b.modeLength = pick(r, ZOMBIE.shambleTime); break
    case 'windup': b.modeLength = pick(r, ZOMBIE.windupTime); kick(b, 1.8); b.events.push('windup'); break
    case 'burst': b.modeLength = pick(r, ZOMBIE.burstTime); b.events.push('burst'); break
    case 'stagger': b.modeLength = pick(r, ZOMBIE.staggerTime); break
    case 'flinch': b.modeLength = pick(r, ZOMBIE.flinchTime); break
    case 'attack': b.modeLength = ZOMBIE.attackTime; b.attack = 0; b.struck = false; break
    case 'dead': b.modeLength = 1e9; b.vx = b.vz = b.speed = 0; break
  }
}

/** Throw every twitch channel to a new random target at once (the coil before a sprint, a flinch). */
function kick(b: Brain, amount: number) {
  for (let i = 0; i < TWITCH; i++) b.twitchTarget[i] = (b.random() * 2 - 1) * 0.32 * amount
  b.twitchNext = 0.06 + b.random() * 0.1
}

/** Wake it with a noise (gunshot) heard at (x, z). */
export function alert(b: Brain, x: number, z: number, range = ZOMBIE.hearRange): boolean {
  if (b.mode === 'dead' || b.aware) return false
  if (Math.hypot(x - b.x, z - b.z) > range) return false
  b.aware = true
  b.events.push('notice')
  kick(b, 1.5)
  enter(b, b.random() < 0.5 ? 'windup' : 'shamble')
  return true
}

export interface BrainTarget { x: number; z: number }

/** Advance one frame: decide, steer and set velocity, integrate position (the host corrects it). */
export function stepBrain(b: Brain, dt: number, target: BrainTarget): void {
  if (dt <= 0) return
  b.t += dt
  b.modeTime += dt
  springs(b, dt)
  if (b.mode === 'dead') return
  const r = b.random
  const dx = target.x - b.x, dz = target.z - b.z
  const dist = Math.hypot(dx, dz)
  const toward = Math.atan2(dx, dz)

  if (!b.aware && dist < ZOMBIE.awareRange) {
    b.aware = true
    b.events.push('notice')
    enter(b, 'shamble')
  }
  b.attackCooldown = Math.max(0, b.attackCooldown - dt)
  if (b.aware && (b.groanAt -= dt) <= 0) {
    b.events.push('groan')
    b.groanAt = pick(r, ZOMBIE.groanEvery)
  }

  // Decide.
  const done = b.modeTime >= b.modeLength
  switch (b.mode) {
    case 'shamble':
      if (dist < ZOMBIE.attackRange && b.attackCooldown <= 0) enter(b, 'attack')
      else if (done) {
        const [near, far] = ZOMBIE.burstRange
        const k = clamp((far - dist) / (far - near), 0, 1)
        const chance = dist >= near && dist <= far ? ZOMBIE.burstChance[0] + (ZOMBIE.burstChance[1] - ZOMBIE.burstChance[0]) * k : 0
        enter(b, r() < chance ? 'windup' : 'shamble')
      }
      break
    case 'windup': if (done) enter(b, 'burst'); break
    case 'burst':
      if (dist < ZOMBIE.attackRange + 0.25) enter(b, 'attack')
      else if (done) enter(b, 'stagger')
      break
    case 'stagger': if (done) enter(b, 'shamble'); break
    case 'flinch': if (done) enter(b, b.aware && r() < ZOMBIE.enrage && dist > ZOMBIE.burstRange[0] ? 'windup' : 'shamble'); break
    case 'attack':
      b.attack = clamp(b.modeTime / b.modeLength, 0, 1)
      if (!b.struck && b.attack > 0.52) {
        b.struck = true
        if (dist < ZOMBIE.attackRange + 0.35) b.events.push('strike')
      }
      if (done) {
        b.attackCooldown = ZOMBIE.attackCooldown
        enter(b, dist < ZOMBIE.attackRange ? 'attack' : 'shamble')
      }
      break
  }

  // Steer: shambles weave on a slow wander, bursts lock on with a small jink.
  const q = b.quirk
  let want = b.heading, speed = 0, turn = ZOMBIE.turn.idle, accel = ZOMBIE.accel.brake
  switch (b.mode) {
    case 'idle':
      want = b.heading + Math.sin(b.t * 0.23 + q.phase) * 0.8
      speed = 0.12 * Math.max(0, Math.sin(b.t * 0.31 + q.phase * 2)) // an aimless shuffle now and then
      accel = ZOMBIE.accel.shamble
      break
    case 'shamble': {
      want = toward + Math.sin(b.t * 0.7 + q.phase) * 0.32 + Math.sin(b.t * 1.9 + q.phase * 3) * 0.12
      // A lurch per step: a hard push off the good leg, then a stall while the dragged one scrapes through.
      // (The dragged leg swings while sin(gait) * drag > 0; zombiePose.ts uses the same phase.)
      const step = Math.sin(b.gait * Math.PI * 2) * q.drag
      const lurch = step > 0 ? 0.5 + 0.3 * step : 0.5 - 1.0 * step
      speed = q.shamble * lurch * (dist < ZOMBIE.stopRange ? 0 : 1)
      turn = ZOMBIE.turn.shamble
      accel = ZOMBIE.accel.shamble * 2
      break
    }
    case 'windup': want = toward; speed = 0.05; turn = ZOMBIE.turn.burst; break
    case 'burst':
      want = toward + Math.sin(b.t * 7.3 + q.phase) * 0.14
      speed = dist < ZOMBIE.stopRange ? 0 : q.burst
      turn = ZOMBIE.turn.burst
      accel = ZOMBIE.accel.burst
      break
    case 'stagger': want = b.heading + Math.sin(b.modeTime * 11 + q.phase) * 0.4; speed = 0.25; break
    case 'flinch': want = b.heading; speed = 0; accel = ZOMBIE.accel.brake * 0.35; break
    case 'attack':
      want = toward
      // A lunge into the swing, then planted.
      speed = dist > ZOMBIE.stopRange + 0.05 && b.attack < 0.5 ? 1.2 : 0
      turn = ZOMBIE.turn.attack
      accel = ZOMBIE.accel.burst
      break
  }
  const dh = angleTo(b.heading, want)
  b.heading += clamp(dh, -turn * dt, turn * dt)

  // Accelerate the forward speed; any sideways velocity (knock-back) bleeds off.
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading)
  let along = b.vx * fx + b.vz * fz
  let sx = b.vx - along * fx, sz = b.vz - along * fz
  const delta = speed - along
  along += clamp(delta, -ZOMBIE.accel.brake * dt, accel * dt)
  if (b.mode === 'flinch') along *= Math.exp(-6 * dt)
  const bleed = Math.exp(-7 * dt)
  sx *= bleed; sz *= bleed
  b.vx = along * fx + sx
  b.vz = along * fz + sz
  b.speed = Math.hypot(b.vx, b.vz)
  b.x += b.vx * dt
  b.z += b.vz * dt
  const stride = b.mode === 'burst' || (b.mode === 'stagger' && b.modeTime < 0.2) ? 1.55 : 0.9
  b.gait = (b.gait + Math.max(0, along) * dt / stride + (b.mode === 'idle' ? 0 : 0.02 * dt)) % 1

  // Jaw: slack, gaping on a burst or swing.
  const jawWant = b.mode === 'burst' || b.mode === 'windup' ? 0.75 : b.mode === 'attack' ? 0.95 : b.mode === 'flinch' ? 0.6
    : 0.12 + 0.18 * Math.max(0, Math.sin(b.t * 0.9 + q.phase))
  b.jaw += (jawWant - b.jaw) * (1 - Math.exp(-10 * dt))
}

function springs(b: Brain, dt: number) {
  // Twitches: held targets that jump; the value snaps to them in a frame or two (stiff, light damping).
  const excited = b.mode === 'burst' || b.mode === 'windup' ? 1.6 : b.mode === 'dead' ? 0 : b.mode === 'idle' ? 0.7 : 1
  b.twitchNext -= dt
  if (b.twitchNext <= 0 && excited > 0) {
    const i = Math.floor(b.random() * TWITCH)
    b.twitchTarget[i] = (b.random() * 2 - 1) * 0.22 * excited
    if (b.random() < 0.25) b.twitchTarget[(i + 3) % TWITCH] = 0
    b.twitchNext = (0.07 + b.random() * (b.mode === 'burst' ? 0.18 : 0.55))
  }
  // Fixed substeps keep the stiff springs stable even at a 75 ms frame.
  const n = Math.max(1, Math.ceil(dt / (1 / 120)))
  const h = dt / n
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < TWITCH; i++) {
      const a = (b.twitchTarget[i] - b.twitch[i]) * 900 - b.twitchV[i] * 38
      b.twitchV[i] += a * h
      b.twitch[i] += b.twitchV[i] * h
    }
    for (let i = 0; i < FLINCH; i++) {
      const a = -b.flinch[i] * 170 - b.flinchV[i] * 13
      b.flinchV[i] += a * h
      b.flinch[i] += b.flinchV[i] * h
    }
  }
  if (b.mode === 'dead') b.twitchTarget.fill(0)
}

export interface Hit {
  part: HitPart
  /** Shot direction (unit, world). */
  dx: number
  dy: number
  dz: number
  /** Damage multiplier, 1 for the service pistol. */
  power?: number
}
export interface HitResult { killed: boolean; part: HitPart; damage: number }

/** Apply a bullet: the flinch is written straight into the springs (visible on the very next pose). */
export function hitBrain(b: Brain, hit: Hit): HitResult | null {
  if (b.mode === 'dead') return null
  const r = b.random
  const damage = ZOMBIE.damage[hit.part] * (hit.power ?? 1) * (0.85 + r() * 0.3)
  b.health -= damage
  b.lastHit = { part: hit.part, dx: hit.dx, dy: hit.dy, dz: hit.dz }
  if (!b.aware) { b.aware = true; b.events.push('notice') }
  if (b.health <= 0) {
    b.events.push('death')
    enter(b, 'dead')
    return { killed: true, part: hit.part, damage }
  }

  // Shot direction in the zombie's own frame: back = along its facing, side = across.
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading)
  const back = -(hit.dx * fx + hit.dz * fz) // >0 when the bullet comes from in front
  const side = hit.dx * fz - hit.dz * fx // >0 pushes towards its right (-X local)
  const f = b.flinch, v = b.flinchV
  const jolt = 0.65 + r() * 0.35
  const set = (i: number, value: number, vel: number) => {
    f[i] = value
    v[i] = vel
  }
  switch (hit.part) {
    case 'head':
      set(F.headPitch, -0.55 * back * jolt, -9 * back)
      set(F.headYaw, side * 0.5, side * 6)
      set(F.torsoPitch, -0.18 * back, -3)
      break
    case 'torso':
      set(F.torsoPitch, -0.42 * back * jolt, -7 * back)
      set(F.torsoYaw, side * 0.45 + (r() - 0.5) * 0.3, side * 5)
      set(F.torsoRoll, -side * 0.25, 0)
      set(F.headPitch, 0.3 * back, 5 * back) // whiplash: head lags forward
      set(F.knee, 0.25 * jolt, 2)
      break
    case 'armL': case 'armR': {
      const i = hit.part === 'armL' ? F.armL : F.armR
      set(i, 0.9 * jolt, 10)
      set(F.torsoYaw, (hit.part === 'armL' ? 0.35 : -0.35) * back, 0)
      set(F.headYaw, (r() - 0.5) * 0.4, 0)
      break
    }
    case 'legL': case 'legR':
      set(F.knee, 0.75 * jolt, 7)
      set(F.torsoRoll, hit.part === 'legL' ? 0.25 : -0.25, 0)
      set(F.torsoPitch, 0.25, 3) // buckles forward over the leg
      break
  }
  kick(b, 1.2)
  b.events.push('flinch')
  // Knocked back along the shot, the sprint broken off.
  const k = ZOMBIE.knock * (hit.part === 'head' ? 0.6 : hit.part.startsWith('leg') ? 0.4 : 1)
  const fwd = b.vx * fx + b.vz * fz
  b.vx = b.vx - fwd * fx * 0.85 + hit.dx * k
  b.vz = b.vz - fwd * fz * 0.85 + hit.dz * k
  enter(b, 'flinch')
  if (hit.part === 'legL' || hit.part === 'legR') b.modeLength += 0.2
  return { killed: false, part: hit.part, damage }
}
