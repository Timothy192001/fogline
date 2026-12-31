import { atStep, clearLine, CREST, ENEMY_LINE, fieldHeight, LANES, LIP, POSTS, smooth, type Point } from './battlefield.ts'
import { TRENCH } from './layout.ts'

export type Order = 'hold' | 'advance'
type Role = 'squad' | 'support' | 'assault'
type Stage = 'line' | 'rush' | 'cover' | 'wire' | 'fallen'
type Spot = { x: number; z: number }

export interface Man extends Point {
  id: number
  role: Role
  lane: number
  stage: Stage
  leg: number
  destination: Spot
  yaw: number
  speed: number
  duck: number
  wait: number
  cooldown: number
  rounds: number
  reload: number
  target?: Man | 'player'
  think: number
  sight: number
  flinch: number
  kick: number
  hp: number
  age: number
}
export interface Wearer extends Point {
  yaw: number
  speed: number
  /** Out of our trench (over the top, out in the open, or in theirs): no fire
   * step to stand to, and every rifle that can see him may take him. */
  out?: boolean
}
export type Action =
  | { type: 'call'; man: Man; words: string }
  | { type: 'shot'; man: Man; end: Point; hit: boolean }
  | { type: 'struck'; man: Man }

const friendly = (m: Man) => m.role === 'squad'
const alive = (m: Man) => m.stage !== 'fallen'
const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z)
const face = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z)
const angle = (r: number) => Math.atan2(Math.sin(r), Math.cos(r))
const postX = -0.71
const MAX_ROUNDS = 5

function home(role: Role, lane: number) {
  if (role === 'squad') return { x: postX, z: POSTS[lane] }
  if (role === 'support') return { x: ENEMY_LINE, z: lane === 0 ? -1.4 : -15.5 }
  return { x: ENEMY_LINE, z: LANES[lane].z }
}

function create(id: number, role: Role, lane: number, wait: number): Man {
  const pos = home(role, lane)
  return {
    id, role, lane, stage: 'line', leg: 0, destination: pos, ...pos, y: fieldHeight(pos.x, pos.z),
    yaw: (role === 'squad' ? -1 : 1) * Math.PI / 2, speed: 0, duck: 0, wait,
    cooldown: 0.6 + id * 0.17, rounds: MAX_ROUNDS, reload: 0, sight: 0, think: 0,
    kick: 0, flinch: 0, hp: 100, age: 0,
  }
}

// A short vault between the firing board and the mud. The same profile
// runs in reverse when a squad is recalled.
function boots(m: Man) {
  if (!friendly(m) || m.x < -2) return fieldHeight(m.x, m.z)
  const t = (postX - m.x) / (postX - LIP)
  return t < 1 ? TRENCH.stepHeight + smooth(t) * (CREST - TRENCH.stepHeight)
    : CREST + smooth(t - 1) * (fieldHeight(-2, m.z) - CREST)
}

export function chest(m: Man): Point {
  return { x: m.x, y: m.y + 1.33 - m.duck * 0.51, z: m.z }
}

// Closest entry against a vertical capsule, clipped to the rifle's solid
// impact distance. Use the actual scattered, lagged shot, even during a vault.
export function firstHit(men: Man[], origin: Point, unit: Point, limit: number) {
  let hit: Man | undefined
  for (const m of men) {
    if (!alive(m)) continue
    const dx = m.x - origin.x, dz = m.z - origin.z
    const base = m.y + 0.23, crown = m.y + 1.54 - m.duck * 0.51
    const r = 0.245
    const a = unit.x ** 2 + unit.z ** 2, b = dx * unit.x + dz * unit.z
    const disc = b * b - a * (dx * dx + dz * dz - r * r)
    if (disc < 0) continue
    let t = a > 1e-6 ? (b - Math.sqrt(disc)) / a : Infinity
    const y = origin.y + unit.y * t
    if (y < base || y > crown || a <= 1e-6) {
      t = Infinity
      for (const center of [base, crown]) {
        const dy = center - origin.y
        const dot = b + dy * unit.y
        const det = dot * dot - dx * dx - dy * dy - dz * dz + r * r
        if (det >= 0) t = Math.min(t, dot - Math.sqrt(det))
      }
    }
    if (t >= 0 && t < limit) { hit = m; limit = t }
  }
  return hit && { man: hit, distance: limit }
}

export class Engagement {
  readonly men: Man[] = []
  order: Order = 'hold'
  /** Their assault parties may go. When cleared (the day's script holds them
   * back before their attack and calls it off after it), any still out fall
   * back to their line, and none of them is replaced until it is set again. */
  assaulting = true
  lift = 0
  down = 0
  private exposed = false
  private wounds = 0
  private respite = 0
  private callDelay = 0
  private random: () => number
  private emit: (e: Action) => void

  constructor(lite: boolean, random: () => number, emit: (e: Action) => void) {
    this.random = random
    this.emit = emit
    const add = (role: Role, lane: number, wait: number) => this.men.push(create(this.men.length, role, lane, wait))
    for (const i of lite ? [0, 1, 2] : [0, 1, 2, 3]) add('squad', i, 0)
    for (const i of [0, 1]) add('support', i, 0)
    // The second file covers the first one's move, then passes through.
    for (const [i, lane] of (lite ? [0, 4, 1, 3] : [0, 4, 1, 3, 2, 5]).entries()) {
      add('assault', lane, 1.5 + i * 1.28 + random() * 0.7)
    }
  }

  private say(words: string, p: Point, force = false) {
    if (!force && this.callDelay > 0) return
    let nearest: Man | undefined
    for (const m of this.men) {
      if (friendly(m) && alive(m) && (!nearest || distance(m, p) < distance(nearest, p))) nearest = m
    }
    if (nearest) {
      this.emit({ type: 'call', man: nearest, words })
      this.callDelay = 4.2
    }
  }

  command(order: Order, p: Point) {
    if (this.down) return
    this.order = order
    this.say(order === 'hold' ? 'Hold the step!' : 'Over the top!', p, true)
    for (const m of this.men) {
      if (!friendly(m) || !alive(m)) continue
      m.wait = 0.12 + m.lane * 0.57 + this.random() * 0.3
    }
  }

  hurt(m: Man, damage: number) {
    if (!alive(m)) return
    m.flinch = 0.42
    m.sight = 0
    m.hp -= damage
    if (m.hp > 0) return
    m.stage = 'fallen'
    m.age = m.speed = 0
    m.target = undefined
    if (friendly(m)) this.say('Man down!', m)
  }

  private run(m: Man, destination: Spot) {
    m.destination = destination
    m.stage = 'rush'
    m.target = undefined
    m.sight = m.think = 0
  }

  private next(m: Man, p: Point) {
    if (friendly(m)) {
      // Separate slots on the forward rim leave the centre open for incoming runners.
      const lane = LANES[[0, 2, 3, 5][m.lane]]
      const goal = this.order === 'hold' ? home(m.role, m.lane)
        : { x: lane.near - 0.32, z: lane.z + (m.lane % 2 ? 0.68 : -0.68) }
      if (m.destination.x !== goal.x) this.run(m, goal)
    } else if (m.role === 'assault' && !this.assaulting) {
      // Called off: back across to their own line, and wait there.
      if (m.leg > 0 && m.stage !== 'rush') {
        m.leg = 0
        this.run(m, home(m.role, m.lane))
      }
    } else if (m.role === 'assault' && m.stage !== 'rush' && m.stage !== 'wire') {
      const l = LANES[m.lane]
      if (m.leg === 0) this.say('Movement! On the far bank!', p)
      if (m.leg === 2) this.say('They’re through the wire!', p)
      this.run(m, m.leg === 0 ? { x: l.far, z: l.z + l.offset }
        : m.leg === 1 ? { x: l.near, z: l.z } : { x: -2.4 - this.random() * 0.65, z: l.z })
      m.leg++
    }
  }

  private move(m: Man, dt: number) {
    const d = distance(m, m.destination)
    const pace = 3.55 + 0.31 * (m.id % 4)
    const vault = friendly(m) && m.x > -2.25
    m.speed = Math.min(m.speed + dt * 10, vault ? 1.65 : pace, Math.sqrt(14 * d))
    const step = Math.min(d, m.speed * dt)
    const yaw = face(m, m.destination)
    m.x += Math.sin(yaw) * step
    m.z += Math.cos(yaw) * step
    m.y = boots(m)
    if (d - step < 0.015) {
      m.x = m.destination.x
      m.z = m.destination.z
      m.y = boots(m)
      m.speed = 0
      m.stage = m.x > LIP ? 'line' : m.leg === 3 ? 'wire' : 'cover'
      m.wait = friendly(m) ? 0 : 3.4 + this.random() * 3.5
      m.cooldown = Math.max(m.cooldown, 0.55)
    }
    return yaw
  }

  private acquire(m: Man, player: Point) {
    const from = chest(m)
    let best = Infinity
    const old = m.target
    m.target = undefined
    const consider = (target: Man | 'player', pos: Point, penalty: number) => {
      const score = distance(from, pos) + penalty - (target === old ? 3 : 0)
      if (score < best && clearLine(from, pos)) { m.target = target; best = score }
    }
    if (!friendly(m) && !this.down && this.exposed) consider('player', player, -1.4)
    for (const other of this.men) {
      if (!alive(other) || friendly(other) === friendly(m)) continue
      consider(other, chest(other), other.stage === 'rush' ? -1.25 : 0)
    }
    if (old !== m.target) m.sight = 0
    m.think = 0.18 + this.random() * 0.14
  }

  private fire(m: Man, player: Wearer) {
    const target = m.target
    if (!target || (target !== 'player' && !alive(target))) return
    const at = target === 'player' ? player : chest(target)
    const from = chest(m), d = distance(from, at)
    if (!clearLine(from, at)) return
    const yaw = face(m, at)
    // Don't fire through a comrade rushing past the muzzle.
    for (const other of this.men) {
      if (!alive(other) || other === m || friendly(other) !== friendly(m)) continue
      const a = angle(face(m, other) - yaw), r = distance(m, other)
      if (r < d && Math.abs(a) < Math.PI / 2 && Math.abs(Math.sin(a) * r) < 0.34) return
    }
    const speed = target === 'player' ? player.speed : target.speed
    const chance = (friendly(m) ? 0.42 : 0.25) / (1 + d * 0.047 + speed * 0.51)
    const hit = this.random() < chance
    const miss = (this.random() < 0.5 ? -1 : 1) * (0.42 + this.random() * 0.9)
    const end = hit ? { x: at.x, y: at.y, z: at.z } :
      { x: at.x + miss * Math.cos(yaw), y: at.y + this.random() - 0.65, z: at.z - miss * Math.sin(yaw) }
    m.kick = 0.22
    m.cooldown = 1.6 + this.random() * 1.5
    m.sight = 0
    if (--m.rounds === 0) {
      m.reload = 4.7
      if (friendly(m)) this.say('Cover me, reloading!', player)
    }
    this.emit({ type: 'shot', man: m, end, hit })
    if (!hit) return
    if (target === 'player') {
      if (this.down || !this.exposed) return
      this.emit({ type: 'struck', man: m })
      this.respite = 8
      if (++this.wounds >= 2) { this.down = 4; this.say('Get down!', player, true) }
    } else this.hurt(target, 55 + this.random() * 30)
  }

  step(dt: number, p: Wearer) {
    this.callDelay -= dt
    this.down = Math.max(0, this.down - dt)
    this.respite -= dt
    if (this.respite <= 0 || this.down > 0) this.wounds = 0
    const up = !this.down && !p.out && atStep(p.x, p.z, p.yaw) && p.speed < 2.6 &&
      !this.men.some(m => friendly(m) && alive(m) && distance(m, p) < 0.79)
    this.lift += ((up ? 1 : 0) - this.lift) * (1 - Math.exp(-dt * (up ? 5 : 8)))
    // Out of the trench the chest is where the feet are; in it, on the boards or stood up to the step.
    const player = { ...p, y: p.out ? p.y + TRENCH.chest : TRENCH.chest + this.lift * TRENCH.stepHeight }
    this.exposed = !!p.out || this.lift > 0.78
    let file = 0
    for (const m of this.men) {
      m.age += dt
      if (!alive(m)) {
        // Rotate replacements through the rear lines. Pool both the actor and its slot.
        // An assault called off is not made good.
        if (m.role === 'assault' && !this.assaulting) continue
        if (m.age > (friendly(m) ? 25 : 15) && (friendly(m) || distance(m, p) > 4 || this.lift < 0.1)) {
          Object.assign(m, create(m.id, m.role, m.lane, 1 + this.random() * 5))
        }
        continue
      }
      m.kick = Math.max(0, m.kick - dt)
      m.flinch = Math.max(0, m.flinch - dt)
      m.cooldown -= dt
      m.wait -= dt
      m.think -= dt
      if (m.reload > 0) {
        m.reload = Math.max(0, m.reload - dt)
        if (!m.reload) m.rounds = MAX_ROUNDS
      }
      // Held in their line, the files keep their stagger for when the attack goes.
      if (!this.assaulting && m.role === 'assault' && m.leg === 0 && m.stage !== 'rush') m.wait = 1.5 + file++ * 1.28
      if (m.wait <= 0 && !m.flinch) this.next(m, p)
      const moving = m.stage === 'rush'
      const duck = !moving && (m.reload > 0 || m.flinch > 0 || (m.stage !== 'wire' && m.cooldown > 0.8 && !m.kick))
      m.duck += ((duck ? 1 : 0) - m.duck) * (1 - Math.exp(-dt * 10))
      let yaw = (friendly(m) ? -1 : 1) * Math.PI / 2 + 0.11 * Math.sin(m.age * 0.9 + m.id)
      if (moving) yaw = this.move(m, dt)
      else if (!duck && m.duck < 0.25) {
        if (m.think <= 0) this.acquire(m, player)
        if (m.target) {
          yaw = face(m, m.target === 'player' ? player : m.target)
          if (Math.abs(angle(yaw - m.yaw)) < 0.12) m.sight += dt
          if (m.cooldown <= 0 && m.sight > 0.38 && m.rounds) this.fire(m, player)
        }
      }
      m.yaw += Math.max(-dt * 5.8, Math.min(dt * 5.8, angle(yaw - m.yaw)))
    }
    // Chest height above the feet: out of the trench, the feet carry it.
    return player.y - (p.out ? p.y : 0) - (this.down ? smooth(Math.min(this.down, 4 - this.down) * 2.5) * 0.94 : 0)
  }
}
