// The men on both sides, as plain numbers (no three): where each one is, what
// he is doing and when he fires. modules/troops.ts puts a body on each and
// turns what they do (shots, bayonet thrusts, the gun's bursts) into flashes,
// sounds and wounds. Their aim is a matter of odds, not of rays: a man in the
// open at close range is hit far more often than a head over a parapet.
import { ENEMY, FIELD, WIRE, WIRE_DEPTH, enemyMove, fieldHeight, inGap, seeded } from './field.ts'
import { STEPS, TRENCH, WALKWAY, move } from './layout.ts'
import type { Zone } from './ground.ts'

export type Side = 'ours' | 'theirs'
export type Role = 'attacker' | 'defender' | 'gunner' | 'friend'
export type Task =
  | 'idle' // off the field, waiting to be sent
  | 'advance' | 'rush' | 'kneel' | 'snagged' // crossing the open
  | 'line' // standing to on a fire step, firing over the parapet
  | 'climb' // ours, going over the top
  | 'raid' // inside a trench, going for the wearer with the bayonet
  | 'dead'
export type Part = 'head' | 'torso' | 'limb'

export interface Man {
  id: number
  side: Side
  role: Role
  task: Task
  x: number
  y: number
  z: number
  /** Facing, radians about +Y; 0 faces +Z (the character models' own front). */
  heading: number
  /** Ground speed this frame (m/s) and the pace he walks at. */
  speed: number
  pace: number
  hp: number
  /** Seconds left in the current task (kneel, snag, climb), or since death. */
  timer: number
  /** Seconds until he next fires. */
  fireIn: number
  /** Seconds since he last fired (flash and smoke). */
  fired: number
  /** Where he is heading for along the line (z). */
  lane: number
  /** His post on a fire step (x, y, z), for line duty. */
  post: { x: number; y: number; z: number }
  /** Bent low (0 .. 1): kneeling, or creeping through a gap. */
  low: number
  /** For a scripted death on the way across (ours): dies passing this x. */
  doomed: number
  /** Which way the killing round pushed him (unit, along the ground). */
  fall: { x: number; z: number; part: Part }
  /** Belt he has already worked through (index into WIRE), so he goes on. */
  through: number
  random: () => number
}

export interface Wearer {
  x: number
  y: number
  z: number
  zone: Zone
  /** 0 hidden .. 1 standing in the open (ground.ts exposure). */
  exposure: number
  dead: boolean
}

export type Act =
  /** A rifle fired from `man` toward `at` (world point). `hit` says who it struck. */
  | { kind: 'shot'; man: Man; at: [number, number, number]; hit: 'wearer' | Man | null }
  | { kind: 'stab'; man: Man }
  /** One round from their gun, striking the ground (or the wearer) at `at`. */
  | { kind: 'round'; man: Man; at: [number, number, number]; hit: boolean }
  | { kind: 'killed'; man: Man }
  /** A man drops over a parapet into a trench. */
  | { kind: 'jump'; man: Man }

export const TROOPS = {
  /** Their walk across, and the last rush (m/s). */
  walk: [1.25, 1.85] as readonly [number, number],
  rush: [3.0, 3.6] as readonly [number, number],
  /** Rush once this close to our parapet (m). */
  rushFrom: 12,
  /** Where they appear out of the dark (x), and spread along the line. */
  spawnX: [-36, -29] as readonly [number, number],
  spread: 9,
  /** Seconds between men of one wave leaving the dark. */
  stagger: 1.05,
  /** Seconds a man stays caught on uncut wire. */
  snag: [2.2, 4.2] as readonly [number, number],
  /** Rifle: seconds between shots, kneeling time before one. */
  fire: [3.6, 7.5] as readonly [number, number],
  kneel: 1.35,
  /** Hit odds for one aimed round at the wearer, fully exposed: near and far. */
  accuracy: { near: 0.34, scale: 15, floor: 0.035 },
  /** Bayonet: reach (m), seconds between thrusts, and how hard each lands. */
  reach: 1.25,
  thrust: 1.3,
  /** Hit points: a rifle round to the body or head drops a man. */
  hp: { body: 1, head: 3, limb: 0.55 },
  /** Their raiders move through our trench this fast (m/s). */
  raid: 2.5,
  /** Ours: their kill odds for one round at a man in the open. */
  ours: { line: 0.16, open: 0.1, fire: [2.6, 5.2] as readonly [number, number] },
  /** Our men's posts on the fire steps (z), where they stand to: between the
   * firing line's squad posts (battlefield.ts POSTS), the ladders and the ammunition boxes. */
  posts: [-1.6, -16.2, -19.0, 0.9] as readonly number[],
  /** Their posts on their fire step (z), the gun among them. */
  defenders: [-15.5, -8.5, -1.2, 4.6, 10.5] as readonly number[],
  gun: { z: -6.6, burst: [2.2, 3.2] as readonly [number, number], pause: [1.6, 3.4] as readonly [number, number],
    rate: 9, sweep: 0.42, hitOdds: 0.085, range: 70 },
} as const

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const between = (r: () => number, [a, b]: readonly [number, number]) => a + r() * (b - a)
const BAY_Z = WALKWAY.filter(r => r.x0 < 0).map(r => [r.z0 + 0.4, r.z1 - 0.4] as const)

/** The nearest z inside one of our two fire bays (not behind the traverse). */
export function bayZ(z: number): number {
  let best = z, gap = Infinity
  for (const [a, b] of BAY_Z) {
    const c = clamp(z, a, b), d = Math.abs(c - z)
    if (d < gap) { gap = d; best = c }
  }
  return best
}

/** Hit odds for an aimed round from `distance` metres at a target this exposed. */
export function hitOdds(distance: number, exposure: number): number {
  const a = TROOPS.accuracy
  return clamp(exposure, 0, 1) * (a.floor + a.near * Math.exp(-distance / a.scale))
}

/** Heading (about +Y, 0 = +Z) to look from (x, z) toward (tx, tz). */
export const headingTo = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z)

export class Battle {
  readonly men: Man[] = []
  /** Their men still to leave the dark for the current wave. */
  pending = 0
  private spawnIn = 0
  private waveZ = 0
  /** Their gun: firing now, the phase of its traverse, and when it changes. */
  readonly gun = { on: false, timer: 2, sweep: 0, aim: 0, next: 0, started: false }
  private readonly random: () => number

  constructor(counts: { attackers: number; defenders: number; friends: number }, seed = 1914) {
    this.random = seeded(seed)
    let id = 0
    const add = (side: Side, role: Role) => {
      const man: Man = {
        id: id++, side, role, task: 'idle', x: 0, y: 0, z: 0, heading: 0, speed: 0, pace: 1.5, hp: 1, timer: 0,
        fireIn: 0, fired: 9, lane: 0, post: { x: 0, y: 0, z: 0 }, low: 0, doomed: -Infinity,
        fall: { x: -1, z: 0, part: 'torso' }, through: -1, random: seeded(seed * 31 + id * 977),
      }
      this.men.push(man)
      return man
    }
    for (let i = 0; i < counts.friends; i++) add('ours', 'friend')
    for (let i = 0; i < counts.attackers; i++) add('theirs', 'attacker')
    for (let i = 0; i < counts.defenders; i++) add('theirs', 'defender')
    add('theirs', 'gunner')
  }

  get friends() { return this.men.filter(m => m.role === 'friend') }

  /** Our men stand to on the fire steps. */
  manOurLine() {
    this.friends.forEach((m, i) => {
      const z = TROOPS.posts[i % TROOPS.posts.length]
      const step = STEPS.find(s => z > s.z0 && z < s.z1) ?? STEPS[0]
      m.post = { x: (step.x0 + step.x1) / 2 - 0.05, y: TRENCH.stepHeight, z }
      Object.assign(m, { task: 'line', x: m.post.x, y: m.post.y, z, heading: -Math.PI / 2, hp: 1, low: 0, timer: 0 })
      m.fireIn = between(m.random, TROOPS.ours.fire) + i
    })
  }

  /** Their men stand to on their own fire step, and the gun is manned. */
  manTheirLine() {
    const posts = [...TROOPS.defenders]
    for (const m of this.men) {
      if (m.role !== 'defender' && m.role !== 'gunner') continue
      const z = m.role === 'gunner' ? TROOPS.gun.z : posts.shift() ?? 0
      m.post = { x: (ENEMY.step.x0 + ENEMY.step.x1) / 2, y: ENEMY.step.height, z }
      Object.assign(m, { task: 'line', x: m.post.x, y: m.post.y, z, heading: Math.PI / 2, hp: 1, low: 0, timer: 0 })
      m.fireIn = 2 + between(m.random, TROOPS.fire)
    }
  }

  /** Send a wave of `count` men across at us, toward the line near `z`. */
  wave(count: number, z: number) {
    this.pending += count
    this.waveZ = z
    this.spawnIn = Math.min(this.spawnIn, 0.2)
  }

  /** Our whistle: every man of ours still standing goes over, one after another. */
  over() {
    let k = 0
    for (const m of this.friends) {
      if (m.task === 'dead') continue
      m.task = 'climb'
      m.timer = -(0.15 + k++ * (0.35 + m.random() * 0.45)) // waits his turn on the ladder
      m.lane = m.z + (m.random() - 0.5) * 3
      m.pace = 1.7 + m.random() * 0.7
    }
    // The gun takes two of them on the way over, unless it is silenced first.
    const live = this.friends.filter(m => m.task !== 'dead')
    if (live[1]) live[1].doomed = -15 - this.random() * 4
    if (live[2]) live[2].doomed = -29 - this.random() * 5
  }

  alive(role: Role) { return this.men.filter(m => m.role === role && m.task !== 'dead' && m.task !== 'idle').length }
  /** Their men inside our trench. */
  raiders() { return this.men.filter(m => m.role === 'attacker' && m.task === 'raid').length }
  defendersLeft() { return this.men.filter(m => (m.role === 'defender' || m.role === 'gunner') && m.task !== 'dead' && m.task !== 'idle').length }

  /** A round of the wearer's (or one of ours) strikes `man` in `part`. */
  hit(man: Man, part: Part, dx: number, dz: number, acts?: Act[]): boolean {
    if (man.task === 'dead' || man.task === 'idle') return false
    man.hp -= part === 'head' ? TROOPS.hp.head : part === 'torso' ? TROOPS.hp.body : TROOPS.hp.limb
    if (man.hp > 0) {
      // Winged: he staggers, and the next round finishes it.
      man.timer = Math.max(man.timer, 0.4)
      return false
    }
    const n = Math.hypot(dx, dz) || 1
    man.fall = { x: dx / n, z: dz / n, part }
    man.task = 'dead'
    man.timer = 0
    man.speed = 0
    acts?.push({ kind: 'killed', man })
    if (man.role === 'gunner') this.gun.on = false
    return true
  }

  private spawn(man: Man) {
    const r = man.random
    const z = clamp(this.waveZ + (r() - 0.5) * 2 * TROOPS.spread, -26, 6)
    // Half of them make for a lane through our wire, the rest straight at the bags.
    const lanes = WIRE.filter(b => b.ours).flatMap(b => b.gaps.map(([a, c]) => (a + c) / 2))
    const lane = r() < 0.5 ? lanes.reduce((best, l) => (Math.abs(l - z) < Math.abs(best - z) ? l : best), lanes[0]) : bayZ(z)
    const x = between(r, TROOPS.spawnX)
    Object.assign(man, {
      task: 'advance', x, z, y: fieldHeight(x, z), heading: Math.PI / 2, hp: 1, timer: 0, lane: bayZ(lane),
      pace: between(r, TROOPS.walk), low: 0, through: -1, speed: 0,
    })
    man.fireIn = between(r, TROOPS.fire) * 0.6
  }

  step(dt: number, w: Wearer, reuse: (m: Man) => boolean = () => true): Act[] {
    const acts: Act[] = []
    this.lastWearer = w
    // Their next man out of the dark, when a body is free for him.
    this.spawnIn -= dt
    if (this.pending > 0 && this.spawnIn <= 0) {
      const free = this.men.find(m => m.role === 'attacker' && m.task === 'idle') ??
        this.men.find(m => m.role === 'attacker' && m.task === 'dead' && m.timer > 6 && reuse(m))
      if (free) {
        this.spawn(free)
        this.pending--
        this.spawnIn = TROOPS.stagger * (0.7 + this.random() * 0.6)
      }
    }
    for (const m of this.men) {
      m.fired += dt
      if (m.task === 'dead') { m.timer += dt; continue }
      if (m.task === 'idle') continue
      if (m.side === 'theirs') this.theirs(m, dt, w, acts)
      else this.ours(m, dt, w, acts)
    }
    this.runGun(dt, w, acts)
    return acts
  }

  // ------------------------------------------------------------ their men

  private theirs(m: Man, dt: number, w: Wearer, acts: Act[]) {
    const r = m.random
    const dist = Math.hypot(w.x - m.x, w.z - m.z)
    switch (m.task) {
      case 'advance':
      case 'rush': {
        const toParapet = -1.3 - m.x
        if (m.task === 'advance' && toParapet < TROOPS.rushFrom) {
          m.task = 'rush'
          m.pace = between(r, TROOPS.rush)
        }
        // Lurching over broken ground: the pace comes and goes.
        const pace = m.pace * (0.82 + 0.18 * Math.sin(m.x * 2.3 + m.id))
        const dz = clamp(m.lane - m.z, -1, 1) * 0.35
        const n = Math.hypot(1, dz)
        let nx = m.x + (pace * dt) / n, nz = m.z + (pace * dz * dt) / n
        // Into a belt of wire: through a gap, or caught on it a while.
        WIRE.forEach((belt, i) => {
          if (!belt.ours || m.through >= i) return
          if (nx > belt.x - WIRE_DEPTH && m.x <= belt.x - WIRE_DEPTH) {
            if (inGap(belt, nz, 0.2)) { m.through = i; return }
            m.task = 'snagged'
            m.timer = between(r, TROOPS.snag)
            m.through = i
            nx = belt.x - WIRE_DEPTH + 0.02
          }
        })
        m.speed = Math.hypot(nx - m.x, nz - m.z) / Math.max(dt, 1e-6)
        m.x = nx
        m.z = nz
        m.y = fieldHeight(m.x, m.z)
        m.heading = headingTo(m.x, m.z, m.x + 1, m.z + dz)
        m.low += ((m.task === 'rush' ? 0.15 : 0.3) - m.low) * Math.min(1, dt * 3)
        // Stop, kneel and fire now and then, while there is something to shoot at.
        m.fireIn -= dt
        if (m.fireIn <= 0 && m.task === 'advance' && dist < 40) {
          m.task = 'kneel'
          m.timer = TROOPS.kneel
        }
        if (m.x >= -1.3) {
          // Over our parapet and down into the bay.
          // Lands on the duckboards in the middle of the bay, clear of the fire step.
          m.task = 'raid'
          m.x = 0.25
          m.z = bayZ(m.z)
          m.y = TRENCH.floor
          acts.push({ kind: 'jump', man: m })
        }
        break
      }
      case 'kneel': {
        m.speed = 0
        m.low += (1 - m.low) * Math.min(1, dt * 6)
        m.heading = headingTo(m.x, m.z, w.x, w.z)
        m.timer -= dt
        if (m.timer <= 0) {
          this.fire(m, w, acts)
          m.task = 'advance'
          m.fireIn = between(r, TROOPS.fire)
        }
        break
      }
      case 'snagged': {
        m.speed = 0
        m.low += (0.45 - m.low) * Math.min(1, dt * 4)
        m.timer -= dt
        if (m.timer <= 0) {
          // Torn free: on through the belt.
          m.task = 'advance'
          m.x += WIRE_DEPTH * 2.1
        }
        break
      }
      case 'raid': {
        m.low += (0.1 - m.low) * Math.min(1, dt * 4)
        if (m.x < ENEMY.x1 + 0.5) {
          // In their own trench, once the wearer is in: along the duckboards at him.
          m.y += (TRENCH.floor - m.y) * Math.min(1, dt * 6)
          this.closeIn(m, w.x, w.z, dist, dt, acts, (_x, _z, toX, toZ) => enemyMove(toX, toZ, 0.24))
        } else {
          // In our trench: along the bay to the wearer, bayonet first.
          const home = w.zone === 'trench' || w.zone === 'step'
          this.closeIn(m, home ? w.x : m.x, home ? w.z : m.z, dist, dt, acts, (x, z, toX, toZ) => move(x, z, toX, toZ, 0.24))
        }
        break
      }
      case 'line': {
        // On their fire step: up over the bags to fire, then down to work the bolt.
        m.heading = headingTo(m.x, m.z, w.x, w.z)
        m.y += (m.post.y - m.y) * Math.min(1, dt * 5)
        m.fireIn -= dt
        if (w.zone === 'drop' || w.zone === 'enemy') {
          // The wearer is in among them: off the step and at him.
          m.task = 'raid'
          m.fireIn = 0.8 + r()
          break
        }
        m.low = m.fireIn < 1.2 || m.fired < 0.8 ? 0 : 0.6
        if (m.fireIn <= 0 && m.role === 'defender') {
          this.fire(m, w, acts)
          m.fireIn = between(r, TROOPS.fire)
        }
        break
      }
      default:
        break
    }
  }

  /** Move toward (tx, tz) through a trench, and use the bayonet when close. */
  private closeIn(m: Man, tx: number, tz: number, dist: number, dt: number, acts: Act[],
    walk: (x: number, z: number, toX: number, toZ: number) => { x: number; z: number }) {
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz)
    if (d > TROOPS.reach * 0.8) {
      const s = Math.min(d - TROOPS.reach * 0.7, TROOPS.raid * dt)
      const to = walk(m.x, m.z, m.x + (dx / d) * s, m.z + (dz / d) * s)
      m.speed = Math.hypot(to.x - m.x, to.z - m.z) / Math.max(dt, 1e-6)
      m.x = to.x
      m.z = to.z
    } else m.speed = 0
    if (d > 0.01) m.heading = headingTo(m.x, m.z, tx, tz)
    m.fireIn -= dt
    if (dist < TROOPS.reach && m.fireIn <= 0) {
      acts.push({ kind: 'stab', man: m })
      m.fireIn = TROOPS.thrust * (0.8 + m.random() * 0.4)
    } else if (m.side === 'theirs' && m.x < ENEMY.x1 + 0.5 && dist > 3 && dist < 14 && m.fireIn <= 0) {
      // Down their trench, a snap shot at him first.
      this.fire(m, this.lastWearer, acts)
      m.fireIn = 2.4 + m.random() * 1.6
    }
  }

  /** The wearer as last seen, for snap shots fired from inside a trench. */
  private lastWearer: Wearer = { x: 0, y: 0, z: 0, zone: 'trench', exposure: 0, dead: true }

  /** One aimed round from `m`: at the wearer if he shows, or one of ours. */
  private fire(m: Man, w: Wearer, acts: Act[]) {
    m.fired = 0
    const r = m.random
    const target = this.pickTarget(m, w)
    if (target === 'wearer') {
      const d = Math.hypot(w.x - m.x, w.z - m.z)
      const hit = !w.dead && r() < hitOdds(d, w.exposure)
      // A miss cracks past and strikes near him.
      const spread = hit ? 0 : 0.6 + d * 0.05
      const at: [number, number, number] = [w.x + (r() - 0.5) * spread, w.y + 0.4 + r() * 1.2, w.z + (r() - 0.5) * spread]
      acts.push({ kind: 'shot', man: m, at, hit: hit ? 'wearer' : null })
    } else if (target) {
      const odds = target.task === 'line' ? TROOPS.ours.line : TROOPS.ours.open
      const hit = r() < odds
      acts.push({ kind: 'shot', man: m, at: [target.x, target.y + 1.3, target.z], hit: hit ? target : null })
      if (hit) this.hit(target, 'torso', target.x - m.x, target.z - m.z, acts)
    } else {
      // Nobody in sight: a round into the dark toward our line.
      acts.push({ kind: 'shot', man: m, at: [m.x + (m.side === 'theirs' ? 30 : -30), 2.6, m.z + (r() - 0.5) * 8], hit: null })
    }
  }

  private pickTarget(m: Man, w: Wearer): 'wearer' | Man | null {
    const r = m.random
    const foes = this.men.filter(o => o.side !== m.side && o.task !== 'dead' && o.task !== 'idle' &&
      Math.hypot(o.x - m.x, o.z - m.z) < 45 && o.task !== 'climb')
    if (m.side === 'theirs') {
      const dw = Math.hypot(w.x - m.x, w.z - m.z)
      const wearerShows = !w.dead && w.exposure > 0 && dw < 48
      // The wearer draws more of their fire than any one of ours.
      if (wearerShows && (foes.length === 0 || r() < 0.6)) return 'wearer'
    }
    if (!foes.length) return null
    // The nearest, more or less.
    foes.sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))
    return foes[Math.min(foes.length - 1, Math.floor(r() * r() * 3))]
  }

  // ------------------------------------------------------------ our men

  private ours(m: Man, dt: number, w: Wearer, acts: Act[]) {
    const r = m.random
    switch (m.task) {
      case 'line': {
        m.x += (m.post.x - m.x) * Math.min(1, dt * 4)
        m.y += (m.post.y - m.y) * Math.min(1, dt * 4)
        const foe = this.nearestFoe(m, 38)
        m.heading = foe ? headingTo(m.x, m.z, foe.x, foe.z) : -Math.PI / 2 + Math.sin(m.id + m.fired * 0.3) * 0.25
        // Standing to, looking out over the bags; up on his toes when there is something to shoot.
        m.low = foe ? 0 : 0.2
        m.fireIn -= dt
        if (m.fireIn <= 0 && foe) {
          this.fire(m, w, acts)
          m.fireIn = between(r, TROOPS.ours.fire)
        }
        break
      }
      case 'climb': {
        // Waiting his turn, then up from the step and out over the bags.
        m.timer += dt
        if (m.timer < 0) { m.low = 0.25; break }
        const k = Math.min(1, m.timer / 1.5)
        m.x = m.post.x + (-1.9 - m.post.x) * k * k
        m.y = m.post.y + (TRENCH.ground - m.post.y) * Math.min(1, k / 0.45)
        m.heading = -Math.PI / 2
        m.low = 0.6 * Math.sin(Math.PI * k)
        if (k >= 1) {
          m.task = 'advance'
          m.fireIn = 3 + r() * 4
        }
        break
      }
      case 'advance':
      case 'kneel': {
        if (m.task === 'kneel') {
          m.speed = 0
          m.low += (1 - m.low) * Math.min(1, dt * 6)
          m.timer -= dt
          if (m.timer <= 0) {
            this.fire(m, w, acts)
            m.task = 'advance'
            m.fireIn = 4 + r() * 4
          }
          break
        }
        // Across toward their trench at a stooped jog, keeping near the wearer's lane.
        const lane = clamp(m.lane + (w.z - m.lane) * 0.25, FIELD.walk.z0 + 2, FIELD.walk.z1 - 2)
        const dz = clamp(lane - m.z, -1, 1) * 0.3
        let nx = m.x - m.pace * dt, nz = m.z + m.pace * dz * dt
        // Through the gaps in their wire, cut by our guns.
        WIRE.forEach((belt, i) => {
          if (belt.ours || m.through >= i) return
          if (nx < belt.x + WIRE_DEPTH && m.x >= belt.x + WIRE_DEPTH) {
            if (inGap(belt, nz, 0.2)) { m.through = i; return }
            const gap = belt.gaps.reduce((b, g) => (Math.abs((g[0] + g[1]) / 2 - nz) < Math.abs((b[0] + b[1]) / 2 - nz) ? g : b))
            m.lane = (gap[0] + gap[1]) / 2
            nx = m.x
            nz = m.z + clamp(m.lane - m.z, -1, 1) * m.pace * dt
          }
        })
        m.speed = Math.hypot(nx - m.x, nz - m.z) / Math.max(dt, 1e-6)
        m.heading = headingTo(m.x, m.z, nx, nz)
        m.x = nx
        m.z = nz
        m.y = fieldHeight(m.x, m.z)
        m.low += (0.35 - m.low) * Math.min(1, dt * 3)
        if (m.x < m.doomed && this.gun.on) {
          this.hit(m, 'torso', -1, 0, acts)
          break
        }
        m.fireIn -= dt
        if (m.fireIn <= 0 && this.nearestFoe(m, 32)) {
          m.task = 'kneel'
          m.timer = TROOPS.kneel
        }
        if (m.x <= ENEMY.lip) {
          m.task = 'raid'
          m.x = ENEMY.landX + 0.2
          m.y = TRENCH.floor
          acts.push({ kind: 'jump', man: m })
        }
        break
      }
      case 'raid': {
        // In their trench: work along it at whoever is left.
        m.y += (TRENCH.floor - m.y) * Math.min(1, dt * 6)
        const foe = this.nearestFoe(m, 30)
        if (!foe) { m.speed = 0; break }
        const d = Math.hypot(foe.x - m.x, foe.z - m.z)
        m.heading = headingTo(m.x, m.z, foe.x, foe.z)
        if (d > 6) {
          const to = enemyMove(m.x, m.z + Math.sign(foe.z - m.z) * 2.2 * dt, 0.24)
          m.speed = Math.abs(to.z - m.z) / Math.max(dt, 1e-6)
          m.z = to.z
          m.x += (to.x - m.x) * 0.1
        } else m.speed = 0
        m.fireIn -= dt
        if (m.fireIn <= 0) {
          this.fire(m, w, acts)
          m.fireIn = 3 + r() * 3
        }
        break
      }
      default:
        break
    }
  }

  private nearestFoe(m: Man, range: number): Man | null {
    let best: Man | null = null, d = range
    for (const o of this.men) {
      if (o.side === m.side || o.task === 'dead' || o.task === 'idle') continue
      const k = Math.hypot(o.x - m.x, o.z - m.z)
      if (k < d) { d = k; best = o }
    }
    return best
  }

  // ------------------------------------------------------------ their gun

  /** Their machine gun, traversing in bursts across the field while it is manned
   * and anyone of ours is out in the open. */
  private runGun(dt: number, w: Wearer, acts: Act[]) {
    const gunner = this.men.find(m => m.role === 'gunner')
    const g = this.gun
    if (!gunner || gunner.task !== 'line') { g.on = false; return }
    const inOpen = (w.zone === 'field' || w.zone === 'climb') && !w.dead
    const anyone = inOpen || this.friends.some(f => f.task === 'advance' || f.task === 'kneel')
    g.timer -= dt
    if (g.timer <= 0) {
      g.on = !g.on && anyone
      g.timer = between(gunner.random, g.on ? TROOPS.gun.burst : TROOPS.gun.pause)
      // Each burst lays onto the wearer if he shows, or one of ours.
      const runner = this.friends.find(f => f.task === 'advance')
      const tx = inOpen || !runner ? w.x : runner.x, tz = inOpen || !runner ? w.z : runner.z
      g.aim = headingTo(gunner.x, gunner.z, tx, tz)
      if (g.on) g.started = true
    }
    gunner.low = g.on ? 0 : 0.2
    if (!g.on) return
    g.sweep += dt
    const bearing = g.aim + TROOPS.gun.sweep * Math.sin(g.sweep * 1.3 + gunner.id)
    gunner.heading = bearing
    g.next -= dt
    while (g.next <= 0) {
      g.next += 1 / TROOPS.gun.rate
      gunner.fired = 0
      const r = gunner.random
      const toWearer = headingTo(gunner.x, gunner.z, w.x, w.z)
      const dw = Math.hypot(w.x - gunner.x, w.z - gunner.z)
      // How close this round's line passes the wearer (m, across the line of fire).
      let off = toWearer - bearing
      off = Math.atan2(Math.sin(off), Math.cos(off))
      const across = Math.abs(Math.sin(off)) * dw
      const hit = inOpen && dw < TROOPS.gun.range && Math.abs(off) < Math.PI / 2 && across < 0.9 &&
        r() < TROOPS.gun.hitOdds * w.exposure * 3
      const d = hit ? dw : Math.min(TROOPS.gun.range, (inOpen && across < 3 ? dw : 12 + r() * 40) + (r() - 0.5) * 6)
      const x = gunner.x + Math.sin(bearing) * d, z = gunner.z + Math.cos(bearing) * d
      acts.push({ kind: 'round', man: gunner, at: [x, hit ? w.y + 1.1 : fieldHeight(x, z), z], hit })
    }
  }
}
