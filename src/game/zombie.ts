// One zombie: its body, its body parts for hit testing, health and what it's doing.
// Each limb has its own health: shoot an arm enough and it comes off (the zombie reaches with the
// other one), lose a leg and it falls and crawls, a head shot always kills. Stage 6 adds the real
// behaviour and waves.
import { FLAME } from './rules/flame.ts'
import * as THREE from 'three'
import { poseHands } from '../engine/hands.ts'
import { updateDetail, isUnseen, type Character } from '../engine/character.ts'
import { loadZombieBody } from './wwroster.ts'
import { crawlRate } from './rules/wwzombies.ts'
import { applyRim } from '../engine/rim.ts'
import { applyFlesh, setEyeGlint, setJaw } from './look-flesh.ts'
import { Body } from '../engine/body.ts'
import { walkGait, plantFeet, settleCorpse } from '../engine/gait.ts'
import { dress } from './gear.ts'
import { stumble, ease } from './rules/maul.ts'
import { surgePose, shamble, crawl, zombieLife, howlPose } from './poses.ts'
import { addSacks } from './gas.ts'
import { STALKER } from './rules/stalker.ts'
import { BRUTE, ARMOUR_IDS, coverOf, hitArmour, type ArmourId } from './rules/brute.ts'
import { buildArmour, type ArmourFalls, type Piece } from './brute.ts'
import { PARTS, PART, prepareLimbs, restoreLimbs, sever, holdSevered, type Limbs, type PartId } from './limbs.ts'
import { settings } from '../engine/settings.ts'
import { groundAt } from './map.ts'
import { HitReact, FEET } from './reactions.ts'
import { Ragdoll, RAGDOLL } from '../engine/ragdoll.ts'
import { ZOMBIES, HOWLER, zombieSpeed } from './rules/zombies.ts'

export interface Hit {
  part: PartId
  /** Distance along the ray. */
  t: number
  point: THREE.Vector3
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3()
const _rag = new THREE.Vector3()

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

/**
 * Realism Stage 10: the UAL2 zombie clips (Quaternius, CC0). A share of the walkers lurch on the hunched
 * Zombie_Walk_Fwd_Loop (arms hanging, one foot dragging) instead of Walk_Loop with arms out, stand on
 * Zombie_Idle_Loop, and often attack with Zombie_Scratch (rear up, slam down). Every zombie knocked flat gets
 * up with LayToIdle. Runners, Stalkers and crawlers keep their own moves.
 */
export const LURCH = {
  kinds: ['shambler', 'tank', 'howler', 'gasbag'] as string[],
  /** Share of those that lurch (by the zombie's seed); the rest keep the classic arms-out walk. */
  share: 0.65,
  /** Chance a lurcher's swing is the scratch; its speed puts the slam on the blow (0.38 s into the swing). */
  scratch: 0.55,
  scratchSpeed: 1.85,
  /** Get-up: at most this long (s) and this share of the knock-down; the clip is sped up to fit. */
  getUp: 0.95,
  getUpShare: 0.6,
}

export type ZombieKind = 'shambler' | 'runner' | 'crawler' | 'tank' | 'howler' | 'gasbag' | 'stalker'

let nextUid = 1

export class Zombie {
  /** Tells zombies apart (one shot pays once per zombie, Step 37). */
  readonly uid = nextUid++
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
  /** Seconds left burning (flamethrower, Step 41): it panics, faster and lurching. */
  burn = 0
  /** Seconds left knocked flat by a club (Step 42): it lies on its back, then gets up. */
  stun = 0
  private stunLen = 1
  /** Seconds it will keep after the player since it last saw them (Step 46), and where that was. */
  aware = 0
  seenX = 0
  seenZ = 0
  /** The loudest sound it has heard lately (Step 47): how loud (where it stood), when (horde time) and where. */
  heardS = 0
  heardAt = -99
  /** Its pack (Step 48: waves.ts), null when it walks alone. */
  pack: { members: Zombie[]; left: number } | null = null
  heardX = 0
  heardZ = 0
  /** The horde moves it itself (climbing over the parapet). */
  grabbing = false
  endGrab():void {
    this.manual=this.grabbing=false
    this.c.model.position.set(0,0,0)
    if(this.alive && this.stun<=0)this.loco()
  }
  manual = false
  /** tear: outside a barricade, pulling the sandbags off (Step 21). */
  /** path: finding its way through the trenches behind (Step 23). */
  state: 'advance' | 'tear' | 'climb' | 'trench' | 'path' = 'advance'
  /** The Brute (Step 54): an armoured tank, its armour pieces (made once for every tank), health left on each, and
   *  where pieces that come off go (game.ts sets it). */
  brute = false
  pieces: Record<ArmourId, Piece> | null = null
  armour: Partial<Record<ArmourId, number>> = {}
  static falls: ArmourFalls | null = null
  /** The Brute's charge (Step 54): 'roar' winding up, 'run' charging, 'daze' after hitting a wall; seconds left. */
  charge: { phase: 'roar' | 'run' | 'daze'; t: number; dx: number; dz: number; run: number } | null = null
  chargeCool = 0
  /** The Stalker (Step 53): it has you pinned. */
  pinning = false
  /** The Gasbag's sacks (Step 51): hidden once it has burst. */
  sacks: THREE.Mesh | null = null
  /** The Howler (Step 50): seconds left of its scream (it stands, head back). */
  howl = 0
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
  /** Realism Stage 5: goes limp a moment after death (High tier, near, capped: engine/ragdoll.ts). */
  private rag: Ragdoll | null = null
  private ragPush = new THREE.Vector3()
  /** Realism Stage 10: walks on the UAL2 zombie clip (LURCH). */
  readonly lurch: boolean
  /** Realism Stage 10: getting up off the ground with LayToIdle (the last part of a knock-down). */
  private gettingUp = false

  /** WW2 variants: a real crawl clip (Zombie_Crawl, authored lying down), so the body isn't tipped over by code. */
  readonly crawlClip: boolean

  constructor(readonly c: Character, readonly kind: ZombieKind) {
    this.crawlClip = !!c.clips.get('Zombie_Crawl')
    dress(c, c.meta.gear ?? {})
    this.body = new Body(c)
    this.lurch = LURCH.kinds.includes(kind) && this.seed < LURCH.share && !!c.clips.get('Zombie_Walk_Fwd_Loop')
    this.limbs = prepareLimbs(c)
    c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
    applyRim(c.root) // Realism Stage 1: moonlit rim so the dead separate from the dark
    applyFlesh(c, 'dead') // Realism Stage 4: dead skin, clouded eyes, each one stained differently
    if (kind === 'tank') c.root.scale.setScalar(1.12)
    if (kind === 'gasbag') this.sacks = addSacks(c)
    if (kind === 'tank') { this.pieces = buildArmour(c); this.setBrute(false) }
  }

  /** The walking clip for this kind, and the playback speed that matches its pace. */
  private loco(): void {
    if (this.crawling) { this.playCrawl(); return }
    if (this.kind === 'runner' || this.kind === 'stalker') this.body.play('Sprint_Loop', 0.2, (this.kind === 'stalker' ? 1.05 : 0.9) + this.seed * 0.2)
    else if (this.lurch) this.body.play('Zombie_Walk_Fwd_Loop', 0.25, this.speed * 0.7)
    else this.body.play('Walk_Loop', 0.25, this.speed * 0.7)
  }

  /** On the ground: the old bodies hold Idle_Loop tipped forward (update()); a WW2 variant plays its crawl at its pace. */
  private playCrawl(): void {
    if (!this.crawlClip) { this.body.play('Idle_Loop', 0.2); return }
    const v = this.kind === 'crawler' ? ZOMBIES.crawl.crawler : ZOMBIES.crawl.other
    this.body.play('Zombie_Crawl', 0.2, crawlRate(v, this.c.meta.rootSpeeds))
  }

  static async load(id: string, kind: ZombieKind): Promise<Zombie> {
    return new Zombie(await loadZombieBody(id), kind)
  }

  get pos(): THREE.Vector3 { return this.c.root.position }

  place(x: number, z: number, heading: number): void {
    setEyeGlint(this.c, true)
    this.pos.set(x, groundAt(x, z), z)
    this.heading = heading
    this.c.root.rotation.y = heading
    this.alive = true
    this.hp = ZOMBIES.hp[this.kind]
    this.speed = zombieSpeed(this.kind, Math.random())
    this.state = 'advance'
    this.grabbing = false
    this.manual = false
    this.swing = 0
    this.hitCooldown = 0
    this.slow = 1
    this.deadT = 0
    this.stun = 0
    this.gettingUp = false
    this.aware = 0
    this.heardS = 0
    this.howl = 0
    this.pinning = false
    this.charge = null
    this.chargeCool = 0
    this.setBrute(false)
    if (this.sacks) this.sacks.visible = true
    this.c.model.position.z = 0
    restoreLimbs(this.c, this.limbs)
    const arm = this.kind === 'tank' ? ZOMBIES.arm.tank : ZOMBIES.arm.normal, leg = this.kind === 'tank' ? ZOMBIES.leg.tank : ZOMBIES.leg.normal
    this.limbHp = { upperarm_l: arm, upperarm_r: arm, forearm_l: arm * 0.8, forearm_r: arm * 0.8, thigh_l: leg, thigh_r: leg, shin_l: leg * 0.8, shin_r: leg * 0.8 }
    this.setCrawl(this.kind === 'crawler')
    this.fallT = 1
    this.react.reset(this.c.model)
    this.rag?.reset()
    this.body.mixer.stopAllAction() // a reused zombie's death clip must not stay mixed into its walk
    this.body.current = ''
    this.loco()
    this.prepareLook() // the .lod/.far meshes arrive after the first spawn
    this.c.root.visible = true
  }

  /** Moonlit rim (Realism Stage 1) and dead skin (Stage 4) on every mesh, the .lod/.far ones included. */
  prepareLook(): void {
    applyRim(this.c.root)
    applyFlesh(this.c, 'dead')
  }

  /** Knocked flat for `secs` (the trench club, Step 42): no walking or swinging until it's up again. */
  knockDown(secs: number): void {
    if (this.crawling) { this.hitCooldown = Math.max(this.hitCooldown, secs * 0.6); return }
    this.stun = this.stunLen = secs
    this.hitCooldown = Math.max(this.hitCooldown, secs)
    this.swing = 0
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

  update(dt: number, cam: THREE.Camera, swarm = false): void {
    // Keep the settled pose without solving hands, feet and bones on every frame.
    if (swarm && !this.alive && this.deadT>3 && !this.rag?.used) { this.deadT+=dt; return }
    this.time += dt
    const ww=swarm && this.c.meta.id.startsWith('zombie_ww_')
    if(this.grabbing)this.c.model.position.set(0,0,0)
    this.camDist = this.pos.distanceTo(cam.position)
    if (!swarm || FEET.tier() === 'high') updateDetail(this.c, cam, 7, 24)
    else updateDetail(this.c, cam, 4, 13)
    const L = this.limbs.lost
    this.hitCooldown = Math.max(0, this.hitCooldown - dt)
    if (this.swing > 0) {
      this.swing -= dt
      if (this.swing <= 0 && this.alive) this.loco()
    }
    const uprightSwarm=ww && this.alive && !this.manual && !this.crawling && this.stun<=0
    const trip=uprightSwarm && this.swing<=0 && (this.steerX||this.steerZ) ? stumble(this.time,this.seed) : 0
    const thrust=uprightSwarm && this.swing>0 ? ease((.72-this.swing)/.28)*ease(this.swing/.38) : 0
    if(ww && this.alive && this.camDist<14)
      setJaw(this.c,Math.min(1,.42+.21*Math.sin(this.time*5+this.seed*18)+.32*trip+.61*thrust))
    if (this.alive && !this.manual) {
      // walk (or crawl) where the horde steers it (model faces +z; heading turns it)
      const legs = (L.has('thigh_l') || L.has('shin_l') ? 0 : 1) + (L.has('thigh_r') || L.has('shin_r') ? 0 : 1)
      let sp = this.crawling ? (this.kind === 'crawler' ? ZOMBIES.crawl.crawler : ZOMBIES.crawl.other) * (legs === 0 ? 0.8 : 1) : this.speed
      if (this.swing > 0) sp *= 0.15
      sp *= this.slow * this.react.slow * (1-.57*trip)
      if (this.burn > 0) sp *= FLAME.panic
      if (this.stun > 0) sp = 0
      // crawlers pull in surges
      const surge = this.crawling ? 0.45 + 0.55 * Math.max(0, Math.sin(this.time * 2.2 + this.seed * 6)) : 1
      let sx = this.steerX, sz = this.steerZ
      if (this.burn > 0) { const a = Math.sin(this.time * 3.1 + this.seed * 20) * FLAME.lurch, c = Math.cos(a), s = Math.sin(a); sx = this.steerX * c - this.steerZ * s; sz = this.steerX * s + this.steerZ * c }
      this.pos.x += sx * sp * surge * dt
      this.pos.z += sz * sp * surge * dt
      this.pos.y = groundAt(this.pos.x, this.pos.z)
      if (this.steerX || this.steerZ) {
        const want = Math.atan2(this.steerX, this.steerZ)
        let d = want - this.heading
        d = Math.atan2(Math.sin(d), Math.cos(d))
        this.heading += THREE.MathUtils.clamp(d, -4 * dt, 4 * dt)
      }
    } else if (!this.alive) this.deadT += dt
    this.c.root.rotation.y = this.heading
    // far away or (phones) off screen: animate every third frame (with the time saved up) to save phone CPU
    this.frameNo++
    this.skipDt += dt
    if (!this.grabbing && (this.camDist > 45 || isUnseen(this.c)) && this.frameNo % 3 !== 0) return
    dt = this.skipDt
    this.skipDt = 0
    if (!this.alive && this.rag?.used) {
      // Realism Stage 5: limp; the physics poses the bones (it freezes once the body is still)
      this.rag.update(dt)
      holdSevered(this.c, this.limbs)
      poseHands(this.body, dt, this.camDist, 'limp')
      return
    }
    if (this.crawling) {
      // tip over onto the front over half a second
      this.fallT = Math.min(1, this.fallT + dt * 2.2)
      const k = this.crawlClip ? 0 : this.fallT * this.fallT
      this.c.model.rotation.x = k * 1.42
      this.c.model.position.set(0, k * 0.16, -k * 0.95)
      if (this.alive && this.swing <= 0 && this.body.current !== (this.crawlClip ? 'Zombie_Crawl' : 'Idle_Loop')) this.playCrawl()
    }
    // the Stalker runs low, tipped forward (Step 53)
    if (this.kind === 'stalker' && this.alive && !this.crawling && this.stun <= 0) this.c.model.rotation.x = STALKER.lean * (this.manual ? 0.4 : 1)
    if (this.alive && !this.manual && !this.crawling && this.swing <= 0 && this.stun <= 0) walkGait(this.body, Math.hypot(this.steerX, this.steerZ) * this.speed * this.slow, this.lurch)
    this.body.update(dt)
    holdSevered(this.c, this.limbs)
    const arms = { l: L.has('upperarm_l') || L.has('forearm_l'), r: L.has('upperarm_r') || L.has('forearm_r') }
    if (this.alive && this.crawling && this.swing <= 0 && !this.crawlClip) crawl(this.body, this.time, this.seed, arms)
    else if (this.alive && !this.grabbing && this.swing <= 0 && !this.gettingUp) {
      if (this.lurch) shamble(this.body, this.time, this.seed, 0, arms, 0) // Realism Stage 10: head loll and sway only
      else shamble(this.body, this.time, this.seed, this.kind === 'runner' ? 0.45 : this.kind === 'stalker' ? 0.3 : 1, arms)
    }
    if (this.howl > 0) { this.howl = Math.max(0, this.howl - dt); if (this.alive && !this.crawling) howlPose(this.body, this.time, Math.min(1, this.howl / 0.3, (HOWLER.scream - this.howl) / 0.25 + 0.2)) }
    if (this.alive && !this.grabbing) zombieLife(this.body, dt, cam.position, { camDist: this.camDist, crawling: this.crawling, swinging: this.swing > 0, walking: !this.manual && Math.hypot(this.steerX, this.steerZ) * this.slow > 0.05, runner: this.kind === 'runner', armsGone: arms }) // Characters: each zombie's own way of moving
    if(uprightSwarm && this.camDist<16)surgePose(this.body,this.seed,trip,thrust)
    if (this.flinch > 0) {
      // a quick jolt of the upper body away from the shot
      this.flinch = Math.max(0, this.flinch - dt * 5)
      this.body.twist('spine_02', this.flinchDir, this.flinch * 0.35)
    }
    this.react.update(dt, this.body, this.c.root, this.c.model, !this.manual, !this.crawling)
    if (this.stun > 0 && this.crawling) this.stun = 0 // lost a leg while down: it crawls (its own pose)
    if (this.stun > 0) {
      // knocked flat: over onto its back fast, lie there, get up over the last third
      this.stun = Math.max(0, this.stun - dt)
      const u = 1 - this.stun / this.stunLen
      // Realism Stage 10: the last part is the LayToIdle clip (on its back, sits up, stands) instead of tipping
      // the stiff body back up; the code tip fades out over the clip's first moment while the clip fades in
      const up = Math.min(LURCH.getUp, this.stunLen * LURCH.getUpShare)
      if (this.alive && !this.gettingUp && this.stun > 0 && this.stun <= up && this.body.action('LayToIdle')) {
        this.gettingUp = true
        this.swing = 0
        this.body.playOnce('LayToIdle', 0.1, 1.53 / up)
      }
      const k = !this.alive ? 0 : this.gettingUp ? Math.max(0, 1 - (up - this.stun) / 0.1) : Math.min(1, u / 0.12, (1 - u) / 0.32)
      const e = k * k * (3 - 2 * k)
      this.c.model.rotation.x = -e * 1.3
      this.c.model.position.z = e * 0.25
      this.c.model.position.y += e * 0.1
      if (this.stun <= 0 || !this.alive) { this.stun = 0; if (this.alive) { this.c.model.rotation.x = 0; this.c.model.position.z = 0; if (this.gettingUp) this.loco() } this.gettingUp = false }
    }
    if(uprightSwarm) {
      this.c.model.position.y-=.085*trip+.055*thrust
      this.c.model.position.z=.24*thrust
    }
    // feet on the uneven mud (gait.ts); close ones only, where you can see the feet
    if (!this.crawling && this.camDist < FEET.range[FEET.tier()]) plantFeet(this.body, groundAt, this.pos.y, this.react.baseY-.085*trip-.055*thrust, this.alive && !this.manual && !this.gettingUp ? 1 : 0, dt)
    if (!this.alive && !this.crawling) settleCorpse(this.body, groundAt, dt) // Characters: dead over a drop tip down onto the ground
    poseHands(this.body, dt, this.camDist, !this.alive ? 'limp' : this.swing > 0 || this.grabbing ? 'grab' : 'claw') // Characters: clawing hands
    // Realism Stage 5: the clip starts the fall, a moment later the body goes limp (from this frame's pose)
    if (!this.alive && !this.crawling && RAGDOLL.on && this.stun <= 0 && this.camDist < RAGDOLL.range && this.deadT < RAGDOLL.delay + 0.3) {
      const r = (this.rag ??= new Ragdoll(this.c, groundAt))
      if (this.deadT >= RAGDOLL.delay) r.start(this.ragPush)
      else r.track(dt)
    }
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
      this.rag?.nudge(this.chest(_rag), dir, amount)
      return { result: 'hit', severed }
    }
    this.flinch = 1
    this.flinchDir.set(dir.z, 0, -dir.x).normalize()
    this.ragPush.set(dir.x, 0, dir.z).normalize().multiplyScalar(RAGDOLL.kick * Math.min(1.2, amount / 110)).setY(0.25)
    this.react.hit(dir, amount, part, this.kind === 'tank' ? 2.5 : this.kind === 'runner' ? 0.85 : 1)
    if (part === 'head') {
      // the Howler's thin skull always goes (Step 50)
      if ((headPops || this.kind === 'howler') && settings.gore === 'full') severed.push(...sever(this.c, this.limbs, 'head'))
      this.die()
      return { result: 'head', severed }
    }
    if (part === 'torso' || part === 'pelvis') this.hp -= amount
    else { this.hp -= amount * ZOMBIES.limbShare; this.hurtLimb(part, amount, severed) }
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
    setEyeGlint(this.c, false)
    setJaw(this.c,.36)
    if(!this.crawling)this.c.model.position.z=0
    this.alive = false
    this.deadT = 0
    this.pinning = false
    if (this.kind === 'stalker' && !this.crawling) this.c.model.rotation.x = 0
    if (!this.crawling) this.react.fall(this.body, this.heading)
  }

  /** Armour on or off (Step 54): on, every piece goes back on at full health. */
  setBrute(on: boolean): void {
    this.brute = on && !!this.pieces
    this.armour = {}
    if (!this.pieces) return
    Zombie.falls?.restore(this.pieces)
    for (const id of ARMOUR_IDS) { this.pieces[id].mesh.visible = this.brute; if (this.brute) this.armour[id] = BRUTE.armour[id].hp }
  }

  /** A bullet or a blow on `part`: if armour covers it, the steel takes it (and maybe comes off); null if not. */
  armourHit(part: string, amount: number, dir: THREE.Vector3): ArmourId | null {
    if (!this.brute || !this.alive || !this.pieces) return null
    const id = coverOf(this.armour, part)
    if (!id) return null
    const r = hitArmour(this.armour[id] ?? 0, amount)
    this.armour[id] = r.left
    this.flinch = Math.max(this.flinch, 0.35)
    this.flinchDir.copy(dir)
    if (r.off) Zombie.falls?.drop(this.pieces[id], dir)
    return id
  }

  /** Corpses sink into the mud after a while (so the field doesn't fill up). Returns true when gone. */
  sink(dt: number): boolean {
    this.c.root.position.y -= dt * 0.12
    if (this.c.root.position.y < groundAt(this.pos.x, this.pos.z) - 0.6) { this.c.root.visible = false; this.rag?.stop(); return true }
    return false
  }
}
