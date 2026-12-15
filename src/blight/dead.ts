// Blighthold's dead: a copy of Fogline's src/game/zombie.ts (which stays unchanged), standing on Thornwick's
// ground instead of the trench's (setDeadGround), without WW1 gear, loading from public/blight/models/.
// Original notes:
// One zombie: its body, its body parts for hit testing, health and what it's doing.
// Each limb has its own health: shoot an arm enough and it comes off (the zombie reaches with the
// other one), lose a leg and it falls and crawls, a head shot always kills. Stage 6 adds the real
// behaviour and waves.
import * as THREE from 'three'
import { poseHands } from '../engine/hands.ts'
import { loadCharacter, updateDetail, type Character } from '../engine/character.ts'
import type { CharacterLod } from './lod.ts'
import { Body } from '../engine/body.ts'
import { walkGait, plantFeet, settleCorpse } from '../engine/gait.ts'
import { shamble, crawl, zombieLife } from '../game/poses.ts'
import { PARTS, PART, prepareLimbs, restoreLimbs, sever, holdSevered, type Limbs, type PartId } from '../game/limbs.ts'
import { settings } from '../engine/settings.ts'
import { HitReact, FEET } from '../game/reactions.ts'
import { movesOn, movesUrl, deadAlias, deadCrawlRate } from '../engine/wwmoves.ts'

/**
 * Realism Stage 10: the UAL2 zombie clips (Quaternius, CC0), as in Fogline's zombie.ts LURCH: a share of the
 * dead lurch on Zombie_Walk_Fwd_Loop (hunched, arms hanging), stand on Zombie_Idle_Loop and often attack with
 * Zombie_Scratch (sped up so the slam comes early in the swing).
 */
export const LURCH = { share: 0.65, scratch: 0.55, scratchSpeed: 1.85 }

/** Ground height under (x, z) in Thornwick (the world sets it). */
let groundAt: (x: number, z: number) => number = () => 0
export function setDeadGround(fn: (x: number, z: number) => number): void { groundAt = fn }

export interface Hit {
  part: PartId
  /** Distance along the ray. */
  t: number
  point: THREE.Vector3
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3()

/**
 * Ray vs capsule (segment a-b, radius r). Returns the distance along the (unit) ray to the surface,
 * or -1. Good enough for bullets: finds the closest approach and backs off to the surface.
 */
export function rayCapsule(o: THREE.Vector3, dir: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number): number {
  const u = dir, v = _c.subVectors(b, a), w = _d.subVectors(o, a)
  const A = 1, B = u.dot(v), C = v.dot(v), D = u.dot(w), E = v.dot(w)
  const den = A * C - B * B
  let sc: number, tc: number
  if (den < 1e-8) { sc = 0; tc = C > 0 ? E / C : 0 } else { sc = (B * E - C * D) / den; tc = (A * E - B * D) / den }
  tc = THREE.MathUtils.clamp(tc, 0, 1)
  // re-solve s for the clamped segment point
  sc = Math.max(0, -(w.dot(u)) + tc * B)
  const px = o.x + u.x * sc - (a.x + v.x * tc)
  const py = o.y + u.y * sc - (a.y + v.y * tc)
  const pz = o.z + u.z * sc - (a.z + v.z * tc)
  const d2 = px * px + py * py + pz * pz
  if (d2 > r * r) return -1
  return Math.max(0, sc - Math.sqrt(r * r - d2))
}

export type DeadKind = 'shambler' | 'runner' | 'crawler' | 'tank'

export class Dead {
  readonly body: Body
  readonly limbs: Limbs
  hp = 150
  alive = true
  deadT = 0
  readonly seed = Math.random()
  speed = 0.55 + Math.random() * 0.3
  heading = 0
  private time = Math.random() * 10
  /** Health of each limb that can come off. */
  limbHp: Partial<Record<PartId, number>> = {}
  /** On the ground crawling (born crawler or lost a leg). */
  crawling = false
  /** Seconds since it fell to crawling (for the fall). */
  private fallT = 1
  // ---- steering, set by the horde (waves.ts) each frame
  /** Where it wants to go (unit x/z) and a speed factor (wire, crowding). */
  steerX = 0
  steerZ = 1
  slow = 1
  /** The horde moves it itself (climbing over the parapet). */
  manual = false
  state: 'advance' | 'climb' | 'trench' = 'advance'
  /** Time left in an attack swing. */
  swing = 0
  /** Seconds until it can hit again. */
  hitCooldown = 0
  /** Distance to the camera (for cheaper updates far away). */
  camDist = 0
  private skipDt = 0
  private frameNo = Math.floor(Math.random() * 3)
  /** Hit flinch (0..1) to jolt the body when shot. */
  flinch = 0
  private flinchDir = new THREE.Vector3()
  /** Stagger, knock-back and directional death falls (reactions.ts, Sound chat). */
  readonly react = new HitReact()
  /** Realism Stage 10: walks on the UAL2 zombie clip (see LURCH). */
  readonly lurch: boolean
  /** WW moves: the WW2 dead's real crawl clip (Zombie_Crawl, lying down), so the body isn't tipped over by code. */
  readonly crawlClip: boolean

  constructor(readonly c: Character, readonly kind: DeadKind) {
    this.crawlClip = !!c.clips.get('Zombie_Crawl')
    this.body = new Body(c)
    this.lurch = kind !== 'runner' && kind !== 'crawler' && this.seed < LURCH.share && !!c.clips.get('Zombie_Walk_Fwd_Loop')
    this.limbs = prepareLimbs(c)
    c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
    if (kind === 'tank') c.root.scale.setScalar(1.12)
  }

  /** The walking clip for this kind, and the playback speed that matches its pace. */
  private loco(): void {
    if (this.crawling) { this.playCrawl(); return }
    if (this.kind === 'runner') this.body.play('Sprint_Loop', 0.2, 0.9 + this.seed * 0.2)
    else if (this.lurch) this.body.play('Zombie_Walk_Fwd_Loop', 0.25, this.speed * 0.7)
    else this.body.play('Walk_Loop', 0.25, this.speed * 0.7)
  }

  /** On the ground: the old way holds Idle_Loop tipped forward (update()); with WW moves the crawl clip at its pace. */
  private playCrawl(): void {
    if (!this.crawlClip) { this.body.play('Idle_Loop', 0.2); return }
    this.body.play('Zombie_Crawl', 0.2, deadCrawlRate(this.kind === 'crawler' ? 0.95 : 0.55))
  }

  static async load(id: string, kind: DeadKind): Promise<Dead> {
    // WW moves: the WW2 dead's shamble, run, lunge, attack, hit, death and crawl under the old clip names
    const c = await loadCharacter(`${import.meta.env.BASE_URL}blight/models/${id}.json`, movesOn() ? { lod: true, moves: movesUrl(), alias: deadAlias() } : { lod: true })
    return new Dead(c, kind)
  }

  get pos(): THREE.Vector3 { return this.c.root.position }

  /** Level of detail by the tier's distances, cross-faded on High/Ultra (lod.ts); set by the world after load. */
  lod: CharacterLod | null = null
  lodDist: readonly number[] = [7, 24]

  place(x: number, z: number, heading: number): void {
    this.pos.set(x, groundAt(x, z), z)
    this.heading = heading
    this.c.root.rotation.y = heading
    this.alive = true
    this.hp = this.kind === 'tank' ? 420 : this.kind === 'runner' ? 110 : 150
    this.speed = this.kind === 'runner' ? 3.1 + Math.random() * 0.6 : this.kind === 'tank' ? 0.8 : 0.8 + Math.random() * 0.4
    this.state = 'advance'
    this.manual = false
    this.swing = 0
    this.hitCooldown = 0
    this.slow = 1
    this.deadT = 0
    restoreLimbs(this.c, this.limbs)
    const arm = this.kind === 'tank' ? 140 : 60, leg = this.kind === 'tank' ? 160 : 65
    this.limbHp = { upperarm_l: arm, upperarm_r: arm, forearm_l: arm * 0.8, forearm_r: arm * 0.8, thigh_l: leg, thigh_r: leg, shin_l: leg * 0.8, shin_r: leg * 0.8 }
    this.setCrawl(this.kind === 'crawler')
    this.fallT = 1
    this.react.reset(this.c.model)
    this.body.mixer.stopAllAction() // a reused zombie's death clip must not stay mixed into its walk
    this.body.current = ''
    this.loco()
    this.c.root.visible = true
  }

  /** Swing at whoever is in front (the horde deals the damage). */
  attack(): void {
    this.swing = this.crawling ? 0.7 : 0.8
    if (this.crawling) return
    if (this.lurch && Math.random() < LURCH.scratch) this.body.playOnce('Zombie_Scratch', 0.12, LURCH.scratchSpeed)
    else this.body.playOnce(Math.random() < 0.5 ? 'Punch_Cross' : 'Melee_Hook', 0.12, 1.1)
  }

  /** Lie face down and pull along with the arms (the model tips forward inside the upright root). */
  private setCrawl(on: boolean): void {
    this.crawling = on
    if (!on) { this.c.model.rotation.x = 0; this.c.model.position.set(0, 0, 0); return }
    this.fallT = 0
  }

  update(dt: number, cam: THREE.Camera): void {
    this.time += dt
    this.camDist = this.pos.distanceTo(cam.position)
    if (this.lod) this.lod.update(dt, this.camDist, this.lodDist)
    else updateDetail(this.c, cam, 7, 24)
    const L = this.limbs.lost
    this.hitCooldown = Math.max(0, this.hitCooldown - dt)
    if (this.swing > 0) {
      this.swing -= dt
      if (this.swing <= 0 && this.alive) this.loco()
    }
    if (this.alive && !this.manual) {
      // walk (or crawl) where the horde steers it (model faces +z; heading turns it)
      const legs = (L.has('thigh_l') || L.has('shin_l') ? 0 : 1) + (L.has('thigh_r') || L.has('shin_r') ? 0 : 1)
      let sp = this.crawling ? (this.kind === 'crawler' ? 0.95 : 0.55) * (legs === 0 ? 0.8 : 1) : this.speed
      if (this.swing > 0) sp *= 0.15
      sp *= this.slow * this.react.slow
      // crawlers pull in surges
      const surge = this.crawling ? 0.45 + 0.55 * Math.max(0, Math.sin(this.time * 2.2 + this.seed * 6)) : 1
      this.pos.x += this.steerX * sp * surge * dt
      this.pos.z += this.steerZ * sp * surge * dt
      this.pos.y = groundAt(this.pos.x, this.pos.z)
      if (this.steerX || this.steerZ) {
        const want = Math.atan2(this.steerX, this.steerZ)
        let d = want - this.heading
        d = Math.atan2(Math.sin(d), Math.cos(d))
        this.heading += THREE.MathUtils.clamp(d, -4 * dt, 4 * dt)
      }
    } else if (!this.alive) this.deadT += dt
    this.c.root.rotation.y = this.heading
    // far away: animate every third frame (with the time saved up) to save phone CPU
    this.frameNo++
    this.skipDt += dt
    if (this.camDist > 45 && this.frameNo % 3 !== 0) return
    dt = this.skipDt
    this.skipDt = 0
    if (this.crawling) {
      // tip over onto the front over half a second
      this.fallT = Math.min(1, this.fallT + dt * 2.2)
      const k = this.crawlClip ? 0 : this.fallT * this.fallT
      this.c.model.rotation.x = k * 1.42
      this.c.model.position.set(0, k * 0.16, -k * 0.95)
      if (this.alive && this.swing <= 0 && this.body.current !== (this.crawlClip ? 'Zombie_Crawl' : 'Idle_Loop')) this.playCrawl()
    }
    if (this.alive && !this.manual && !this.crawling && this.swing <= 0) walkGait(this.body, Math.hypot(this.steerX, this.steerZ) * this.speed * this.slow, this.lurch)
    this.body.update(dt)
    holdSevered(this.c, this.limbs)
    const arms = { l: L.has('upperarm_l') || L.has('forearm_l'), r: L.has('upperarm_r') || L.has('forearm_r') }
    if (this.alive && this.crawling && this.swing <= 0 && !this.crawlClip) crawl(this.body, this.time, this.seed, arms)
    else if (this.alive && this.swing <= 0 && this.lurch) shamble(this.body, this.time, this.seed, 0, arms, 0) // Realism Stage 10: head loll and sway only
    else if (this.alive && this.swing <= 0) shamble(this.body, this.time, this.seed, this.kind === 'runner' ? 0.45 : 1, arms)
    if (this.alive) zombieLife(this.body, dt, cam.position, { camDist: this.camDist, crawling: this.crawling, swinging: this.swing > 0, walking: !this.manual && Math.hypot(this.steerX, this.steerZ) * this.slow > 0.05, runner: this.kind === 'runner', armsGone: arms }) // Characters: each zombie's own way of moving
    if (this.flinch > 0) {
      // a quick jolt of the upper body away from the shot
      this.flinch = Math.max(0, this.flinch - dt * 5)
      this.body.twist('spine_02', this.flinchDir, this.flinch * 0.35)
    }
    this.react.update(dt, this.body, this.c.root, this.c.model, !this.manual, !this.crawling)
    // feet on the uneven mud (gait.ts); close ones only, where you can see the feet
    if (!this.crawling && this.camDist < FEET.range[FEET.tier()]) plantFeet(this.body, groundAt, this.pos.y, this.react.baseY, this.alive && !this.manual ? 1 : 0, dt)
    if (!this.alive && !this.crawling) settleCorpse(this.body, groundAt, dt) // Characters: dead over a drop tip down onto the ground
    poseHands(this.body, dt, this.camDist, !this.alive ? 'limp' : this.swing > 0 ? 'grab' : 'claw') // Characters: clawing hands
  }

  /** Bullet test against every body part. */
  hitTest(o: THREE.Vector3, dir: THREE.Vector3, maxT: number): Hit | null {
    // quick reject: a sphere round the whole body
    _a.copy(this.pos); _a.y += 0.9
    _b.subVectors(_a, o)
    const along = _b.dot(dir)
    if (along < 0 || along > maxT + 1.2) return null
    if (_b.lengthSq() - along * along > 1.3 * 1.3) return null
    let best: Hit | null = null
    const A = new THREE.Vector3(), B = new THREE.Vector3()
    for (const p of PARTS) {
      if (this.limbs.lost.has(p.id)) continue
      if (!this.segment(p.id, A, B)) continue
      const t = rayCapsule(o, dir, A, B, p.r)
      if (t >= 0 && t <= maxT && (!best || t < best.t)) best = { part: p.id, t, point: o.clone().addScaledVector(dir, t) }
    }
    return best
  }

  /** World-space segment for a body part's capsule. */
  segment(id: PartId, a: THREE.Vector3, b: THREE.Vector3): boolean {
    const p = PARTS.find((q) => q.id === id)!
    const bf = this.c.bones.get(p.from), bt = this.c.bones.get(p.to)
    if (!bf || !bt) return false
    bf.getWorldPosition(a)
    bt.getWorldPosition(b)
    if (id === 'head') {
      // the Head bone sits at the base of the skull: the capsule runs from there up through the crown
      const up = _c.subVectors(b, a).normalize()
      a.copy(b).addScaledVector(up, 0.02)
      b.copy(a).addScaledVector(up, 0.13)
    } else if (id.startsWith('forearm') || id.startsWith('shin')) {
      // include the hand / foot
      _c.subVectors(b, a)
      b.addScaledVector(_c, 0.35)
    }
    return true
  }

  /** Chest point (for aim assist). */
  chest(out: THREE.Vector3): THREE.Vector3 {
    const b = this.c.bones.get('spine_03')
    return b ? b.getWorldPosition(out) : out.copy(this.pos).setY(this.pos.y + 1.3)
  }

  /**
   * Take a hit. Returns what happened and which parts came off (empty with Gore: Off, though the
   * limb still stops working: an arm stops reaching, a leg gives way).
   */
  damage(part: PartId, amount: number, dir: THREE.Vector3, headPops = true): { result: 'kill' | 'head' | 'hit'; severed: PartId[] } {
    const severed: PartId[] = []
    if (!this.alive) {
      // shooting corpses can still take limbs off
      if (part !== 'head' && part !== 'torso' && part !== 'pelvis') this.hurtLimb(part, amount, severed)
      return { result: 'hit', severed }
    }
    this.flinch = 1
    this.flinchDir.set(dir.z, 0, -dir.x).normalize()
    this.react.hit(dir, amount, part, this.kind === 'tank' ? 2.5 : this.kind === 'runner' ? 0.85 : 1)
    if (part === 'head') {
      if (headPops && settings.gore === 'full') severed.push(...sever(this.c, this.limbs, 'head'))
      this.die()
      return { result: 'head', severed }
    }
    if (part === 'torso' || part === 'pelvis') this.hp -= amount
    else { this.hp -= amount * 0.45; this.hurtLimb(part, amount, severed) }
    if (this.hp <= 0) { this.die(); return { result: 'kill', severed } }
    return { result: 'hit', severed }
  }

  private hurtLimb(part: PartId, amount: number, severed: PartId[]): void {
    const hp = this.limbHp[part]
    if (hp === undefined || this.limbs.lost.has(part)) return
    this.limbHp[part] = hp - amount
    if (hp - amount > 0) return
    // Reduced gore: no limbs come off (the leg still gives way below)
    if (settings.gore === 'full') severed.push(...sever(this.c, this.limbs, part))
    else { this.limbs.lost.add(part); for (const t of PART[part].takes ?? []) this.limbs.lost.add(t) }
    // a leg gone: down it goes, and crawls from now on
    if (this.alive && (part.startsWith('thigh') || part.startsWith('shin')) && !this.crawling) this.setCrawl(true)
  }

  /** The stump cap object for a lost part (blood pumps from here). */
  stump(part: PartId): THREE.Object3D | undefined {
    return this.limbs.caps.get(part)
  }

  die(): void {
    this.alive = false
    this.deadT = 0
    if (!this.crawling) this.react.fall(this.body, this.heading)
  }

  /** Corpses sink into the mud after a while (so the field doesn't fill up). Returns true when gone. */
  sink(dt: number): boolean {
    this.c.root.position.y -= dt * 0.12
    if (this.c.root.position.y < groundAt(this.pos.x, this.pos.z) - 0.6) { this.c.root.visible = false; return true }
    return false
  }
}
