// Genre C11: fighting and territory in Ridgeway. Owns the dead (deadsim.ts + deadui.ts), the Blight Nests, your gun,
// melee and health, and the blocks you claim as outposts (outposts.ts). Shots go from the camera through the middle
// of the screen (third-person aim) and stop at walls; noise brings the dead and warms the heat map.
import * as THREE from 'three'
import type { Controls } from '../../engine/input.ts'
import type { FpsPlayer } from '../../engine/fps.ts'
import type { Tracker } from '../../genre/track.ts'
import type { HeatMap, HeatRoll } from '../../genre/heat.ts'
import type { CrowdTier } from '../../genre/crowdrules.ts'
import { modernGun, modernMelee, MODERN_THROWN, MODERN_GUNS, lurePulls, molotovBurn, type ModernGunId, type ModernThrownId } from './arms.ts'
import { FlameScene } from '../../game/flame.ts'
import { FLAME, inCone, Burns } from '../../game/rules/flame.ts'
import { nextGun, pickThrown, fireWear, launch, fly, blast, type Kit, type Flying } from './kit.ts'
import type { SoundEvent } from './sounds.ts'
import { KIND_MIX, SPECIAL, pickKind, screechStep, hitShare, grab } from './specials.ts'
import { WORKSHOP } from '../../game/rules/workshop.ts'
import { TURRET, newTurret, turretStep, type Turret } from './turrets.ts'
import type { DeadId } from './dead.ts'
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
  /** C14: what you carry (guns, melee, thrown things, knives). */
  kit: Kit
  /** C15: the finished auto-turrets (centre of each) and whether the colony has power. */
  turrets?(): { x: number; z: number }[]
  powered?(): boolean
  /** C14: a Bloater burst at (x, z): the walls near it take damage (the swarm's walls). */
  blast?(x: number, z: number): number
  /** C17: tonight's omens (gun jams, the dead's speed); all 1 without. */
  omens?(): { jamMul: number; zombieSpeedMul: number }
  /** G1: a sound by its sounds.ts event name; at (x, z), or flat (your own gun) without. */
  sound?(name: SoundEvent, x?: number, z?: number): void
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
  /** Rounds left in each gun you are not holding. */
  private mags: Partial<Record<ModernGunId, number>> = {}
  thrown: ModernThrownId = 'lure'
  private flying: { f: Flying; mesh: THREE.Mesh }[] = []
  private fires: { x: number; z: number; t: number; mesh: THREE.Mesh }[] = []
  private lures: { x: number; z: number; t: number; next: number; mesh: THREE.Mesh }[] = []
  private booms: { mesh: THREE.Mesh; t: number }[] = []
  private screamT = new Map<number, { t: number }>()
  private guns = new Map<string, { t: Turret; g: THREE.Group; barrel: THREE.Object3D; flashT: number }>()
  private stunT = 0
  private throwHold = 0
  private picked = false
  private throwGeo: THREE.BufferGeometry
  private throwMat: Record<ModernThrownId, THREE.Material>
  private fireGeo: THREE.BufferGeometry
  private fireMat: THREE.MeshBasicMaterial
  private boomMat: THREE.MeshBasicMaterial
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
  /** The flamethrower: its fire in the world, who is burning, and when its hiss last sounded. */
  private flameFx: FlameScene
  private burns = new Burns<Dead>()
  private hissT = 0
  private readonly from = new THREE.Vector3()

  private readonly h: FightHost
  private readonly t: Tracker

  constructor(h: FightHost, t: Tracker) {
    this.h = h; this.t = t
    this.dead = populate(h.rnd, {
      pick: (r) => pickKind(KIND_MIX.town, r),
      blocks: BLOCK_IDS, nests: h.nests.filter((n) => !n.dead).map((n) => n.block), outposts: h.outposts,
      rect: rectOf, blocked: (x, z) => blockedAt(x, z, 0.6) || nearNest(h.nests, x, z),
    })
    this.view = new DeadView(t, h.root, h.tier)
    this.nests = new NestView(t, h.root)
    this.nests.sync(h.nests, (n) => openSpot(blockOf(n.block)))
    this.gun = h.kit.guns[0] ?? 'pistol'
    this.thrown = pickThrown(h.kit, this.thrown)
    this.gunner = newGunner(modernGun(this.gun))
    this.throwGeo = t.track(new THREE.SphereGeometry(0.07, 8, 6))
    const tm = (c: number) => t.track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }))
    this.throwMat = { pipebomb: tm(0x6a6a66), molotov: tm(0x5a8a40), lure: tm(0xd8c040) }
    this.fireGeo = t.track(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2))
    this.fireMat = t.track(new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.55, depthWrite: false }))
    this.boomMat = t.track(new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.8, depthWrite: false }))
    this.flash = new THREE.Mesh(t.track(new THREE.SphereGeometry(0.09, 8, 6)), t.track(new THREE.MeshBasicMaterial({ color: 0xffd890 })))
    this.flash.visible = false
    h.root.add(this.flash)
    this.flameFx = new FlameScene(h.root)
    t.track({ dispose: () => this.flameFx.dispose() })
    for (const b of h.outposts) this.plantFlag(b)
    // the readout (health, gun), the hurt flash and the aim dot
    this.hud = t.track(document.createElement('div'))
    this.hud.className = 'genre-fight'
    this.hud.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));top:max(112px,calc(env(safe-area-inset-top) + 104px));color:#efe6d0;font:12px system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none;z-index:4;line-height:1.5'
    this.hurtFx = t.track(document.createElement('div'))
    this.hurtFx.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0;background:radial-gradient(ellipse at center,transparent 55%,rgba(150,0,0,.65))'
    this.dot = t.track(document.createElement('div'))
    // night look: a thin open cross, four short ticks round a gap (the mood reference's sight), not a dot
    this.dot.style.cssText = 'position:fixed;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:3;opacity:.9'
    const tick = 'position:absolute;background:#f4ecd8;box-shadow:0 0 2px rgba(0,0,0,.8)'
    this.dot.innerHTML = [[-1, -12, 2, 7], [-1, 5, 2, 7], [-12, -1, 7, 2], [5, -1, 7, 2]].map(([x, y, w, h]) => `<i style="${tick};left:${x}px;top:${y}px;width:${w}px;height:${h}px"></i>`).join('')
    h.ui.append(this.hud, this.hurtFx, this.dot)
  }

  load(): Promise<void> { return this.view.load(this.h.renderer) }

  get gunDef() { return modernGun(this.gun) }

  /** One frame. `live`: you are playing (not in a menu, Plan mode or the roster). Returns true when you went down. */
  update(dt: number, c: Controls, o: { live: boolean; player: FpsPlayer; cam: THREE.Camera; boxes: readonly (Rect2 & { top: number })[]; night: boolean; survivor: Survivor; lit?: (x: number, z: number) => boolean }): boolean {
    const p = o.player, px = p.pos.x, pz = p.pos.z
    const def = this.gunDef
    // the dead move and swing
    const hits = stepDead(this.dead, dt, { px, pz, visible: o.live, night: o.night, speedMul: walkerSpeedMul(o.night) * (this.h.omens?.().zombieSpeedMul ?? 1), boxes: o.boxes, rnd: this.h.rnd, lit: o.lit })
    let dmg = 0
    if (hits.length && o.live) this.h.sound?.('bite', px, pz)
    for (const x of hits) {
      if (x.kind !== 'listener') { dmg += x.damage; continue }
      // a Listener's grab: a knife saves you once (and kills it); without one it is the end
      const g = grab(this.h.kit.knives)
      this.h.kit.knives = g.knives
      dmg += g.damage
      const d = this.dead.find((q) => q.uid === x.uid)
      if (g.killsIt && d && hurtDead(d, 99999)) { this.killed(d); this.h.say('A Listener grabbed you. Your knife saved you (it broke).') }
      else if (!g.killsIt) this.h.say('A Listener grabbed you, and you had no knife.')
    }
    if (this.nests.update(dt, px, pz) && o.live) dmg += TERRITORY.gasDps * dt
    dmg += this.specials(dt, px, pz, o.live)
    // the flamethrower's fire: burning dead burn down (and light those they touch)
    this.hissT -= dt
    if (this.burns.left.size) {
      for (const [d, b] of this.burns.update(dt, (q) => (alive(q) ? q : null), this.dead)) if (alive(d) && hurtDead(d, b)) this.killed(d)
    }
    const lit: THREE.Vector3[] = []
    for (const d of this.burns.left.keys()) if (alive(d)) lit.push(new THREE.Vector3(d.x, 0.3 * d.scale, d.z))
    o.cam.getWorldPosition(this.o)
    this.flameFx.update(dt, lit, this.o)
    // your gun and fists
    this.sinceAct += dt
    const loaded = tickGunner(this.gunner, def, dt, this.h.colony.stock)
    if (loaded) this.h.say(`${def.name} loaded`)
    if (o.live) {
      if (c.reload && !startReload(this.gunner, def, this.h.colony.stock.ammo) && this.gunner.mag < def.mag) this.h.say('No ammo left in the colony')
      if (c.swap && this.h.kit.guns.length > 1) this.swapTo(nextGun(this.h.kit, this.gun))
      // the throw button: a tap throws, a hold picks the next thing to throw (pipe bomb / molotov / lure)
      if (c.grenadeHeld) {
        this.throwHold += dt
        if (this.throwHold >= THROW_PICK_SEC && !this.picked) { this.picked = true; this.pickNext() }
      } else if (this.throwHold > 0) {
        if (!this.picked) this.throwOne(o.cam, o.survivor)
        this.throwHold = 0; this.picked = false
      }
      if (this.stunT > 0) this.gunner.cool = Math.max(this.gunner.cool, this.stunT)
      const f = trigger(this.gunner, def, c.fire, c.firePressed)
      if (f.shot && fireWear(this.h.kit, this.gun, this.h.rnd() / (this.h.omens?.().jamMul ?? 1))) { this.gunner.cool = WORKSHOP.clearSec; this.h.say(`${def.name} jammed: clearing it`); this.h.sound?.('jam') }
      else if (f.shot) this.shoot(o.cam, o.survivor, o.boxes, px, pz)
      if (f.empty) { if (startReload(this.gunner, def, this.h.colony.stock.ammo)) this.h.sound?.('reload'); else this.h.say('Out of ammo: use melee (or bring some home)') }
      if (c.melee && swing(this.gunner, modernMelee(this.h.kit.melee))) { o.survivor.act('Melee_Hook', 0.5, 1.3); this.sinceAct = 0; this.h.sound?.('swing') }
      if (blowLands(this.gunner, dt)) this.blow(px, pz, o.survivor.heading)
    }
    o.survivor.gunId = this.gun // Realism stage 15 (A6): the gun in the survivor's hands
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
    const k = this.h.kit, cond = Math.round((k.cond[this.gun] ?? 1) * 100)
    const th = k.thrown[this.thrown] > 0 ? ` · ${MODERN_THROWN[this.thrown].name} ×${k.thrown[this.thrown]}` : ''
    this.hud.textContent = `Health ${'▮'.repeat(bars)}${'▯'.repeat(10 - bars)}\n${def.name} ${this.gunner.reloadT > 0 ? 'reloading' : `${this.gunner.mag}/${def.mag}`} · ${roundsLeft(this.gunner, this.h.colony.stock.ammo)} spare${cond < 100 ? ` · ${cond}%` : ''}\n${modernMelee(k.melee).name}${th}${k.knives ? ` · knife ×${k.knives}` : ''}${this.stunT > 0 ? '\nStunned!' : ''}${this.note ? `\n${this.note}` : ''}`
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
    if (def.feed === 'fuel') { this.flame(sv, boxes, px, pz); return }
    sv.hand(this.flash.position).addScaledVector(this.v, 0.35)
    this.flashT = 0.05
    this.h.sound?.('gun')
    const range = Math.min(def.range, FIGHT.maxRange)
    const wall = rayBoxes(this.o, this.v, boxes, range)
    const pellets = def.pellets ?? 1
    const spread = (def.hipSpread * Math.PI) / 180
    // the heavy guns' rounds go through: up to `pen` bodies in a line (only guns that say so in MODERN_GUNS)
    const pen = Math.max(1, MODERN_GUNS[this.gun].over.pen ?? 1)
    for (let i = 0; i < pellets; i++) {
      const v = this.v.clone()
      if (pellets > 1 || spread > 0) { v.x += (this.h.rnd() - 0.5) * spread; v.y += (this.h.rnd() - 0.5) * spread; v.z += (this.h.rnd() - 0.5) * spread; v.normalize() }
      const at = this.o.clone()
      let left = wall, gone = 0
      for (let k = 0; k < pen && left > 0; k++) {
        const hit = rayDead(this.dead, at, v, left)
        if (k === 0) {
          const nest = this.nests.hit(this.o, v, wall)
          if (nest && (!hit || nest.t < hit.t)) { this.hurtNest(nest.m.nest, shotDamage(def, 'body', nest.t), nest.m.x, nest.m.z); break }
        }
        if (!hit) break
        const share = hitShare(hit.d.kind, hit.d.heading, at.x, at.z, hit.d.x, hit.d.z, hit.part)
        if (i === 0 && k === 0) this.h.sound?.('hit', hit.d.x, hit.d.z)
        if (hurtDead(hit.d, shotDamage(def, hit.part, gone + hit.t) * share)) this.killed(hit.d)
        else this.view.flinch(hit.d)
        const step = hit.t + 0.9 // past this body
        at.addScaledVector(v, step); left -= step; gone += step
      }
    }
    // the noise: the dead within earshot come; the heat map warms
    const [radius, loud] = def.noise ?? [60, 0.5]
    hear(this.dead, px, pz, radius * loud)
    this.h.heat.event(def.ammo === 'shell' ? 'shotgun' : def.ammo === 'pistol' ? 'pistol' : 'rifle', px, pz)
  }

  /** One puff of the flamethrower: fire from your hands along the aim; everything in the cone burns. */
  private flame(sv: Survivor, boxes: readonly (Rect2 & { top: number })[], px: number, pz: number): void {
    const def = this.gunDef
    const dir = this.v
    sv.hand(this.from).addScaledVector(dir, 0.5)
    this.flameFx.emit(this.from, dir)
    const reach = FLAME.range + 2 // a modern tank throws a little further
    const wall = rayBoxes(this.from, dir, boxes, reach)
    const p = { x: 0, y: 0, z: 0 }
    for (const d of this.dead) {
      if (!alive(d)) continue
      p.x = d.x; p.y = 1.1 * d.scale; p.z = d.z
      const t = inCone(this.from, dir, p, Math.min(reach, wall + 0.5), FLAME.cone + 4)
      if (t < 0) continue
      this.burns.ignite(d)
      if (hurtDead(d, FLAME.dps * 1.6 * def.interval)) this.killed(d)
    }
    for (const nm of this.nests.list) if (!nm.nest.dead && inCone(this.from, dir, { x: nm.x, y: 1, z: nm.z }, reach + 1.5, FLAME.cone + 8) >= 0) this.hurtNest(nm.nest, FLAME.dps * 2 * def.interval, nm.x, nm.z)
    if (this.hissT <= 0) {
      this.hissT = 0.3
      this.h.sound?.('gun')
      const [radius, loud] = def.noise ?? [60, 0.6]
      hear(this.dead, px, pz, radius * loud)
      this.h.heat.event('rifle', px, pz)
    }
  }

  private blow(px: number, pz: number, heading: number): void {
    const m = modernMelee(this.h.kit.melee)
    for (const d of meleeDead(this.dead, px, pz, heading, m.reach, m.cone * 2, m.hits)) {
      this.h.sound?.('meleeHit', d.x, d.z)
      if (hurtDead(d, m.damage.torso * hitShare(d.kind, d.heading, px, pz, d.x, d.z, 'body'))) this.killed(d)
      else { this.view.flinch(d); d.x += Math.sin(heading) * m.knock; d.z += Math.cos(heading) * m.knock }
    }
    for (const nm of this.nests.list) if (!nm.nest.dead && Math.hypot(nm.x - px, nm.z - pz) < m.reach + 1.8) this.hurtNest(nm.nest, m.damage.torso, nm.x, nm.z)
  }

  private killed(d: Dead): void {
    this.kills++
    this.h.sound?.(d.kind === 'bloater' ? 'burst' : 'die', d.x, d.z)
    if (d.kind === 'bloater') {
      // it bursts: a cloud of gas, and the walls beside it take a beating
      this.nests.burst(d, SPECIAL.bloater.gasM)
      const walls = this.h.blast?.(d.x, d.z) ?? 0
      this.h.say(walls ? 'A Bloater burst against the wall!' : 'A Bloater burst. Stay out of the gas.')
    }
    this.h.onKill?.(d)
  }

  /** Hold another gun (its rounds are kept). */
  swapTo(id: ModernGunId): void {
    if (id === this.gun || !this.h.kit.guns.includes(id)) return
    this.mags[this.gun] = this.gunner.mag
    this.gun = id
    this.gunner.mag = this.mags[id] ?? modernGun(id).mag
    this.gunner.reloadT = 0; this.gunner.cool = 0.4
    this.h.say(modernGun(id).name)
  }

  /** Pick the next thing to throw that you have. */
  pickNext(): void {
    const k = this.h.kit, was = this.thrown
    this.thrown = pickThrown(k, this.thrown, true)
    this.h.say(k.thrown[this.thrown] > 0 ? `Throw: ${MODERN_THROWN[this.thrown].name} ×${k.thrown[this.thrown]}` : 'Nothing to throw: make some at the Workshop')
    void was
  }

  /** Throw the selected thing (a pipe bomb, a molotov or a noise lure) from your hand along the aim. */
  private throwOne(cam: THREE.Camera, sv: Survivor): void {
    const k = this.h.kit
    this.thrown = pickThrown(k, this.thrown)
    if (k.thrown[this.thrown] <= 0) { this.h.say('Nothing to throw: make some at the Workshop'); return }
    k.thrown[this.thrown]--
    cam.getWorldDirection(this.v)
    const hand = sv.hand(new THREE.Vector3())
    const f = launch(this.thrown, hand, this.v)
    const mesh = new THREE.Mesh(this.throwGeo, this.throwMat[this.thrown])
    mesh.position.copy(hand)
    this.h.root.add(mesh)
    this.flying.push({ f, mesh })
    sv.act('Punch_Cross', 0.4, 1.2); this.sinceAct = 0
    this.h.sound?.('throw')
    this.thrown = pickThrown(k, this.thrown)
  }

  /** The specials and the thrown things, one frame. Returns the damage to you. */
  private specials(dt: number, px: number, pz: number, live: boolean): number {
    let dmg = 0
    this.stunT = Math.max(0, this.stunT - dt)
    // Screechers scream: a short stun, and every dead within earshot comes to look
    for (const d of this.dead) {
      if (d.kind !== 'screecher' || !alive(d)) continue
      let tm = this.screamT.get(d.uid)
      if (!tm) { tm = { t: SPECIAL.screech.everySec * 0.4 }; this.screamT.set(d.uid, tm) }
      if (screechStep(tm, dt, d.mind === 'hunt' && live, Math.hypot(d.x - px, d.z - pz))) {
        this.stunT = SPECIAL.screech.stunSec
        hear(this.dead, d.x, d.z, SPECIAL.screech.callM)
        this.view.screams.set(d.uid, 1)
        d.swing = 0.9; d.cooldown = 1.2
        this.h.say('A Screecher screams!')
        this.h.sound?.('screech', d.x, d.z)
      }
    }
    // thrown things in the air
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const { f, mesh } = this.flying[i]
      const ev = fly(f, dt)
      mesh.position.set(f.x, f.y, f.z)
      if (ev === 'land' && f.id === 'molotov') {
        const m = new THREE.Mesh(this.fireGeo, this.fireMat); m.position.set(f.x, 0.04, f.z); m.scale.setScalar(MODERN_THROWN.molotov.fireRadius)
        this.h.root.add(m); this.fires.push({ x: f.x, z: f.z, t: 0, mesh: m })
        hear(this.dead, f.x, f.z, 15)
        this.h.sound?.('fire', f.x, f.z)
      }
      if (ev === 'land' && f.id === 'lure') { this.lures.push({ x: f.x, z: f.z, t: 0, next: 0, mesh }); this.flying.splice(i, 1); continue }
      if (ev === 'bang') {
        const g = MODERN_THROWN.pipebomb.grenade
        for (const d of this.dead) if (alive(d)) { const b = blast(Math.hypot(d.x - f.x, d.z - f.z)); if (b > 0 && hurtDead(d, b)) this.killed(d); else if (b > 0) this.view.flinch(d) }
        if (live) dmg += blast(Math.hypot(px - f.x, pz - f.z)) * 0.4
        hear(this.dead, f.x, f.z, 70)
        this.h.sound?.('boom', f.x, f.z)
        this.h.heat.event('shotgun', f.x, f.z)
        const b = new THREE.Mesh(this.throwGeo, this.boomMat); b.position.set(f.x, 0.6, f.z); this.h.root.add(b); this.booms.push({ mesh: b, t: 0 })
        void g
      }
      if ((ev === 'land' && f.id === 'molotov') || ev === 'bang') { mesh.removeFromParent(); this.flying.splice(i, 1) }
    }
    // fire burns whoever stands in it
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const fi = this.fires[i]
      fi.t += dt
      ;(fi.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55
      fi.mesh.scale.setScalar(MODERN_THROWN.molotov.fireRadius * (0.9 + 0.1 * Math.sin(fi.t * 13)))
      for (const d of this.dead) if (alive(d)) { const b = molotovBurn(Math.hypot(d.x - fi.x, d.z - fi.z), fi.t) * dt; if (b > 0 && hurtDead(d, b)) this.killed(d) }
      if (live) dmg += molotovBurn(Math.hypot(px - fi.x, pz - fi.z), fi.t) * dt
      if (fi.t > MODERN_THROWN.molotov.fireSec) { fi.mesh.removeFromParent(); this.fires.splice(i, 1) }
    }
    // lures ring and draw the dead in
    for (let i = this.lures.length - 1; i >= 0; i--) {
      const l = this.lures[i]
      l.t += dt; l.next -= dt
      l.mesh.visible = Math.floor(l.t * 4) % 2 === 0
      if (l.next <= 0) {
        l.next = 1
        this.h.sound?.('lure', l.x, l.z)
        for (const d of this.dead) if (alive(d) && d.kind !== 'nightrunner' && lurePulls(l, d, l.t) && !(d.mind === 'hunt' && d.aware > 0)) { d.mind = 'hunt'; d.aware = 0.01; d.tx = l.x; d.tz = l.z }
      }
      if (l.t > MODERN_THROWN.lure.seconds) { l.mesh.removeFromParent(); this.lures.splice(i, 1) }
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i]; b.t += dt
      b.mesh.scale.setScalar(4 + b.t * 60); (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - b.t * 3)
      if (b.t > 0.3) { b.mesh.removeFromParent(); this.booms.splice(i, 1) }
    }
    this.boomMat.opacity = this.booms.length ? Math.max(0, 0.8 - this.booms[0].t * 3) : 0.8
    this.stepTurrets(dt)
    return dmg
  }

  /** C15: each finished, powered auto-turret shoots the nearest of the dead in range (ammo from the colony). */
  private stepTurrets(dt: number): void {
    const spots = this.h.turrets?.() ?? []
    const keys = new Set(spots.map((s) => `${s.x},${s.z}`))
    for (const [k, v] of this.guns) if (!keys.has(k)) { v.g.removeFromParent(); this.guns.delete(k) }
    if (!spots.length) return
    const powered = this.h.powered?.() ?? false
    const targets = this.dead.filter(alive)
    for (const s of spots) {
      const k = `${s.x},${s.z}`
      let v = this.guns.get(k)
      if (!v) {
        const g = new THREE.Group(), barrel = new THREE.Group()
        const mat = this.throwMat.pipebomb
        const head = new THREE.Mesh(this.throwGeo, mat); head.scale.setScalar(3)
        const tube = new THREE.Mesh(this.throwGeo, mat); tube.scale.set(0.8, 0.8, 9); tube.position.z = 0.55
        barrel.add(head, tube); barrel.position.y = TURRET_LOOK.y
        g.add(barrel); g.position.set(s.x, 0, s.z)
        this.h.root.add(g); this.t.later(() => g.removeFromParent())
        v = { t: newTurret(s.x, s.z), g, barrel, flashT: 0 }
        this.guns.set(k, v)
      }
      const uid = turretStep(v.t, dt, targets, this.h.colony.stock, powered)
      v.barrel.rotation.y = v.t.yaw
      if (uid === null) continue
      const d = targets.find((q) => q.uid === uid)!
      this.h.sound?.('turret', s.x, s.z)
      if (hurtDead(d, TURRET.damage)) this.killed(d); else this.view.flinch(d)
      hear(this.dead, s.x, s.z, TURRET_LOOK.noiseM)
    }
  }

  /** Debug (?debug, the number keys): one of each kind, 12 m in front of (x, z) facing `yaw` (camera yaw). */
  spawn(kind: DeadId, x: number, z: number, yaw: number): Dead {
    const d = makeDead(kind, x - Math.sin(yaw) * 12, z - Math.cos(yaw) * 12, this.h.rnd)
    d.heading = Math.atan2(x - d.x, z - d.z)
    this.dead.push(d)
    return d
  }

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

/** Tim: the turret's gun height on its block (m) and how far its shots are heard. */
export const TURRET_LOOK = { y: 3.25, noiseM: 30 }

/** Tim: hold the throw button this long (s) to pick the next thing to throw instead of throwing. */
export const THROW_PICK_SEC = 0.45

const clampMap = (v: number) => Math.max(-78, Math.min(78, v))
const spotXZ = (id: BlockId): [number, number] => { const r = blockRect(BLOCKS.find((b) => b.id === id)!); return [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2] }
function nearNest(nests: readonly Nest[], x: number, z: number): boolean {
  return nests.some((n) => { const s = openSpot(BLOCKS.find((b) => b.id === n.block)!); return Math.hypot(s.x - x, s.z - z) < 3 })
}
