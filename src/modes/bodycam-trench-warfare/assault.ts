// Every section uses the same local frame. The negative X wall faces the enemy.
// Capture shifts the origin by exactly one pitch, even after thousands of pushes.
import { Engagement, create, firstHit, type Man } from './infantry.ts'
import { CREST, LIP, type Point } from './battlefield.ts'
import { START, TRENCH, move, inTrench, floorAt, standingHeight } from './layout.ts'
import { RAMP_TOP } from './line.ts'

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
/** Before the whistle, while the day's script has the line standing to
 * (mission.ts): wounds mend at `rate` health a second after `rest` seconds
 * without another, and a man of theirs fallen this long ago is out of sight
 * (soldier.ts hides the dead after 12 s) and can come again in a later wave. */
export const STAND_TO = { rest: 5, rate: 3.5, recycle: 12.5 } as const
/** Lanes (battlefield.ts LANES) the waves of their assault come down, in turn. */
const WAVE_LANES = [2, 0, 5, 3, 1, 4]
/** Why the line went down: the wearer hit too often, or their men through our wire. */
export type Loss = 'killed' | 'overrun'

type Stage = 'ready' | 'climb' | 'cross' | 'drop' | 'clear'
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
  readonly combat: Engagement
  readonly squad: Man[]
  readonly guards: Man[]
  readonly men: Man[]
  ordered = false
  /** Their men the day's script sends across at our fire step before the
   * whistle, in waves (mission.ts). Hidden in reserve until sent. */
  readonly waves: Man[]
  /** The day's script (modules/mission.ts) holds the whistle back... */
  held = false
  /** ...and has the line fighting from the fire step meanwhile: the men step,
   * their rounds count against the wearer, and his wounds mend between hits. */
  engaged = false
  lost: Loss = 'killed'
  get tempo() { return pressure(this.section) }
  get exposed() { return this.stage !== 'ready' }
  field: Field = flat
  emit: (action: Action) => void = () => {}
  private vault = 0
  private takeoff = 0
  private shell = 0
  private calm = 0
  private wave = 0
  /** The counterattack that meets the crossing, kept out of the stand-to and set in place at the whistle. */
  private readonly party: Man[]
  private stowed = false
  private random: () => number
  constructor(random = Math.random, lite = false) {
    this.random = random
    this.combat = new Engagement(lite, random, () => {}, this)
    this.squad = LANES.slice(0, lite ? 3 : 5).map((_, i) => create(i, 'squad', i, 0, { x: -0.62, z: LANES[i] }))
    this.guards = Array.from({ length: MAX_GUARD }, (_, i) => create(this.squad.length + i, 'support', i, 0))
    this.men = this.combat.men
    this.men.push(...this.squad, ...this.guards)
    // Counterattacks from the other bay still use the staggered crater runs.
    for (const lane of lite ? [4, 1] : [4, 1, 5, 3]) this.men.push(create(this.men.length, 'assault', lane, 0))
    this.party = this.men.slice(this.squad.length + MAX_GUARD)
    for (const lane of WAVE_LANES.slice(0, lite ? 3 : 6)) this.men.push(create(this.men.length, 'assault', lane, 0))
    this.waves = this.men.slice(this.squad.length + MAX_GUARD + this.party.length)
    this.form()
  }

  private form() {
    this.phase = 'forming'
    this.age = this.vault = this.calm = 0
    this.health = 100
    this.lost = 'killed'
    this.stowed = false
    this.shell = 4 + this.random() * 2
    this.stage = 'ready'
    this.combat.order = 'hold'
    this.combat.lift = 0
    this.ordered = false
    const count = guardCount(this.section)
    for (const m of this.men) {
      const { role, lane, id } = m
      if (role === 'assault') {
        // The party is placed below; the waves wait out of sight.
        if (this.waves.includes(m)) {
          Object.assign(m, create(id, role, lane, 0))
          m.hp = 0
          m.stage = 'reserve'
        }
        continue
      }
      const enemy = role === 'support'
      const post = enemy ? { x: -PITCH + 0.54, z: 1.7 - lane * 7.05 / (count - 1) } : { x: -0.62, z: LANES[lane] }
      Object.assign(m, create(id, role, lane, 0, post))
      if (enemy && lane >= count) { m.hp = 0; m.stage = 'reserve'; continue }
      m.stage = 'ready'
      m.y = enemy ? RACK : TRENCH.stepHeight
      m.cooldown = (enemy ? 1.6 : 2.3) + this.random() * 2.2
    }
    this.placeParty()
  }

  /** Their counterattack forms on the far apron, file by file. */
  private placeParty() {
    let file = 0
    for (const m of this.party) {
      Object.assign(m, create(m.id, m.role, m.lane, 0))
      m.x = -PITCH + APRON
      m.y = TRENCH.ground
      m.wait = 1.5 + file++ * 1.28 + this.random() * 0.7
    }
    this.stowed = false
  }

  /** The day's script is starting a stand-to: keep the counterattack out of
   * it until the whistle, so only the waves it sends come across. */
  standTo() {
    if (this.phase !== 'forming' || this.stowed) return
    for (const m of this.party) {
      m.hp = 0
      m.stage = 'reserve'
    }
    this.stowed = true
  }

  /** Send up to `count` of their men across at us from their apron, a second
   * or so apart. Returns how many went (the rest are still out of sight). */
  sendWave(count: number) {
    let sent = 0
    for (const m of this.waves) {
      if (sent >= count) break
      if (m.stage !== 'reserve' && !(m.stage === 'fallen' && m.age > STAND_TO.recycle)) continue
      const lane = WAVE_LANES[this.wave++ % WAVE_LANES.length]
      Object.assign(m, create(m.id, 'assault', lane, 0.35 + sent * 1.05 + this.random() * 0.5))
      m.x = -PITCH + APRON
      m.y = TRENCH.ground
      sent++
    }
    return sent
  }

  /** Their men of the waves on their feet, and how many have reached our wire. */
  get attackers() {
    let count = 0
    for (const m of this.waves) if (m.hp > 0) count++
    return count
  }
  get atWire() {
    let count = 0
    for (const m of this.waves) if (m.hp > 0 && m.stage === 'wire') count++
    return count
  }

  /** Before the whistle their guards keep below their parapet: no fire either way. */
  quiet(m: Man) {
    return this.phase === 'forming' && m.role === 'support'
  }

  /** The line is broken: go down as if hit, and retry this section. */
  lose(reason: Loss, player: Point) {
    if (this.phase === 'down' || this.phase === 'secured') return
    this.lost = reason
    this.health = 0
    this.phase = 'down'
    this.age = 0
    this.emit({ kind: 'hurt', at: player })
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
      // The boots follow the boards, and the duckboards up a sap ramp.
      p.y += (standingHeight(to.x, to.z) - p.y) * (1 - Math.exp(-15 * dt))
      if (Math.abs(p.y) < 1e-4) p.y = 0
      // The jumping-off bays are the stretch the crossing covers. Further
      // down the line the wall is just a wall.
      const sector = to.z > -23.5 && to.z < 3.5
      if (this.stage === 'ready' && this.phase === 'advance' && dx < 0 && to.blockedX && sector) {
        if (to.x < RAMP_TOP + 0.45) {
          // Walked up the sap ramp to the lip: straight out into the field.
          this.stage = 'cross'
        } else if (p.x < TRENCH.radius) {
          this.takeoff = p.x
          this.stage = 'climb'
          this.vault = 0
        }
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

  advance(m: Man, dt: number, player: Point) {
    if (m.role === 'support') {
      if (m.stage !== 'clear' && (player.x < -PITCH + 4 || this.squad.some(s => s.hp && s.x < -PITCH + 4))) {
        m.y = Math.max(0, m.y - dt * 2.8)
        m.x = -PITCH + 0.54 * m.y / RACK
        if (!m.y) m.stage = 'clear'
      }
      return
    }
    const hold = this.combat.order === 'hold'
    if (m.stage === 'ready' && (hold || m.wait > 0)) return
    if (m.stage === 'ready' && this.age > 0.12 + m.id * 0.22) {
      m.stage = 'climb'
      m.age = 0
    }
    if (m.stage === 'climb') {
      if (hold) m.age = Math.max(0, m.age - 2 * dt)
      const t = clamp(m.age / 1.46)
      climb(m, t, -0.62)
      m.y += TRENCH.stepHeight * (1 - ease(t / 0.72))
      // The shared arc tops out at the sandbag crest, so the squad ran along
      // the bags. Lift them over the parapet, and back to the field by the end.
      const over = clamp((t - 0.50) / 0.16)
      const down = clamp((t - 0.84) / 0.16)
      m.y += 0.50 * ease(over) * (1 - ease(down))
      // Carry the trailing boot past the outer face of the bags before they drop.
      // Keep that lead through the descent: easing it back before the landing
      // pulled the trailing boot onto the bags.
      const fwd = clamp((t - 0.68) / 0.12)
      m.x -= 0.55 * ease(fwd)
      m.speed = 1.65
      if (hold && t === 0) { m.stage = 'ready'; m.speed = 0 }
      else if (t === 1) { m.stage = 'cross'; m.age = 0 }
    } else if (m.stage === 'cross') {
      const k = this.field.slow(m.x, m.z)
      if (hold) {
        m.x = Math.min(-2, m.x + dt * 3.55 * k)
        m.z += clamp(LANES[m.lane] - m.z, -dt * 2, dt * 2)
        m.y = this.field.height(m.x, m.z)
        if (m.x === -2 && m.z === LANES[m.lane]) { m.stage = 'climb'; m.age = 1.46 }
        return
      }
      // The lead pair keep going. The others match the slower wearer
      // across the wire so there is still a party to make the final rush.
      const pace = m.id < 2 ? 3.18 : clamp(2.38 + (m.x - player.x) * 0.25, 1.58, 3.72)
      m.speed = (pace + 0.12 * Math.cos(m.id * 4)) * k
      m.x -= m.speed * dt
      // Spread out from the ladders and close ranks again before the jump.
      const spread = Math.sin(Math.PI * clamp((-m.x - 2) / (PITCH - 4)))
      const lane = LANES[m.id] + spread * FLANK[m.id]
      const gap = lane - player.z
      const avoid = clamp(1.25 - Math.abs(player.x - m.x)) * Math.max(0, 0.85 - Math.abs(gap))
      const side = lane > 2.6 || gap < 0 ? -1 : 1
      m.z += clamp(lane + avoid * side - m.z, -dt * 1.8, dt * 1.8)
      m.y = this.field.height(m.x, m.z)
      if (m.x <= -PITCH + 1.83) { m.z = clamp(m.z, -5.95, 3.45); m.stage = 'drop'; m.age = 0 }
    } else if (m.stage === 'drop') {
      const t = clamp(m.age / 0.78)
      drop(m, t, -PITCH + 1.83)
      if (t === 1) { m.stage = 'clear'; m.speed = 0 }
    }
  }

  ground(x: number, z: number) {
    const lx = localX(x)
    return Math.abs(lx) > APRON ? this.field.height(x, z) : floorAt(lx, z)
  }

  visible(a: Point, b: Point) {
    const steps = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 0.24)
    for (let i = 1; i < steps; i++) {
      const t = i / steps, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
      const lx = localX(x)
      if (inTrench(lx, z)) continue
      const cover = Math.abs(lx - LIP) < 0.22 ? CREST :
        Math.abs(lx - edge(z) - 1.3) < 0.25 ? TRENCH.parados : this.ground(x, z)
      if (a.y + (b.y - a.y) * t < cover) return false
    }
    return true
  }

  hurt(player: Point, amount: number) {
    if (this.phase !== 'advance' && !(this.phase === 'forming' && this.engaged)) return
    this.calm = 0
    this.lost = 'killed'
    this.health = Math.max(0, this.health - amount)
    this.emit({ kind: 'hurt', at: player })
    if (!this.health) { this.phase = 'down'; this.age = 0 }
  }

  // Stop at the nearest capsule, including allies. Keep the defender
  // behind cover when only the front of the capsule pokes through a wall.
  // `damage` scores the wound for the gun that fired (low: below the belt).
  shoot(from: Point, dir: Point, range: number,
    damage: (low: boolean, distance: number) => number = low => (low ? 60 : 110)) {
    const contact = firstHit(this.men, from, dir, range)
    if (!contact) return false
    const { man, distance } = contact
    if (man.role === 'squad') return contact
    const horizontal = dir.x ** 2 + dir.z ** 2
    const along = (man.x - from.x) * dir.x + (man.z - from.z) * dir.z
    if (horizontal > 1e-6 && along > range * horizontal) return false
    const low = from.y + dir.y * distance < man.y + 0.78 - man.duck * 0.3
    this.combat.hurt(man, damage(low, distance))
    return contact
  }

  tick(dt: number, player: Point, yaw = READY_YAW, speed = 0) {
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
      if (this.held || this.age < (this.section === 1 ? 3.4 : 2.25)) {
        if (this.engaged) this.standing(dt, player, yaw, speed)
        return
      }
      this.phase = 'advance'
      this.age = 0
      if (this.stowed) this.placeParty()
      if (!this.ordered) this.combat.order = 'advance'
      this.emit({ kind: 'whistle', at: player })
    }
    this.combat.step(Math.min(dt, 0.075), { ...player, yaw, speed })
    if (!this.health) return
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

  /** Stood to before the whistle: the firing line fights, and wounds mend between hits. */
  private standing(dt: number, player: Point, yaw: number, speed: number) {
    this.calm += dt
    if (this.calm > STAND_TO.rest) this.health = Math.min(100, this.health + STAND_TO.rate * dt)
    this.combat.step(Math.min(dt, 0.075), { ...player, yaw, speed })
  }
}
