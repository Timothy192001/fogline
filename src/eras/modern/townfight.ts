// Genre C11: fighting and territory in Ridgeway. Owns the dead (deadsim.ts + deadui.ts), the Blight Nests, your gun,
// melee and health, and the blocks you claim as outposts (outposts.ts). Shots go from the camera through the middle
// of the screen (third-person aim) and stop at walls; noise brings the dead and warms the heat map.
import * as THREE from 'three'
import type { Controls } from '../../engine/input.ts'
import type { FpsPlayer } from '../../engine/fps.ts'
import type { Tracker } from '../../genre/track.ts'
import type { HeatMap, HeatRoll } from '../../genre/heat.ts'
import type { CrowdTier } from '../../genre/crowdrules.ts'
import { modernGun, modernMelee, type ModernGunId, type ModernMeleeId } from './arms.ts'
import { FIGHT, newGunner, trigger, startReload, tickGunner, shotDamage, swing, blowLands, roundsLeft, newHealth, stepHealth, type Gunner, type Health } from './fight.ts'
import { populate, stepDead, hear, rayDead, rayBoxes, meleeDead, hurtDead, stepClear, makeDead, goTo, alive, PLAYER_HP, type Dead, type Rect2 } from './deadsim.ts'
import { DeadView, NestView } from './deadui.ts'
import { OUTPOST, NESTS, BLOCK_IDS, canClaim, hurtNest, nestKilled, maxOutposts, type BlockId, type Nest, type ClaimCheck } from './outposts.ts'
import { BLOCKS, blockRect, blockedAt, openSpot, type Rect } from './ridgeway.ts'
import { walkerSpeedMul } from './night.ts'
import type { Survivor } from './survivor.ts'
import type { Colony } from './colony.ts'

/** What the fight needs from the world. */
export interface FightHost {
  root: THREE.Object3D
  ui: HTMLElement
  renderer: THREE.WebGLRenderer
  tier: CrowdTier
  colony: Colony
  outposts: BlockId[]
  nests: Nest[]
  heat: HeatMap
  rnd: () => number
  say(line: string): void
  /** A zombie died (the swarm's piles give way). */
  onKill?(d: Dead): void
}

/** Tim: the outpost flag, the nest gas damage (per second inside the cloud), how many from a heat pack or scout. */
export const TERRITORY = { flagH: 4, lockerM: 4, gasDps: 10, scoutKind: 'screecher' as const }

const blockOf = (id: BlockId) => BLOCKS.find((b) => b.id === id)!
const rectOf = (id: BlockId): Rect => blockRect(blockOf(id))
const name = (id: BlockId) => blockOf(id).name

export class TownFight {
  readonly dead: Dead[]
  readonly view: DeadView
  readonly nests: NestView
  gun: ModernGunId = FIGHT.startGun as ModernGunId
  melee: ModernMeleeId = FIGHT.startMelee as ModernMeleeId
  readonly gunner: Gunner
  readonly health: Health = newHealth()
  readonly clear: Partial<Record<BlockId, number>> = {}
  kills = 0
  /** An extra HUD line (the night's Pursuit). */
  note = ''
  /** Seconds since you last fired or swung (the body faces the camera while this is short). */
  sinceAct = 99
  private flash: THREE.Mesh
  private flashT = 0
  private flags = new Map<BlockId, THREE.Group>()
  private hud: HTMLElement
  private hurtFx: HTMLElement
  private dot: HTMLElement
  private hitT = 0
  private readonly v = new THREE.Vector3()
  private readonly o = new THREE.Vector3()

  private readonly h: FightHost
  private readonly t: Tracker

  constructor(h: FightHost, t: Tracker) {
    this.h = h; this.t = t
    this.dead = populate(h.rnd, {
      blocks: BLOCK_IDS, nests: h.nests.filter((n) => !n.dead).map((n) => n.block), outposts: h.outposts,
      rect: rectOf, blocked: (x, z) => blockedAt(x, z, 0.6) || nearNest(h.nests, x, z),
    })
    this.view = new DeadView(t, h.root, h.tier)
    this.nests = new NestView(t, h.root)
    this.nests.sync(h.nests, (n) => openSpot(blockOf(n.block)))
    this.gunner = newGunner(modernGun(this.gun))
    this.flash = new THREE.Mesh(t.track(new THREE.SphereGeometry(0.09, 8, 6)), t.track(new THREE.MeshBasicMaterial({ color: 0xffd890 })))
    this.flash.visible = false
    h.root.add(this.flash)
    for (const b of h.outposts) this.plantFlag(b)
    // the readout (health, gun), the hurt flash and the aim dot
    this.hud = t.track(document.createElement('div'))
    this.hud.className = 'genre-fight'
    this.hud.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));top:max(112px,calc(env(safe-area-inset-top) + 104px));color:#efe6d0;font:12px system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none;z-index:4;line-height:1.5'
    this.hurtFx = t.track(document.createElement('div'))
    this.hurtFx.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0;background:radial-gradient(ellipse at center,transparent 55%,rgba(150,0,0,.65))'
    this.dot = t.track(document.createElement('div'))
    this.dot.style.cssText = 'position:fixed;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#f4ecd8;box-shadow:0 0 2px #000;pointer-events:none;z-index:3;opacity:.85'
    h.ui.append(this.hud, this.hurtFx, this.dot)
  }

  load(): Promise<void> { return this.view.load(this.h.renderer) }

  get gunDef() { return modernGun(this.gun) }

  /** One frame. `live`: you are playing (not in a menu, Plan mode or the roster). Returns true when you went down. */
  update(dt: number, c: Controls, o: { live: boolean; player: FpsPlayer; cam: THREE.Camera; boxes: readonly (Rect2 & { top: number })[]; night: boolean; survivor: Survivor; lit?: (x: number, z: number) => boolean }): boolean {
    const p = o.player, px = p.pos.x, pz = p.pos.z
    const def = this.gunDef
    // the dead move and swing
    const hits = stepDead(this.dead, dt, { px, pz, visible: o.live, night: o.night, speedMul: walkerSpeedMul(o.night), boxes: o.boxes, rnd: this.h.rnd, lit: o.lit })
    let dmg = 0
    for (const x of hits) dmg += x.damage
    if (this.nests.update(dt, px, pz) && o.live) dmg += TERRITORY.gasDps * dt
    // your gun and fists
    this.sinceAct += dt
    const loaded = tickGunner(this.gunner, def, dt, this.h.colony.stock)
    if (loaded) this.h.say(`${def.name} loaded`)
    if (o.live) {
      if (c.reload && !startReload(this.gunner, def, this.h.colony.stock.ammo) && this.gunner.mag < def.mag) this.h.say('No ammo left in the colony')
      const f = trigger(this.gunner, def, c.fire, c.firePressed)
      if (f.shot) this.shoot(o.cam, o.survivor, o.boxes, px, pz)
      if (f.empty) { if (!startReload(this.gunner, def, this.h.colony.stock.ammo)) this.h.say('Out of ammo: use melee (or bring some home)') }
      if (c.melee && swing(this.gunner, modernMelee(this.melee))) { o.survivor.act('Melee_Hook', 0.5, 1.3); this.sinceAct = 0 }
      if (blowLands(this.gunner, dt)) this.blow(px, pz, o.survivor.heading)
    }
    o.survivor.face = o.live && (this.sinceAct < 0.9 || c.aim) ? Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)) : null
    // the flash and the hurt
    this.flashT -= dt
    this.flash.visible = this.flashT > 0
    const down = stepHealth(this.health, dt, dmg)
    if (dmg > 0) this.hitT = 0.5
    this.hitT = Math.max(0, this.hitT - dt)
    this.hurtFx.style.opacity = String(Math.max(this.hitT * 1.6, this.health.hp < 35 ? 0.35 : 0))
    // the blocks clear as their dead fall
    stepClear(this.clear, this.dead, dt, BLOCK_IDS, rectOf)
    this.view.update(dt, this.dead, px, pz, o.cam)
    const hp = Math.round(this.health.hp), bars = Math.round(hp / 10)
    this.hud.textContent = `Health ${'▮'.repeat(bars)}${'▯'.repeat(10 - bars)}\n${def.name} ${this.gunner.reloadT > 0 ? 'reloading' : `${this.gunner.mag}/${def.mag}`} · ${roundsLeft(this.gunner, this.h.colony.stock.ammo)} spare${this.note ? `\n${this.note}` : ''}`
    this.hud.style.whiteSpace = 'pre'
    this.dot.style.display = o.live ? '' : 'none'
    this.hud.style.display = o.live || !this.h.ui.querySelector('.genre-plan:not([hidden])') ? '' : 'none'
    return down && o.live
  }

  private shoot(cam: THREE.Camera, sv: Survivor, boxes: readonly (Rect2 & { top: number })[], px: number, pz: number): void {
    const def = this.gunDef
    this.sinceAct = 0
    cam.getWorldPosition(this.o)
    cam.getWorldDirection(this.v)
    sv.hand(this.flash.position).addScaledVector(this.v, 0.35)
    this.flashT = 0.05
    const range = Math.min(def.range, FIGHT.maxRange)
    const wall = rayBoxes(this.o, this.v, boxes, range)
    const pellets = def.pellets ?? 1
    const spread = (def.hipSpread * Math.PI) / 180
    for (let i = 0; i < pellets; i++) {
      const v = this.v.clone()
      if (pellets > 1 || spread > 0) { v.x += (this.h.rnd() - 0.5) * spread; v.y += (this.h.rnd() - 0.5) * spread; v.z += (this.h.rnd() - 0.5) * spread; v.normalize() }
      const hit = rayDead(this.dead, this.o, v, wall)
      const nest = this.nests.hit(this.o, v, wall)
      if (nest && (!hit || nest.t < hit.t)) { this.hurtNest(nest.m.nest, shotDamage(def, 'body', nest.t), nest.m.x, nest.m.z); continue }
      if (!hit) continue
      if (hurtDead(hit.d, shotDamage(def, hit.part, hit.t))) this.killed(hit.d)
      else this.view.flinch(hit.d)
    }
    // the noise: the dead within earshot come; the heat map warms
    const [radius, loud] = def.noise ?? [60, 0.5]
    hear(this.dead, px, pz, radius * loud)
    this.h.heat.event(def.ammo === 'shell' ? 'shotgun' : def.ammo === 'pistol' ? 'pistol' : 'rifle', px, pz)
  }

  private blow(px: number, pz: number, heading: number): void {
    const m = modernMelee(this.melee)
    for (const d of meleeDead(this.dead, px, pz, heading, m.reach, m.cone * 2, m.hits)) {
      if (hurtDead(d, m.damage.torso)) this.killed(d)
      else { this.view.flinch(d); d.x += Math.sin(heading) * m.knock; d.z += Math.cos(heading) * m.knock }
    }
    for (const nm of this.nests.list) if (!nm.nest.dead && Math.hypot(nm.x - px, nm.z - pz) < m.reach + 1.8) this.hurtNest(nm.nest, m.damage.torso, nm.x, nm.z)
  }

  private killed(d: Dead): void { this.kills++; this.h.onKill?.(d) }

  private hurtNest(n: Nest, dmg: number, x: number, z: number): void {
    const r = hurtNest(n, dmg)
    const m = this.nests.list.find((q) => q.nest === n)!
    for (let i = 0; i < r.bursts; i++) {
      this.nests.burst(m, NESTS.burstGasM)
      for (let k = 0; k < NESTS.burstCall; k++) {
        const a = this.h.rnd() * Math.PI * 2, d = makeDead('walker', x + Math.sin(a) * 14, z + Math.cos(a) * 14, this.h.rnd)
        d.mind = 'hunt'; d.aware = 10; d.block = n.block
        this.dead.push(d)
      }
      this.h.say(`The ${name(n.block)} nest bursts and calls the dead!`)
    }
    if (r.died) {
      nestKilled(this.h.nests)
      this.nests.sync(this.h.nests, (q) => openSpot(blockOf(q.block)))
      const left = this.h.nests.filter((q) => !q.dead).length
      this.h.say(`The ${name(n.block)} nest is dead.${left ? ` ${left} left; they grow stronger.` : ' The last one: the open streets go quiet at night.'}`)
    }
  }

  /** Night falls: each living nest sends NESTS.walkersPerNight walkers at the Holdfast. */
  nightfall(goal: { x: number; z: number }): number {
    let n = 0
    for (const nest of this.h.nests) {
      if (nest.dead) continue
      const s = openSpot(blockOf(nest.block))
      for (let i = 0; i < NESTS.walkersPerNight; i++) {
        const a = this.h.rnd() * Math.PI * 2, d = makeDead('walker', s.x + Math.sin(a) * 3, s.z + Math.cos(a) * 3, this.h.rnd)
        goTo(d, goal.x + (this.h.rnd() - 0.5) * 8, goal.z + (this.h.rnd() - 0.5) * 8)
        this.dead.push(d); n++
      }
    }
    if (n) this.h.say(`Night. The nests send ${n} of the dead toward the Holdfast.`)
    return n
  }

  /** The heat map sent something (a scout or a pack) toward a hot cell. */
  heatRoll(r: HeatRoll): void {
    const n = r.kind === 'scout' ? 1 : r.size
    const a0 = this.h.rnd() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const a = a0 + (this.h.rnd() - 0.5) * 0.6, dist = 60 + this.h.rnd() * 25
      const x = clampMap(r.x + Math.sin(a) * dist), z = clampMap(r.z + Math.cos(a) * dist)
      if (this.nearOutpost(x, z)) continue
      const d = makeDead(r.kind === 'scout' ? TERRITORY.scoutKind : 'walker', x, z, this.h.rnd)
      d.mind = 'hunt'; d.aware = 0.01; d.tx = r.x; d.tz = r.z
      this.dead.push(d)
    }
    if (r.kind === 'pack') this.h.say('Something heard all that noise. A pack is coming.')
  }

  /** No dead spawn within an outpost's radius. */
  nearOutpost(x: number, z: number): boolean {
    return this.h.outposts.some((b) => { const s = openSpot(blockOf(b)); return Math.hypot(s.x - x, s.z - z) < OUTPOST.noSpawnM })
  }

  /** The block you stand in, if it could become an outpost, and whether it can now. */
  claimHere(x: number, z: number): { block: BlockId; check: ClaimCheck; left: number } | null {
    const b = BLOCKS.find((q) => { const r = blockRect(q); return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 })
    if (!b || !(BLOCK_IDS as string[]).includes(b.id)) return null
    const id = b.id as BlockId
    if (this.h.outposts.includes(id)) return null
    const r = rectOf(id)
    const left = this.dead.filter((d) => alive(d) && d.x > r.x0 && d.x < r.x1 && d.z > r.z0 && d.z < r.z1).length
    const check = canClaim(id, { clearFor: this.clear[id] ?? 0, materials: this.h.colony.stock.materials, outposts: this.h.outposts, survivors: this.h.colony.people.length, nests: this.h.nests })
    return { block: id, check, left }
  }

  claim(id: BlockId): boolean {
    const c = this.claimHere(...spotXZ(id))
    if (!c || !c.check.ok) return false
    this.h.colony.stock.materials -= OUTPOST.cost
    this.h.outposts.push(id)
    this.plantFlag(id)
    this.h.say(`${name(id)} is an outpost (${this.h.outposts.length}/${maxOutposts(this.h.colony.people.length)}). Its locker takes what you carry.`)
    return true
  }

  /** The lockers of your outposts (drop-off points), as rectangles. */
  lockers(): Rect[] {
    const L = TERRITORY.lockerM
    return this.h.outposts.map((b) => { const s = openSpot(blockOf(b)); return { x0: s.x - L, x1: s.x + L, z0: s.z - L, z1: s.z + L } })
  }

  /** The areas you may build in (Plan mode): the yard plus each outpost's block. */
  outpostAreas(): Rect[] { return this.h.outposts.map(rectOf) }

  private plantFlag(id: BlockId): void {
    if (this.flags.has(id)) return
    const s = openSpot(blockOf(id))
    const g = new THREE.Group()
    const pole = new THREE.Mesh(this.t.track(new THREE.CylinderGeometry(0.05, 0.06, TERRITORY.flagH, 6)), this.t.track(new THREE.MeshStandardMaterial({ color: 0x9a9a90, metalness: 0.5, roughness: 0.5 })))
    pole.position.y = TERRITORY.flagH / 2
    const cloth = new THREE.Mesh(this.t.track(new THREE.PlaneGeometry(1.4, 0.9)), this.t.track(new THREE.MeshStandardMaterial({ color: 0xd0a030, side: THREE.DoubleSide, roughness: 0.9 })))
    cloth.position.set(0.72, TERRITORY.flagH - 0.5, 0)
    const locker = new THREE.Mesh(this.t.track(new THREE.BoxGeometry(0.9, 1.8, 0.6)), this.t.track(new THREE.MeshStandardMaterial({ color: 0x5a6a5a, roughness: 0.7 })))
    locker.position.set(-1.2, 0.9, 0)
    g.add(pole, cloth, locker)
    g.position.set(s.x, 0, s.z)
    this.h.root.add(g)
    this.t.later(() => g.removeFromParent())
    this.flags.set(id, g)
  }

  /** You went down: the dead near you lose you. */
  reset(): void {
    this.health.hp = PLAYER_HP.max; this.health.since = 99
    for (const d of this.dead) if (d.mind === 'hunt') { d.mind = d.block ? 'idle' : 'swarm'; d.aware = 0 }
  }

  get living(): number { return this.dead.filter(alive).length }
}

const clampMap = (v: number) => Math.max(-78, Math.min(78, v))
const spotXZ = (id: BlockId): [number, number] => { const r = blockRect(BLOCKS.find((b) => b.id === id)!); return [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2] }
function nearNest(nests: readonly Nest[], x: number, z: number): boolean {
  return nests.some((n) => { const s = openSpot(BLOCKS.find((b) => b.id === n.block)!); return Math.hypot(s.x - x, s.z - z) < 3 })
}
