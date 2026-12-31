// Every section uses the same local frame. The negative X wall faces the enemy.
// Capture shifts the origin by exactly one pitch, even after thousands of pushes.
import { canSee, sightRange } from '../../game/rules/perception.ts'
import { nearest } from '../../game/rules/orders.ts'
import { SQUAD, squadDamage, squadHitChance, squadHitPart } from '../../game/rules/squad.ts'
import { rayBody } from '../../game/rules/mass.ts'
import { START, TRENCH, move, inTrench, floorAt } from './layout.ts'

export const PITCH = 28
export const APRON = 3.6
export const LANES = [0.65, -1, -2.85, -4.35, -5.85]
const FLANK = [2.45, 1.35, 0.15, -0.95, -2.45]
export const MAX_GUARD = 7
export const READY_YAW = 0.48
export const RACK = 1.04
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export const localX = (x: number) => x - Math.round(x / PITCH) * PITCH
export const slotFor = (section: number) => (section % 3 + 3) % 3
export const guardCount = (section: number) => Math.min(MAX_GUARD, 3 + Math.floor(section / 2))
export const pressure = (section: number) => 1 + 0.83 * (1 - 1 / (1 + 0.13 * (section - 1)))

type Point = { x: number; y: number; z: number }
type Stage = 'ready' | 'climb' | 'cross' | 'drop' | 'clear'
export interface Man extends Point {
  id: number
  enemy: boolean
  hp: number
  heading: number
  next: number
  stage: Stage
  clock: number
  ammo: number
  aim: Point | null
}
function man(id: number, enemy: boolean): Man {
  return { id, enemy, x: 0, y: 0, z: 0, heading: 0, hp: 0, next: 0, stage: 'ready', clock: 0, ammo: SQUAD.mag, aim: null }
}
export interface Field {
  height(x: number, z: number): number
  slow(x: number, z: number): number
}
export interface Action {
  kind: 'shot' | 'whistle' | 'hurt' | 'kill' | 'land' | 'capture' | 'restart' | 'shell'
  at: Point
  shooter?: Man
  hit?: boolean
}
const flat: Field = { height: () => TRENCH.ground, slow: () => 1 }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const edge = (z: number) => z < -6.2 && z > -13.8 ? 1.9 : 0

// Plant a boot on the step, haul up before moving through the bags, then
// settle on the field side. Both the camera and the men follow these arcs.
function climb(p: Point, t: number, start: number) {
  p.x = start + (-0.64 - start) * ease(t / 0.49) - 1.36 * ease((t - 0.43) / 0.57)
  p.y = 2.48 * ease(t / 0.72) - 0.48 * ease((t - 0.75) / 0.25)
}
function drop(p: Point, t: number, lip: number) {
  p.x = lip - 1.68 * ease(t / 0.82)
  p.y = 2 + 0.34 * ease(t / 0.32) - 2.34 * ease((t - 0.45) / 0.55)
}

export class Assault {
  section = 1
  phase: 'forming' | 'advance' | 'secured' | 'down' = 'forming'
  age = 0
  stage: Stage = 'ready'
  health = 100
  readonly squad = LANES.map((_, i) => man(i, false))
  readonly guards = Array.from({ length: MAX_GUARD }, (_, i) => man(i, true))
  readonly men = [...this.squad, ...this.guards]
  field: Field = flat
  emit: (action: Action) => void = () => {}
  private vault = 0
  private takeoff = 0
  private shell = 0
  private random: () => number
  constructor(random = Math.random) {
    this.random = random
    this.form()
  }

  private form() {
    this.phase = 'forming'
    this.age = this.vault = 0
    this.health = 100
    this.shell = 4 + this.random() * 2
    this.stage = 'ready'
    const count = guardCount(this.section)
    for (const m of this.men) {
      const { enemy, id } = m
      m.hp = !enemy || id < count ? SQUAD.hp : 0
      m.stage = 'ready'
      m.x = enemy ? -PITCH + 0.54 : 0.04 + (id % 2) * 0.29
      m.y = enemy ? RACK : 0
      m.z = enemy ? 1.7 - id * 7.05 / (count - 1) : LANES[id]
      m.heading = enemy ? Math.PI / 2 : -Math.PI / 2
      m.clock = 0
      m.ammo = SQUAD.mag
      m.aim = null
      m.next = (enemy ? 1.6 : 2.3) + this.random() * 2.2
    }
  }

  get remaining() {
    let count = 0
    for (const m of this.guards) if (m.hp > 0) count++
    return count
  }

  // Input is the displacement from the Trial controller. Keep looking and
  // firing freely through both vaults. No special climb key on touch screens.
  walk(p: Point, dx: number, dz: number, dt: number) {
    if (this.phase === 'down') return
    if (this.stage === 'ready' || this.stage === 'clear') {
      const origin = this.stage === 'clear' ? -PITCH : 0
      const to = move(p.x - origin, p.z, p.x + dx - origin, p.z + dz)
      // Slide along the shelf from either side, including the passage.
      if (to.z > -6.4 && to.z < 3.7 && to.x > 0.39) {
        if (p.x - origin > 0.39 && p.z <= -6.4) to.z = p.z
        else to.x = 0.39
      }
      p.x = to.x + origin
      p.z = to.z
      if (this.stage === 'ready' && this.phase === 'advance' && dx < 0 && to.blockedX && p.x < 0.05) {
        this.takeoff = p.x
        this.stage = 'climb'
        this.vault = 0
      }
    } else if (this.stage === 'climb') {
      this.vault = Math.min(1, this.vault + dt / 1.38)
      climb(p, this.vault, this.takeoff)
      if (this.vault === 1) this.stage = 'cross'
    } else if (this.stage === 'cross') {
      const k = this.field.slow(p.x, p.z)
      const z = clamp(p.z + dz * k, -23.5, 3.5)
      // Slide past the projecting traverse until the wearer steps over it.
      if (p.x >= -PITCH + edge(z) + 1.83) p.z = z
      const lip = -PITCH + edge(p.z) + 1.83
      p.x = Math.min(-1.9, p.x + dx * k)
      p.y += (this.field.height(p.x, p.z) - p.y) * (1 - Math.exp(-10 * dt))
      if (p.x <= lip) {
        this.stage = 'drop'
        this.takeoff = p.x = lip
        // Clear the posts either side of the recess.
        if (edge(p.z)) p.z = clamp(p.z, -13.4, -6.6)
        this.vault = 0
      }
    } else {
      this.vault = Math.min(1, this.vault + dt / 0.79)
      drop(p, this.vault, this.takeoff)
      if (this.vault === 1) {
        this.stage = 'clear'
        this.emit({ kind: 'land', at: p })
      }
    }
  }

  private advance(m: Man, dt: number, player: Point) {
    m.clock += dt
    if (m.stage === 'ready' && this.age > 0.12 + m.id * 0.19) {
      m.stage = 'climb'
      m.clock = 0
    }
    if (m.stage === 'climb') {
      const t = clamp(m.clock / 1.46)
      climb(m, t, 0.04 + (m.id % 2) * 0.29)
      if (t === 1) m.stage = 'cross'
    } else if (m.stage === 'cross') {
      const k = this.field.slow(m.x, m.z)
      // The lead pair keep going. The others match the slower wearer
      // across the wire so there is still a party to make the final rush.
      const pace = m.id < 2 ? 3.18 : clamp(2.38 + (m.x - player.x) * 0.25, 1.58, 3.72)
      m.x -= (pace + 0.12 * Math.cos(m.id * 4)) * dt * k
      // Spread out from the ladders and close ranks again before the jump.
      const spread = Math.sin(Math.PI * clamp((-m.x - 2) / (PITCH - 4)))
      const lane = LANES[m.id] + spread * FLANK[m.id]
      const gap = lane - player.z
      const avoid = clamp(1.25 - Math.abs(player.x - m.x)) * Math.max(0, 0.85 - Math.abs(gap))
      const side = lane > 2.6 || gap < 0 ? -1 : 1
      m.z += clamp(lane + avoid * side - m.z, -dt * 1.8, dt * 1.8)
      m.y = this.field.height(m.x, m.z)
      if (m.x <= -PITCH + 1.83) { m.z = clamp(m.z, -5.95, 3.45); m.stage = 'drop'; m.clock = 0 }
    } else if (m.stage === 'drop') {
      const t = clamp(m.clock / 0.78)
      drop(m, t, -PITCH + 1.83)
      if (t === 1) m.stage = 'clear'
    }
  }

  private visible(a: Man, b: Point) {
    const close = a.stage === 'clear' && b.x < -PITCH + 1 && b.y < 0.5
    if (!close && !canSee(a.x, a.z, a.enemy ? Math.PI / 2 : -Math.PI / 2, b.x, b.z,
      sightRange({ fog: 0.016, flare: 0.6, onStep: false, hidden: false, fireGlow: 0, crouched: false, flashAgo: Infinity }))) return false
    const steps = Math.ceil(distance(a, b) / 0.35)
    for (let i = 1; i < steps; i++) {
      const t = i / steps, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
      const lx = localX(x)
      if (inTrench(lx, z)) continue
      const cover = Math.abs(lx) > APRON ? this.field.height(x, z) : lx < 0 ? 2.4 : 2.16
      if (a.y + 1.4 + (b.y - a.y) * t < cover) return false
    }
    return true
  }

  private fire(m: Man, player: Point) {
    const candidates = (m.enemy ? this.squad : this.guards).filter(other => other.hp > 0)
    const canTargetPlayer = m.enemy && this.visible(m, player)
    const targets = candidates.map(t => ({ x: t.x, z: t.z, ok: this.visible(m, t) }))
    const soldier = candidates[nearest(targets, m.x, m.z, SQUAD.range)]
    const target = canTargetPlayer && (!soldier || distance(m, player) < distance(m, soldier)) ? player : soldier
    m.aim = target ?? null
    if (!target) { m.next = 0.23; return }
    const d = distance(m, target)
    const tempo = m.enemy ? pressure(this.section) : 1
    const inBay = m.stage === 'clear'
    const skill = (m.enemy ? 0.75 * tempo : 0.87) * (inBay ? 1.45 : 1)
    const hit = this.random() < squadHitChance(d, skill, false)
    this.emit({ kind: 'shot', at: target, shooter: m, hit })
    m.next = (inBay ? 1.6 : 2.8) * (0.8 + this.random() * 0.65) / tempo
    if (--m.ammo === 0) { m.next += SQUAD.reload; m.ammo = SQUAD.mag }
    if (!hit) return
    if (target === player) this.hurt(player, Math.round(24 * Math.sqrt(tempo)))
    else {
      const damage = squadDamage(squadHitPart(this.random()))
      this.wound(soldier, inBay && !m.enemy ? 100 : damage)
    }
  }

  hurt(player: Point, amount: number) {
    if (this.phase !== 'advance') return
    this.health = Math.max(0, this.health - amount)
    this.emit({ kind: 'hurt', at: player })
    if (!this.health) { this.phase = 'down'; this.age = 0 }
  }

  private wound(m: Man, damage: number) {
    m.hp = Math.max(0, m.hp - damage)
    if (!m.hp) this.emit({ kind: 'kill', at: m })
    else m.next = Math.max(0.65, m.next)
  }

  // Respect the first solid hit returned by the rifle. Wire is permeable.
  shoot(from: Point, dir: Point, range: number) {
    if (this.phase !== 'advance') return false
    let victim: Man | undefined
    for (const m of this.guards) {
      if (m.hp <= 0) continue
      const t = rayBody(from.x, from.y, from.z, dir.x, dir.y, dir.z, m.x, m.y, m.z, range)
      if (t < 0) continue
      range = t
      victim = m
    }
    if (!victim) return false
    this.wound(victim, 100)
    return true
  }

  tick(dt: number, player: Point) {
    this.age += dt
    if (this.phase === 'down' || this.phase === 'secured') {
      if (this.age < 2.65) return
      if (this.phase === 'secured') {
        player.x += PITCH
        this.section++
      } else {
        player.x = START.x
        player.y = 0
        player.z = START.z
        this.emit({ kind: 'restart', at: player })
      }
      this.form()
      return
    }
    if (this.phase === 'forming') {
      if (this.age < (this.section === 1 ? 3.4 : 2.25)) return
      this.phase = 'advance'
      this.age = 0
      this.emit({ kind: 'whistle', at: player })
    }
    for (const m of this.men) {
      if (!m.hp) {
        const lx = localX(m.x)
        const ground = Math.abs(lx) <= APRON ? floorAt(lx, m.z) : this.field.height(m.x, m.z)
        m.y = Math.max(ground, m.y - 2.6 * dt)
        continue
      }
      if (!m.enemy) this.advance(m, dt, player)
      else if (m.stage !== 'clear' && (player.x < -PITCH + 4 || this.squad.some(s => s.hp && s.x < -PITCH + 4))) {
        m.y = Math.max(0, m.y - dt * 2.8)
        m.x = -PITCH + 0.54 * m.y / RACK
        if (!m.y) m.stage = 'clear'
      }
      m.next -= dt
      if (m.next <= 0 && (m.enemy || m.stage === 'cross' || m.stage === 'clear')) this.fire(m, player)
      if (!this.health) return
    }
    this.shell -= dt
    if (this.shell <= 0) {
      this.shell = 4.5 + this.random() * 5
      const x = clamp(player.x - 4 - this.random() * 7, -PITCH + 5, -5)
      const z = player.z + (this.random() > 0.5 ? 1 : -1) * (2.5 + this.random() * 6)
      this.emit({ kind: 'shell', at: { x, z, y: this.field.height(x, z) } })
    }
    if (this.stage === 'clear' && !this.remaining) {
      this.phase = 'secured'
      this.age = 0
      this.emit({ kind: 'capture', at: player })
    }
  }
}
