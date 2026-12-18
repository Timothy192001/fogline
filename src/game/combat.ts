// Shooting: turns a trigger pull into a bullet. The bullet is an instant ray from the middle of the
// screen (with a little spread when not aiming) tested against every zombie's body parts, the
// trench walls / sandbags / props, and the ground. Then: hit marker, sound, dirt or blood puff.
// Also aim assist for phones and controllers.
import * as THREE from 'three'
import type { Mudborn } from './mudborn.ts'
import type { Audio } from '../engine/audio.ts'
import { settings } from '../engine/settings.ts'
import type { FpsPlayer } from '../engine/fps.ts'
import { ViewModel } from './viewmodel.ts'
import type { GunDef } from './guns.ts'
import { passDamage } from './rules/guns.ts'
import { blastDamage, type GrenadeDef } from './rules/grenades.ts'
import { Puffs } from './effects.ts'
import { Hud } from './hud.ts'
import { Impacts } from './impacts.ts' // Sound chat: bullet holes, splinters, sparks
import { BloodMarks, BLOODMARKS } from './bloodmarks.ts'
import { groundAt, type MapBuild } from './map.ts'
import type { Zombie } from './zombie.ts'
import { PART, type PartId } from './limbs.ts'
import { Gore } from './gore.ts'
import { bus, at as atOf, gunNoise } from './events.ts'

export interface ShotResult {
  zombie: Zombie | null
  part: PartId | null
  point: THREE.Vector3
  result: 'kill' | 'head' | 'hit' | 'world' | 'none'
}

const DEG = Math.PI / 180

const _bm = new THREE.Vector3()

export class Combat {
  /** Sharp Steel drop (Step 31): any hit kills. */
  sharp = false
  readonly vm: ViewModel
  readonly puffs: Puffs
  readonly hud: Hud
  readonly gore: Gore
  readonly impacts: Impacts
  /** Realism Stage 8: blood on walls, pools under the dead, drying (Gore: Full). */
  readonly blood: BloodMarks
  zombies: Zombie[] = []
  /** The Mudborn (Step 55), when it's up: bullets and blasts reach it too. */
  boss: Mudborn | null = null
  /** Stats for the game-over screen later. */
  stats = { shots: 0, hits: 0, kills: 0, headshots: 0, limbs: 0 }
  /** Called for every bullet, after it's resolved (gore hooks in here in Stage 5). */
  onShot: ((r: ShotResult, dir: THREE.Vector3, def: GunDef) => void) | null = null
  /** Massive Swarm's crowd (game/mass.ts): kill those along the shot (from o along dir, up to range, through `pen`);
   *  returns how many fell. */
  crowd: ((o: THREE.Vector3, dir: THREE.Vector3, range: number, pen: number) => { kills: number; heads: number }) | null = null
  /** The flamethrower's fire (Step 41): from the nozzle (world), along `dir`, for `dt` s. */
  onFlame: ((from: THREE.Vector3, dir: THREE.Vector3, dt: number) => void) | null = null
  /** The Storm Coil (Step 43): game.ts throws the arcs. */
  onCoil: ((from: THREE.Vector3, dir: THREE.Vector3) => void) | null = null
  private ray = new THREE.Raycaster()
  readonly walls: THREE.Object3D[]
  private snap: { yaw: number; pitch: number; t: number } | null = null
  private wasAiming = false
  private beltPulse = -1
  readonly muzzleLight = new THREE.PointLight(0xffb060, 0, 14, 1.6)
  /** Third person: the muzzle of the gun in the soldier's hands (world), instead of the view model's. */
  muzzleAt: ((out: THREE.Vector3) => THREE.Vector3 | null) | null = null // null back: first person (Characters)

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private audio: Audio,
    private player: FpsPlayer,
    map: MapBuild,
    ui: HTMLElement,
    private touch: boolean,
  ) {
    this.walls = map.solids.filter((o) => o.name !== 'ground')
    this.puffs = new Puffs(scene)
    this.hud = new Hud(ui)
    this.gore = new Gore(scene, this.puffs)
    this.impacts = new Impacts(scene, this.audio)
    this.blood = new BloodMarks(scene) // Realism Stage 8
    scene.add(this.muzzleLight)
    this.vm = new ViewModel({
      shot: (def, muzzle) => this.shoot(def, muzzle),
      sound: (name, volume) => this.audio.play(name, { volume: volume ?? 0.8, group: 'effects' }),
    })
  }

  /** Fire one round from a mounted machine gun (emplacement.ts): the bullet leaves along the view, the flash at `muzzle` (world). */
  fireMounted(def: GunDef, muzzle: THREE.Vector3): void {
    this.shoot(def, muzzle, true)
  }

  /** Fire one bullet. */
  private shoot(def: GunDef, muzzleCam: THREE.Vector3, worldMuzzle = false): void {
    const cam = this.camera
    if (def.feed === 'fuel') {
      // the flamethrower (Step 41): no bullet, a gush of fire along the view (game.ts burns what's in it)
      const from = this.muzzleAt?.(new THREE.Vector3()) ?? cam.localToWorld(muzzleCam.clone())
      this.onFlame?.(from, new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), def.interval)
      bus.emit('noise', gunNoise(def.id, from))
      return
    }
    if (def.id === 'coil') {
      // the Storm Coil (Step 43): no bullet, an arc along the view that jumps body to body
      this.stats.shots++
      const from = this.muzzleAt?.(new THREE.Vector3()) ?? cam.localToWorld(muzzleCam.clone())
      this.player.kick(def.kick, (Math.random() - 0.5) * def.kick * 0.5)
      this.player.shake(def.fx.shake)
      this.onCoil?.(from, new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion))
      bus.emit('noise', gunNoise(def.id, from))
      return
    }
    this.stats.shots++
    // gun sound with a long tail
    if (def.sound) {
      const heavy = this.crowd && def.id === 'mg' && !worldMuzzle
      this.audio.play(heavy ? 'hmg' : def.sound, { volume: def.fx.volume, reverb: 0.35, group: 'effects', rate: heavy ? .97 + Math.random()*.06 : def.pitch ?? 1 })
    } // mounted guns: soundscape.hmg()
    // camera kick
    const belt = this.crowd && !worldMuzzle && def.id === 'mg'
    const kick = def.kick * (this.player.aiming ? (belt ? .55 : .75) : 1) * this.vm.kickMul // Steady Hand (Step 29) kicks less
    this.player.kick(kick, (Math.random() - 0.5) * kick * 0.5)
    this.player.shake(def.fx.shake)
    // world-space muzzle: smoke and a flash of light
    const muzzle = worldMuzzle ? muzzleCam.clone() : this.muzzleAt?.(new THREE.Vector3()) ?? cam.localToWorld(muzzleCam.clone())
    const gunId = worldMuzzle ? 'hmg' : def.id // the mounted guns share the LMG's id in their GunDef
    bus.emit('shotFired', { gun: gunId, at: atOf(muzzle), mounted: worldMuzzle })
    const nz = gunNoise(gunId, muzzle)
    nz.radius *= def.noiseMul ?? 1 // the muzzle cap (Step 44): heard from less far
    bus.emit('noise', nz)
    this.muzzleLight.position.copy(muzzle)
    this.beltPulse = belt ? 0 : -1
    this.muzzleLight.intensity = def.fx.flash * (belt ? .51 : 1)
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    // gun smoke (Characters chat): a fast grey jet out of the muzzle, then a slow cloud that grows and
    // hangs in the air, drifting up; the machine gun's builds up a little each round
    const big = def.fx.smoke
    const at = muzzle.clone().addScaledVector(fwd, 0.1)
    this.puffs.burst(at, fwd, { count: Math.round(3 * big) + 1, speed: 7, spread: 0.12, size: [0.05, 0.45 * big], life: 0.55, alpha: 0.28, color: 0x8a8984, drag: 7, grav: 0.1 })
    this.puffs.burst(at.addScaledVector(fwd, 0.25), fwd, { count: Math.round(3 * big) + 1, speed: 0.8, spread: 0.6, size: [0.15, 1.1 * big], life: 3.2, alpha: 0.13, color: 0x6e6d68, drag: 1.5, grav: 0.35 })

    // bullet direction: centre of the screen + spread; a shotgun sends `pellets` balls in a cone
    // (Characters chat: pellets). Counted as one shot; one hit and one marker however many balls land.
    const moving = Math.min(1, this.player.speed / 3)
    const pellets = def.pellets ?? 1
    const spread = (this.player.aiming ? def.adsSpread : def.hipSpread) * (1 + moving * def.moveSpread) * DEG
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)
    const o = cam.getWorldPosition(new THREE.Vector3())
    const killsBefore = this.stats.kills
    let best: ShotResult['result'] = 'none'
    let hitAny = false, puffsLeft = 4, goreLeft = 5, thudDone = false
    const rank = { none: 0, world: 1, hit: 2, kill: 3, head: 4 }
    for (let i = 0; i < pellets; i++) {
      const dir = fwd.clone()
      if (spread > 0) {
        const r = Math.sqrt(Math.random()) * spread, a = Math.random() * Math.PI * 2
        dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize()
      }
      const skip = new Set<Zombie>()
      // A penetrating round follows one ray. Only the set of actors changes per hit.
      const scenery=this.traceScenery(o,dir,def.range)
      for (let pass = 0; ; pass++) {
        const res = this.trace(o, dir, def.range, skip, scenery)
        // Reuse the scenery trace once per pellet so the crowd cannot be hit through cover.
        if (pass === 0 && this.crowd) {
          const { kills, heads } = this.crowd(o, dir, res.coverRange, def.pen)
          if (kills) {
            hitAny = true
            this.stats.kills += kills
            this.stats.headshots += heads
            const result = heads ? 'head' : 'kill'
            if (rank[result] > rank[best]) best = result
          }
        }
        res.breakBoard?.(1)
        const r: ShotResult = { zombie: null, part: null, point: res.point, result: 'none' }
        if (res.boss && this.boss) { // the Mudborn: the glowing spots or the mud; Sharp Steel cuts deeper, it doesn't kill outright
          const dmg = passDamage(def, 'torso', res.t, pass) * (this.sharp ? 3 : 1)
          const killed = this.boss.hit(dmg, res.boss.weak, res.point, dir)
          const out = killed ? 'kill' : 'hit'
          r.result = out
          hitAny = true
          if (rank[out] > rank[best]) best = out
          if (res.boss.weak) this.audio.play('flesh', { at: res.point, volume: 1, ref: 8, rate: 0.6 })
          else this.audio.play('thud', { at: res.point, volume: 0.7, ref: 6 })
          bus.emit('bossHit', { weak: res.boss.weak, weapon: gunId, at: atOf(res.point), killed })
          this.onShot?.(r, dir, def)
          break
        }
        if (res.zombie && res.part) {
          const z = res.zombie
          const wasAlive = z.alive
          const dmg = this.sharp ? 9999 : passDamage(def, res.part, res.t, pass)
          const pops = res.t < def.fx.goreRange
          // the Brute's armour (Step 54): the steel takes it, sparks fly, the round stops there
          if (wasAlive && z.armourHit(res.part, dmg, dir)) {
            r.zombie = z; r.part = res.part; r.result = 'hit'
            hitAny = true
            this.impacts.strikeIron(res.point, dir.clone().negate(), dir)
            bus.emit('zombieHit', { kind: z.kind, part: res.part, weapon: gunId, by: 'player', result: 'hit', at: atOf(res.point), target: z.uid })
            this.onShot?.(r, dir, def)
            break
          }
          const hit = z.damage(res.part, dmg, dir, pops)
          const out = hit.result
          r.zombie = z; r.part = res.part; r.result = out
          if (goreLeft-- > 0) this.gore.hit(res.point, dir, res.part === 'head', z.c) // z.c: wound mark on the body (gore.ts)
          if (goreLeft >= 0 && this.blood.on) { // Realism Stage 8: blood thrown on to whatever is right behind the body
            const b = this.trace(_bm.copy(res.point).addScaledVector(dir, 0.25), dir, BLOODMARKS.reach, new Set(this.zombies))
            if (b.t < Infinity && !b.zombie && !b.boss && b.normal) this.blood.spray(dir, { point: b.point, normal: b.normal, t: b.t + 0.25 })
          }
          if (hit.severed.length) {
            const first = hit.severed[0]
            const bone = z.c.bones.get(PART[first].sever!)
            const at = bone ? bone.getWorldPosition(new THREE.Vector3()) : res.point
            this.gore.sever(first, at, dir, z.stump(first), z.kind === 'howler')
            this.audio.play('flesh', { at, volume: 1, ref: 5, rate: 0.7 })
          }
          hitAny = true
          this.stats.limbs += hit.severed.filter((p) => p !== 'head').length
          if (wasAlive && out !== 'hit') this.stats.kills++
          if (wasAlive && out === 'head') this.stats.headshots++
          if (rank[out] > rank[best]) best = out
          if (wasAlive && out !== 'hit') this.blood.pool(() => z.chest(new THREE.Vector3())) // Realism Stage 8: a pool spreads under the body
          if (wasAlive) {
            bus.emit('zombieHit', { kind: z.kind, part: res.part, weapon: gunId, by: 'player', result: out, at: atOf(res.point), target: z.uid })
            if (out !== 'hit') bus.emit('zombieKilled', { kind: z.kind, part: res.part, weapon: gunId, by: 'player', head: out === 'head', at: atOf(res.point) })
          }
          if (pellets === 1 || goreLeft >= 3) this.audio.play('flesh', { at: res.point, volume: 0.9, ref: 4 })
          this.onShot?.(r, dir, def)
          // through it and on (rifle, machine guns, revolver), losing a share each time
          if (pass < def.pen) { skip.add(z); continue }
          break
        } else if (res.t < Infinity) {
          r.result = 'world'
          if (best === 'none') best = 'world'
          const n = res.normal ?? new THREE.Vector3(0, 1, 0)
          const soft = res.what === 'ground'
          if (puffsLeft-- > 0) {
            this.puffs.burst(res.point, n, { count: pellets > 1 ? 3 : 5, speed: soft ? 3 : 2, spread: 0.45, size: [0.06, 0.55], life: 1.1, alpha: 0.55, color: soft ? 0x4a3d30 : 0x6b5c45, drag: 3, grav: -3 })
            this.puffs.burst(res.point, n, { count: pellets > 1 ? 1 : 2, speed: 0.6, spread: 0.8, size: [0.2, 0.9], life: 2, alpha: 0.2, color: 0x6a6258, drag: 1, grav: 0.2 })
          }
          this.impacts.hit(res.point, n, res.what ?? '', dir)
          if (!thudDone) { thudDone = true; this.audio.play(soft || /sandbags|floor|tents/.test(res.what ?? '') ? 'thud' : 'thud_wood', { at: res.point, volume: 0.7, ref: 3 }) }
        }
        this.onShot?.(r, dir, def)
        break
      }
    }
    if (hitAny) {
      if (this.crowd && this.stats.kills > killsBefore) this.hud.burstKills(this.stats.kills - killsBefore, best === 'head')
      this.stats.hits++
      this.hud.hit(best as 'kill' | 'head' | 'hit')
      this.audio.play(best === 'head' ? 'headshot' : best === 'kill' ? 'kill' : 'hit', { volume: 0.55, group: 'effects' })
    }
  }

  /**
   * A grenade goes off at `at` (Step 40): every zombie in reach is hurt by distance; close in, limbs come off
   * (gore setting permitting). Returns how many it killed.
   */
  blast(at: THREE.Vector3, def: GrenadeDef, weapon = 'grenade'): number {
    let kills = 0
    if (this.boss?.alive) { // the Mudborn: measured to its middle, wide as it is
      const c = this.boss.pos.clone(); c.y += 2
      const dmg = blastDamage(def, Math.max(0, c.distanceTo(at) - 1.3))
      if (dmg > 0 && this.boss.blast(at, dmg)) bus.emit('bossHit', { weak: false, weapon, at: atOf(at), killed: true })
    }
    const c = new THREE.Vector3(), dir = new THREE.Vector3()
    for (const z of this.zombies) {
      if (!z.alive) continue
      c.copy(z.pos); c.y += 0.8
      const d = c.distanceTo(at)
      const dmg = blastDamage(def, d)
      if (dmg <= 0) continue
      dir.subVectors(c, at)
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0)
      dir.normalize()
      const severed: PartId[] = []
      if (d < def.sever) {
        // one or two limbs torn off on the side facing the blast
        const limbs: PartId[] = ['thigh_l', 'thigh_r', 'upperarm_l', 'upperarm_r', 'shin_l', 'shin_r', 'forearm_l', 'forearm_r']
        for (let i = 0; i < (d < def.kill ? 2 : 1); i++) severed.push(...z.damage(limbs[Math.floor(Math.random() * limbs.length)], 9999, dir, false).severed)
      }
      const hit = z.damage('torso', dmg, dir, false)
      severed.push(...hit.severed)
      this.gore.hit(c, dir, false, z.c)
      for (const p of severed) {
        const bone = PART[p].sever ? z.c.bones.get(PART[p].sever!) : undefined
        this.gore.sever(p, bone ? bone.getWorldPosition(new THREE.Vector3()) : c.clone(), dir.clone(), z.stump(p))
      }
      this.stats.limbs += severed.filter((p) => p !== 'head').length
      const out = z.alive ? 'hit' : 'kill'
      const where = { x: c.x, y: c.y, z: c.z }
      bus.emit('zombieHit', { kind: z.kind, part: 'torso', weapon, by: 'player', result: out, at: where, target: z.uid })
      if (!z.alive) { kills++; this.stats.kills++; bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon, by: 'player', head: false, at: where }) }
    }
    return kills
  }

  private traceScenery(o:THREE.Vector3,dir:THREE.Vector3,range:number) {
    let best = Infinity
    let normal: THREE.Vector3 | undefined, what = ''
    // ground: march the height field, then refine
    const step = 0.35
    let prevT = 0
    for (let t = step; t <= range; t += t < 20 ? step : step * 3) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t
      if (y < groundAt(x, z)) {
        let lo = prevT, hi = t
        for (let k = 0; k < 8; k++) {
          const m = (lo + hi) / 2
          if (o.y + dir.y * m < groundAt(o.x + dir.x * m, o.z + dir.z * m)) hi = m
          else lo = m
        }
        best = hi
        normal = new THREE.Vector3(0, 1, 0)
        what = 'ground'
        break
      }
      prevT = t
    }
    // walls, sandbags, crates
    this.ray.set(o, dir)
    this.ray.far = Math.min(best, range)
    this.ray.near = 0.2
    const hits = this.ray.intersectObjects(this.walls, false)
    if (hits.length && hits[0].distance < best) {
      best = hits[0].distance
      normal = hits[0].face ? hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld) : undefined
      if (normal && normal.dot(dir) > 0) normal.negate()
      what = hits[0].object.name
    }
    return {best,normal,what,board:hits[0]?.distance===best ? hits[0].object.userData.breakBoard : undefined}
  }

  /** Follow a bullet: nearest of zombies, walls/props, ground. */
  trace(o: THREE.Vector3, dir: THREE.Vector3, range: number, skip?: ReadonlySet<Zombie>, scenery=this.traceScenery(o,dir,range)): { t: number; coverRange: number; point: THREE.Vector3; zombie?: Zombie; part?: PartId; normal?: THREE.Vector3; what?: string; breakBoard?: (damage:number)=>void; boss?: { weak: boolean } } {
    let hitZ: Zombie | undefined, part: PartId | undefined
    let best=scenery.best
    const {normal,what}=scenery
    const coverRange = Math.min(best, range)
    // zombies
    for (const zb of this.zombies) {
      if ((!zb.alive && zb.deadT > 0.4) || skip?.has(zb)) continue
      const h = zb.hitTest(o, dir, Math.min(best, range))
      if (h && h.t < best) { best = h.t; hitZ = zb; part = h.part }
    }
    // the Mudborn (Step 55)
    let boss: { weak: boolean } | undefined
    const bh = this.boss?.hitTest(o, dir, Math.min(best, range))
    if (bh && bh.t < best) { best = bh.t; boss = { weak: bh.weak }; hitZ = undefined; part = undefined }
    const point = o.clone().addScaledVector(dir, Math.min(best, range))
    return { t: best, coverRange, point, zombie: hitZ, part, normal, what, boss, breakBoard: scenery.best===best ? scenery.board : undefined }
  }

  /**
   * Aim assist (phones and controllers, if on in Settings): look slows down a little while the
   * crosshair is on a zombie, and starting to aim pulls the sights onto a nearby one.
   * Returns the multiplier for this frame's look movement.
   */
  assist(dt: number, usingPad: boolean): number {
    const on = settings.aimAssist && (this.touch || usingPad)
    const aiming = this.player.aiming
    let mult = 1
    if (on) {
      const cam = this.camera
      const o = cam.getWorldPosition(new THREE.Vector3())
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
      let bestA = Infinity
      let bestP: THREE.Vector3 | null = null
      const p = new THREE.Vector3()
      for (const z of this.zombies) {
        if (!z.alive) continue
        z.chest(p)
        const d = p.clone().sub(o)
        const dist = d.length()
        if (dist > 90) continue
        const ang = Math.acos(THREE.MathUtils.clamp(d.dot(fwd) / dist, -1, 1))
        if (ang < bestA) { bestA = ang; bestP = p.clone() }
      }
      if (bestP && bestA < 3.5 * DEG) mult = 0.55
      if (aiming && !this.wasAiming && bestP && bestA < 8 * DEG) {
        // turn toward the target's chest, most of the way, over a fraction of a second
        const d = bestP.sub(o).normalize()
        const yaw = Math.atan2(-d.x, -d.z)
        const pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1))
        this.snap = { yaw, pitch, t: 0.16 }
      }
    }
    this.wasAiming = aiming
    if (this.snap) {
      const s = this.snap
      const k = Math.min(1, dt / s.t) * 0.75
      let dy = s.yaw - this.player.yaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      this.player.yaw += dy * k
      this.player.pitch += (s.pitch - this.player.pitch) * k
      s.t -= dt
      if (s.t <= 0 || !aiming) this.snap = null
    }
    return mult
  }

  update(dt: number): void {
    if(this.beltPulse>=0){
      // Same leading edge as the viewmodel. At 20 Hz a linear dt decay
      // used to extinguish the light before any world frame could show it.
      this.beltPulse+=this.beltPulse===0 ? Math.min(.004,dt) : dt
      this.muzzleLight.intensity=31*Math.max(0,1-this.beltPulse/.07)**2
      if(this.beltPulse>=.07)this.beltPulse=-1
    }else this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 900)
    this.puffs.update(dt, this.scene.fog as THREE.FogExp2)
    this.gore.update(dt)
    this.impacts.update(dt)
    this.blood.update(dt)
    const vm = this.vm
    this.hud.setAmmo(vm.gun.name, vm.ammo, vm.spare, vm.state === 'reload', this.touch, this.crowd ? vm.gun.mag : 0)
  }
}
