// Genre C12: the swarms in play. The calendar (swarms.ts) warns ahead with a direction and a countdown; at the hour
// the swarm is let in from its side's road entries a few at a time (the far ones are crowd cards, the near ones full
// bodies: deadui.ts), walks at the Holdfast and lays siege (siege.ts): claws the weakest wall, heaps into piles,
// pours through gaps to the shop and the Command Desk. Held: morale and standing (campaign.ts swarmOver). Lost: the
// desk falls. Also the yard's wall pieces (drawn instanced, tapped in Plan mode to upgrade or repair) and the
// Bunkhouse door alarm (C12.3).
import * as THREE from 'three'
import type { Tracker } from '../../genre/track.ts'
import { CLOCK } from '../../genre/clock.ts'
import { swarmWarning, prowlersTonight, HOLD, HOLDFAST_DIFFICULTY, SWARM_RUN, GUARDS, ONSLAUGHT, HORDE, guardKills, type Swarm } from './swarms.ts'
import { FIGHT } from './fight.ts'
export { SWARM_RUN }
import { newSiege, siegeStep, wallBoxes, openPiles, killedAt, upgradeWall, repairWall, nextTier, bunkStep, doorOf, sleepersPer, SIEGE, type Siege, type WallSeg, type Bunk } from './siege.ts'
import { makeDead, goTo, alive, type Dead } from './deadsim.ts'
import { swarmKind, bloaterWalls } from './specials.ts'
import { researchFx } from './research.ts'
import { WALLS, repairCost } from './walls.ts'
import { HOLDFAST, entries, type Side } from './ridgeway.ts'
import { calendarOf, swarmOver, omenEffect, type HoldfastSave, type SavedWall } from './campaign.ts'
import type { DeadId } from './dead.ts'


/** Tim: the walls' colours by tier, and the desk. */
export const WALL_LOOK = {
  color: { fence: 0x8a8a80, sandbag: 0x8a7650, barrier: 0x6a6e72, concrete: 0xb0aca2, gate: 0x4a5058 } as Record<string, number>,
  rubble: 0x4a463e, pile: 0x3a2a24, desk: 0x6a4a2a,
}

export interface SwarmHost {
  root: THREE.Object3D
  ui: HTMLElement
  save: HoldfastSave
  dead: Dead[]
  rnd: () => number
  say(line: string): void
  /** The walls changed (a piece broke, was rebuilt or upgraded): refresh the colliders. */
  changed(): void
  /** How many of a swarm walk at once (default SWARM_RUN.maxAlive; more on a computer). */
  maxAlive?: number
}

export class SwarmRun {
  readonly siege: Siege
  cal: Swarm[]
  /** The swarm walking now, its waiting members and those let in. */
  current: { swarm: Swarm; queue: number; members: Set<Dead>; carry: number } | null = null
  private done = new Set<number>()
  private walls: Record<string, THREE.InstancedMesh> = {}
  private heaps: THREE.InstancedMesh
  private desk: THREE.Mesh
  private banner: HTMLElement
  private bunks: Bunk[] = []
  private alarm: THREE.Mesh
  private prowlNight = -1
  private readonly m4 = new THREE.Matrix4()
  private readonly col = new THREE.Color()

  private readonly h: SwarmHost

  constructor(h: SwarmHost, t: Tracker) {
    this.h = h
    const s = HOLDFAST.shop
    this.siege = newSiege(HOLDFAST.yard, HOLDFAST.gate, HOLDFAST.commandDesk, { x: s.x, z: s.z + s.d / 2 + 1 }, h.save.deskHp, { x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.z - s.d / 2, z1: s.z + s.d / 2 })
    this.cal = calendarOf(h.save)
    const box = t.track(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
    for (const tier of [...Object.keys(WALL_LOOK.color), 'rubble']) {
      const mat = t.track(new THREE.MeshStandardMaterial({ color: tier === 'rubble' ? WALL_LOOK.rubble : WALL_LOOK.color[tier], roughness: 0.9 }))
      const m = new THREE.InstancedMesh(box, mat, this.siege.segs.length)
      m.count = 0; m.castShadow = tier !== 'rubble'; m.receiveShadow = true; m.name = `walls-${tier}`
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.siege.segs.length * 3), 3)
      h.root.add(m)
      this.walls[tier] = m
    }
    this.heaps = new THREE.InstancedMesh(t.track(new THREE.ConeGeometry(1.6, 1.9, 7).translate(0, 0.95, 0)), t.track(new THREE.MeshStandardMaterial({ color: WALL_LOOK.pile, roughness: 1 })), 8)
    this.heaps.count = 0
    h.root.add(this.heaps)
    this.desk = new THREE.Mesh(t.track(new THREE.BoxGeometry(1.8, 0.9, 0.8).translate(0, 0.45, 0)), t.track(new THREE.MeshStandardMaterial({ color: WALL_LOOK.desk, roughness: 0.8 })))
    this.desk.position.set(this.siege.desk.x, 0, this.siege.desk.z)
    this.desk.name = 'command-desk'
    h.root.add(this.desk)
    this.alarm = new THREE.Mesh(t.track(new THREE.RingGeometry(0.8, 1.2, 24).rotateX(-Math.PI / 2)), t.track(new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.8, depthWrite: false })))
    this.alarm.visible = false
    h.root.add(this.alarm)
    t.later(() => { for (const m of [...Object.values(this.walls), this.heaps, this.desk, this.alarm]) m.removeFromParent() })
    this.banner = t.track(document.createElement('div'))
    this.banner.className = 'genre-swarm'
    this.banner.style.cssText = 'position:fixed;left:50%;top:max(64px,calc(env(safe-area-inset-top) + 54px));transform:translateX(-50%);max-width:72vw;text-align:center;color:#ffd8a8;font:600 13px system-ui,sans-serif;text-shadow:0 1px 3px #000;pointer-events:none;z-index:4;white-space:pre-line'
    h.ui.append(this.banner)
    this.drawWalls()
  }

  /** Colliders: for you (the gate opens) or for the dead. */
  boxes(forDead: boolean) { return wallBoxes(this.siege.segs, forDead) }

  /** The banner has something to say (the world hides its hint line). */
  get talking(): boolean { return !!this.banner.textContent }

  drawWalls(): void {
    for (const m of Object.values(this.walls)) m.count = 0
    for (const s of this.siege.segs) {
      const key = s.hp > 0 ? s.tier : 'rubble'
      const m = this.walls[key]
      const h = s.hp > 0 ? SIEGE.height[s.tier] : 0.35
      const w = s.x1 - s.x0, d = s.z1 - s.z0
      const thick = s.tier === 'sandbag' && s.hp > 0 ? 3 : s.hp > 0 ? 1 : 2.5
      this.m4.makeScale(w * (d > w ? thick : 1), h, d * (w > d ? thick : 1)).setPosition((s.x0 + s.x1) / 2, 0, (s.z0 + s.z1) / 2)
      m.setMatrixAt(m.count, this.m4)
      const k = s.hp > 0 ? 0.55 + 0.45 * (s.hp / s.max) : 1
      m.setColorAt(m.count, this.col.setRGB(k, k * (0.85 + 0.15 * k), k * (0.8 + 0.2 * k)))
      m.count++
    }
    for (const m of Object.values(this.walls)) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
  }

  /** Game hours since day 1, 00:00. */
  private hourOf(clock: number): number { return clock / CLOCK.realSecPerGameHour }

  update(dt: number, clock: number, o: { night: boolean; playing: string }): void {
    const h = this.hourOf(clock)
    // C15 Fortification: the gate is twice as strong (its damage keeps its share)
    const gm = researchFx(this.h.save.research.done).gateMul
    for (const g of this.siege.segs) if (g.tier === 'gate' && g.max < WALLS.gate.hp * gm) { const k = g.hp / g.max; g.max = WALLS.gate.hp * gm; g.hp = g.max * k; this.drawWalls() }
    // the swarm due now walks in
    const due = this.cal.find((s) => !this.done.has(s.index) && h >= s.at)
    if (due && (!this.current || this.current.swarm !== due)) this.start(due)
    if (this.current) this.release(dt)
    if (this.current) this.guardsShoot(dt)
    // prowlers: small runner groups some nights (TAB raiders), from day 8
    const day = Math.floor(h / 24) + 1
    if (o.night && this.prowlNight !== day && h % 24 >= 22) {
      this.prowlNight = day
      const n = prowlersTonight(day, this.h.rnd, this.h.save.difficulty)
      if (n) { this.spawnGroup(n, ['N', 'E', 'S', 'W'][Math.floor(this.h.rnd() * 4)] as Side, 'runner'); if (HOLDFAST_DIFFICULTY[this.h.save.difficulty].radioWarnsProwlers) this.h.say(`Prowlers: ${n} runners in the dark.`) }
    }
    // the siege
    const broke = siegeStep(this.h.dead, this.siege, dt)
    if (broke.length) { this.drawWalls(); this.h.changed(); this.h.say(`The ${broke[0].tier === 'gate' ? 'gate' : 'wall'} is down on the ${sideName(broke[0])} side!`) }
    const piles = openPiles(this.siege)
    this.heaps.count = 0
    for (const s of piles.slice(0, 8)) { this.m4.makeTranslation(s.x + s.nx * 0.9, 0, s.z + s.nz * 0.9); this.heaps.setMatrixAt(this.heaps.count++, this.m4) }
    this.heaps.instanceMatrix.needsUpdate = true
    // the Bunkhouse doors (C12.3)
    this.stepBunks(dt, o.night, o.playing)
    // held, or lost
    if (this.siege.deskHp <= 0 && !this.h.save.over) {
      this.h.save.deskHp = 0
      const sw = this.current?.swarm ?? this.cal[0]
      for (const l of swarmOver(this.h.save, sw, false)) this.h.say(l)
    }
    if (this.current && this.current.queue <= 0 && ![...this.current.members].some(alive)) this.held()
    // the banner
    const warn = swarmWarning(this.cal, h)
    const deskBars = Math.round((this.siege.deskHp / HOLD.commandDeskHp) * 10)
    const desk = `Command Desk ${'▮'.repeat(deskBars)}${'▯'.repeat(10 - deskBars)}`
    const cur = this.current
    this.banner.textContent = this.h.save.over === 'lost' ? 'The Holdfast has fallen.'
      : cur ? `${cur.swarm.final ? 'The last swarm' : 'Swarm'}: ${cur.queue + [...cur.members].filter(alive).length} left · ${desk}`
      : warn ? warn.text : this.siege.deskHp < HOLD.commandDeskHp ? desk : ''
  }

  private start(s: Swarm): void {
    // C17: tonight's omens (Blood Moon) swell it
    this.current = { swarm: s, queue: Math.round(s.size * omenEffect(this.h.save).swarmMul), members: new Set(), carry: 0 }
    // the last swarm brings every zombie still standing in the blocks you never cleared
    if (s.final) for (const d of this.h.dead) if (alive(d) && d.block) { goTo(d, this.siege.desk.x, this.siege.desk.z); d.siege = true; this.current.members.add(d) }
    // C14: the last swarm brings the Bulwark (a huge armoured mass: shoot it in the back or the legs)
    if (s.final) { this.current.members.add(this.spawnOne(s.sides[0], 'bulwark')); this.h.say('The Bulwark is with them.') }
    this.h.say(s.final ? 'They are coming from every side. Hold the desk.' : `The swarm is here: about ${s.size} from ${sideName({ nx: 0, nz: 0 }, s.sides[0])}.`)
  }

  private release(dt: number): void {
    const c = this.current!
    let walking = [...c.members].filter(alive).length
    // big swarms (a late start's) step out of the dark faster
    c.carry += Math.max(SWARM_RUN.releasePerSec, c.swarm.size * ONSLAUGHT.releasePerSize, this.h.save.difficulty === 'horde' ? HORDE.releasePerSec : 0) * dt
    while (c.carry >= 1 && c.queue > 0 && walking + 1 <= (this.h.maxAlive ?? SWARM_RUN.maxAlive)) {
      c.carry -= 1; c.queue--; walking++
      const side = c.swarm.sides[Math.floor(this.h.rnd() * c.swarm.sides.length)]
      const d = this.spawnOne(side, swarmKind(this.h.save.colony.day, this.h.rnd()))
      c.members.add(d)
    }
    if (c.carry > 6) c.carry = 6
  }

  /** C17: swarms due before clock `t` (seconds) already happened (a loaded save starts at dawn). */
  skipBefore(t: number): void { for (const s of this.cal) if (s.at * CLOCK.realSecPerGameHour < t) this.done.add(s.index) }

  /** C17: the calendar again at dawn (a Radio Mast warns sooner; destroyed nests shrink swarms). */
  recal(): void { this.cal = calendarOf(this.h.save) }

  /** C17 debug (skip-day): every swarm due before clock `t` counts as held, without a fight. */
  debugHoldUntil(t: number): void {
    for (const s of this.cal) if (!this.done.has(s.index) && s.at * CLOCK.realSecPerGameHour < t && !this.h.save.over) {
      if (this.current?.swarm === s) { for (const d of this.current.members) if (alive(d)) { d.hp = 0; d.deadT = 0 }; this.current = null }
      this.done.add(s.index)
      for (const l of swarmOver(this.h.save, s, true, this.h.save.colony.people.map((p) => p.name), this.siege.deskHp)) this.h.say(l)
    }
  }

  /** G4: guards on the walls shoot the swarm's dead nearest the desk (colony ammo). */
  private guardCarry = 0
  private guardsShoot(dt: number): void {
    const c = this.h.save.colony
    const guards = c.people.filter((p) => p.job === 'guard' && p.injured < 60).length
    if (!guards || c.stock.ammo * FIGHT.roundsPerAmmo < GUARDS.roundsPerKill) return
    const g = guardKills(guards, dt, this.guardCarry)
    this.guardCarry = g.carry
    for (let i = 0; i < g.kills; i++) {
      let best: Dead | null = null, bd = Infinity
      for (const d of this.current!.members) if (alive(d)) { const k = Math.hypot(d.x - this.siege.desk.x, d.z - this.siege.desk.z); if (k < bd) { bd = k; best = d } }
      if (!best) return
      best.hp = 0; best.deadT = 0
      this.killed(best)
      c.stock.ammo = Math.max(0, c.stock.ammo - GUARDS.roundsPerKill / FIGHT.roundsPerAmmo)
    }
  }

  /** G3 perf view: the last swarm at its peak now: `n` of its dead (up to maxAlive) in a ring 2-18 m outside the
   *  yard, walking in. Debug and perf only. */
  benchFinal(n = SWARM_RUN.maxAlive): void {
    const s = this.cal.find((x) => x.final)
    if (!s || this.current) return
    this.start(s)
    const c = this.current!
    const y = HOLDFAST.yard, cx = (y.x0 + y.x1) / 2, cz = (y.z0 + y.z1) / 2
    for (let i = 0; i < Math.min(n, SWARM_RUN.maxAlive) && c.queue > 0; i++) {
      const d = this.spawnOne(s.sides[i % s.sides.length], swarmKind(30, this.h.rnd()))
      const a = this.h.rnd() * Math.PI * 2, r = 2 + this.h.rnd() * 16
      d.x = cx + Math.sin(a) * ((y.x1 - y.x0) / 2 + r); d.z = cz + Math.cos(a) * ((y.z1 - y.z0) / 2 + r)
      c.members.add(d); c.queue--
    }
  }

  /** C17: the next swarm not yet met (for the dawn screen). */
  next(clock: number): { sides: Side[]; inHours: number; size: number; final: boolean } | null {
    const s = this.cal.find((x) => !this.done.has(x.index))
    return s ? { sides: s.sides, inHours: s.at - this.hourOf(clock), size: s.size, final: s.final } : null
  }

  /** C17: the walls as saved (tier, hp, floodlight). */
  /** A late start: every wall of the yard (not the gate) is `tier` at full strength, floodlights on them if `lights`. */
  lateWalls(tier: WallSeg['tier'], lights: boolean): void {
    for (const g of this.siege.segs) {
      if (g.tier === 'gate') continue
      g.tier = tier; g.max = WALLS.tiers[tier as keyof typeof WALLS.tiers].hp; g.hp = g.max; g.light = lights
    }
    this.drawWalls() // (the world refreshes its colliders once it is built)
  }

  wallsForSave(): SavedWall[] { return this.siege.segs.map((g) => ({ id: g.id, tier: g.tier, hp: g.hp, max: g.max, light: !!g.light })) }
  loadWalls(ws: readonly SavedWall[]): void {
    for (const w of ws) {
      const g = this.siege.segs.find((x) => x.id === w.id)
      if (!g || !(w.tier === 'gate' ? g.tier === 'gate' : w.tier in WALLS.tiers)) continue
      g.tier = w.tier as WallSeg['tier']; g.max = w.max; g.hp = w.hp; g.light = w.light
    }
    this.drawWalls()
  }

  private spawnOne(side: Side, kind: DeadId): Dead {
    const es = entries().filter((e) => e.side === side)
    const e = es[Math.floor(this.h.rnd() * es.length)]
    const j = (this.h.rnd() - 0.5) * 2 * SWARM_RUN.spreadM
    const d = makeDead(kind, e.x + (side === 'N' || side === 'S' ? j : 0), e.z + (side === 'E' || side === 'W' ? j : 0), this.h.rnd)
    goTo(d, this.siege.desk.x, this.siege.desk.z)
    d.siege = true
    this.h.dead.push(d)
    return d
  }

  private spawnGroup(n: number, side: Side, kind: DeadId): void { for (let i = 0; i < n; i++) this.spawnOne(side, kind) }

  private held(): void {
    const c = this.current!
    this.done.add(c.swarm.index)
    this.current = null
    this.h.save.deskHp = this.siege.deskHp
    for (const l of swarmOver(this.h.save, c.swarm, true, this.h.save.colony.people.map((p) => p.name), this.siege.deskHp)) this.h.say(l)
  }

  /** C14: a Bloater burst at (x, z): the walls within reach take SPECIAL.bloater.wallDamage. Returns how many. */
  blast(x: number, z: number): number {
    const segs = this.siege.segs
    const hits = bloaterWalls(x, z, segs.map((q) => ({ x: Math.max(q.x0, Math.min(q.x1, x)), z: Math.max(q.z0, Math.min(q.z1, z)), hp: q.hp })))
    for (const h of hits) segs[h.i].hp = Math.max(0, segs[h.i].hp - h.damage)
    if (hits.length) { this.drawWalls(); this.h.changed() }
    return hits.length
  }

  /** A zombie died here (piles give way). */
  killed(d: Dead): void { killedAt(this.siege, d.x, d.z) }

  /** Debug (?debug, J): jump to just before the next swarm. Returns the new clock. */
  skipToNext(clock: number): number {
    const s = this.cal.find((x) => !this.done.has(x.index))
    return s ? Math.max(clock, (s.at - 0.4) * CLOCK.realSecPerGameHour) : clock
  }

  private stepBunks(dt: number, night: boolean, playing: string): void {
    const placed = this.h.save.placed.filter((p) => p.id === 'bunkhouse' && p.done)
    this.bunks = placed.map((p) => this.bunks.find((b) => b.placed === p) ?? { placed: p, doorSec: 0, turned: 0 })
    const c = this.h.save.colony
    const sleepers = sleepersPer(this.bunks, c.people.filter((p) => p.name !== playing).length)
    this.alarm.visible = false
    this.bunks.forEach((b, i) => {
      const fresh = bunkStep(b, this.h.dead, dt, night, sleepers[i])
      if (b.doorSec > 0) { const d = doorOf(b.placed); this.alarm.position.set(d.x, 0.05, d.z); this.alarm.visible = Math.floor(b.doorSec * 3) % 2 === 0 }
      for (let k = 0; k < fresh; k++) {
        const who = c.people.filter((p) => p.name !== playing && p.name !== 'You')
        if (!who.length) break
        const v = who[Math.floor(this.h.rnd() * who.length)]
        c.people = c.people.filter((p) => p !== v)
        c.dead.push({ name: v.name, cause: 'turned in the Bunkhouse', day: c.day })
        const d = doorOf(b.placed)
        const z = makeDead('walker', d.x, d.z - 1, this.h.rnd)
        z.mind = 'hunt'; z.aware = 10
        this.h.dead.push(z)
        this.h.say(`${v.name} turned in the Bunkhouse! Get that thing off the door!`)
      }
    })
  }

  // ---- Plan mode: tap a wall piece to upgrade or repair it ----
  private picked: WallSeg | null = null

  /** A tap at (x, z) in Plan mode: the wall piece there (within 1 m), described; null if none. */
  tapWall(x: number, z: number): string | null {
    let best: WallSeg | null = null, bd = 1
    for (const s of this.siege.segs) { const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); if (d < bd) { bd = d; best = s } }
    this.picked = best
    if (!best) return null
    return this.describe(best)
  }

  private describe(s: WallSeg): string {
    const name = s.tier === 'gate' ? 'Gate' : WALLS.tiers[s.tier].name
    const up = nextTier(s)
    const state = s.hp <= 0 ? 'broken' : `${Math.round((s.hp / s.max) * 100)}%`
    return `${name} (${state})${s.light ? ', floodlit' : ''}. ${up ? `Upgrade to ${WALLS.tiers[up].name}: ${WALLS.tiers[up].materials} M. ` : ''}${s.hp < s.max ? `Repair: ${repairCost(s)} M. ` : ''}${s.light ? '' : `Light: ${WALLS.floodlight.materials} M.`}`
  }

  /** Upgrade or repair the picked piece, or put a floodlight on it (C13). */
  wallAct(a: 'upgrade' | 'repair' | 'light'): string {
    const s = this.picked
    if (!s) return 'Tap a wall piece first.'
    if (a === 'light') {
      if (s.light) return `It already has a floodlight. ${this.describe(s)}`
      const m = WALLS.floodlight.materials, stock = this.h.save.colony.stock
      if (stock.materials < m) return `Can't: a floodlight needs ${m} materials.`
      stock.materials -= m; s.light = true; this.h.changed()
      return `Floodlight up${this.h.save.colony.power ? '' : ' (dark until you have power: build a Generator)'}. ${this.describe(s)}`
    }
    const stock = this.h.save.colony.stock
    const unlock = { buildings: this.h.save.placed.filter((p) => p.done).map((p) => p.id as string), research: this.h.save.research.done as string[] }
    const r = a === 'upgrade' ? upgradeWall(s, stock, unlock) : repairWall(s, stock)
    if (!r.ok) return `Can't: ${r.why}. ${this.describe(s)}`
    this.drawWalls(); this.h.changed()
    return `Done. ${this.describe(s)}`
  }
}

function sideName(s: { nx: number; nz: number }, side?: Side): string {
  const k = side ?? (s.nz < 0 ? 'N' : s.nz > 0 ? 'S' : s.nx > 0 ? 'E' : 'W')
  return ({ N: 'north', E: 'east', S: 'south', W: 'west' } as const)[k]
}
