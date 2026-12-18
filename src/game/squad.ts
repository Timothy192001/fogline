// The other 24 soldiers on the line. Each stands on the fire step with a rifle, picks a zombie in
// front of them, aims (not perfectly), fires, works the bolt, reloads, shouts the odd call-out, and
// can be pulled down and killed. Far from the camera they think less often to save the phone's CPU.
import { biteCycle, RESCUE } from './rules/maul.ts'
import * as THREE from 'three'
import { bus, at } from './events.ts'
import { loadCharacter, updateDetail, type Character } from '../engine/character.ts'
import { applyFlesh } from './look-flesh.ts'
import { Body } from '../engine/body.ts'
import { dress } from './gear.ts'
import { rifleReady } from './poses.ts'
import { poseHands } from '../engine/hands.ts'
import { standGait, settleCorpse } from '../engine/gait.ts'
import { HitReact } from './reactions.ts'
import { SQUAD, REVIVE, squadHitChance, squadHitPart, squadDamage } from './rules/squad.ts'
import { manEffects, nerveHit, type Person } from './rules/people.ts'
import { SKILL, learn, levelOf, boost } from './rules/skills.ts'
import { ORDERS, followPace, type OrderId } from './rules/orders.ts'
import { TURNING, turnStep } from './rules/turning.ts'
import { NERVE, settle, drift, jolt } from './rules/nerve.ts'
import { buildGun } from './guns.ts'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { T, groundAt } from './map.ts'
import type { Zombie } from './zombie.ts'
import type { Defender } from './waves.ts'
import type { PartId } from './limbs.ts'
import type { Audio } from '../engine/audio.ts'
import type { Puffs } from './effects.ts'

export { SQUAD, REVIVE } from './rules/squad.ts'
import type { Gore } from './gore.ts'

// Realism stage 12: 'rb_soldier' is a Microsoft Rocketbox (MIT) person fitted to our skeleton (first in the line, so he stands nearest)
// Realism stage 14: three Rocketbox (MIT) men first, then the forge men, so most of the squad near you are the more real ones
// eb_soldier: the trial soldier built on the Elemental Bastions captain (tools/forge/eb_soldier.mjs)
const MODELS = ['eb_soldier', 'rb_soldier', 'rb_soldier_2', 'soldier_1', 'eb_soldier', 'rb_soldier_3', 'soldier_3', 'eb_soldier', 'soldier_5']
/** Step 77: the soldier model of the man at place `i` in the line. */
export const modelOf = (i: number): string => `models/${MODELS[i % MODELS.length]}.json`
const NAMES = ['Hale', 'Mercer', 'Okafor', 'Byrne', 'Novak', 'Lin', 'Ashdown', 'Pryce', 'Doyle', 'Tanner', 'Weir', 'Clegg', 'Fenn', 'Marsh', 'Rudd', 'Kemp', 'Lowe', 'Vance', 'Gibbs', 'Holt', 'Sykes', 'Bell', 'Crane', 'Dunn']
const STEP_Z = (T.front + T.stepEdge) / 2 + 0.05
/** How near (m) a man is drawn at full detail and how far before he's the simplest body: set by the quality tier
 *  (game.ts), nearer on a phone's Medium and Low. */
export const SQUAD_DETAIL = { near: 3.5, far: 14 }

const LINES = {
  wave: ['Here they come!', 'Stand to! Stand to!', 'Movement in the fog!', 'Fix your eyes front, lads!'],
  wire: ["They're on the wire!", 'At the wire!', 'Wire — they’re through the first belt!'],
  tank: ['Big one coming!', "That one's huge — pour it on!", 'Brute in the fog!'],
  reload: ['Reloading!', 'Changing clips!', 'Cover me, reloading!'],
  down: ['Man down!', "They've got {n}!", '{n}’s down!'],
  turned: ['{n} has turned!', "{n}'s turned! Shoot him!", "It's {n} — he's one of them!"],
  close: ["They're in the trench!", 'In the trench! On your left!', 'Bayonets — they’re in!'],
}

export interface Callout { who: string; text: string }

class Soldier implements Defender {
  readonly body: Body
  /** Where the rifle is (no meshes: all 24 rifles are drawn together by the squad). */
  readonly rifle = new THREE.Object3D()
  hp = SQUAD.hp
  alive = true
  target: Zombie | null = null
  // A counterattack continues until this man reaches his own firing position.
  advanceLine = -1
  departAt = 0
  takeCover=false
  struggling = 0
  covering = 0
  readonly coverAim = new THREE.Vector3(0,0,-1)
  private aimDir = new THREE.Vector3(0, 0, -1)
  private wantDir = new THREE.Vector3(0, 0, -1)
  ammo = SQUAD.mag
  nextShot = 2 + Math.random() * 4
  reloading = 0
  thinkT = Math.random() * 0.3
  readonly skill = SQUAD.skill[0] + Math.random() * (SQUAD.skill[1] - SQUAD.skill[0])
  deadT = 0
  private frameNo = Math.floor(Math.random() * 3)
  private skipDt = 0
  camDist = 0
  reported = false
  mourned = false
  /** Jolt when a zombie lands a blow (reactions.ts, Sound chat). */
  readonly react = new HitReact()
  /** Running to revive the player (Step 15): there, kneel for `REVIVE.time`, then back to his place. */
  /** Step 64: 'work': off the line for the night, hammering at a facility being built (till dawn). */
  errand: { to: THREE.Vector3; phase: 'go' | 'revive' | 'back' | 'work'; t: number; done: () => void } | null = null

  /** Step 74 (Last Stand): who he is (null: Hold the Line's plain rifleman), what his traits do, and his nerve. */
  person: Person | null = null
  fx = manEffects(undefined)
  nerve = 75
  nerveT = Math.random() * 0.5
  /** Step 78: bitten (0..1 to turning; -1 no); the chance a blow is a bite (set by the squad); bitten just now. */
  bitten = -1
  biteOdds = 0
  bitNow = false
  /** Step 76: an order: where he stands (a follower's spot is moved by the squad each frame) and which order. */
  post: { at: THREE.Vector3; order: OrderId; pace: number; retiring?: boolean } | null = null
  /** On his post (not walking to it). */
  get posted(): boolean { return !!this.post && Math.hypot(this.post.at.x - this.pos.x, this.post.at.z - this.pos.z) < (this.post.retiring ? .12 : .7) }
  private fleshN = -1
  constructor(readonly c: Character, public name: string, readonly home: THREE.Vector3) {
    dress(c, c.meta.gear ?? {})
    this.body = new Body(c)
    this.body.play('Idle_Loop')
    c.root.position.copy(home)
    c.root.rotation.y = Math.PI // face no-man's-land (-z)
  }

  get pos(): THREE.Vector3 { return this.c.root.position }

  hurt(dmg: number, from?: THREE.Vector3): void {
    if (!this.alive) return
    this.hp -= dmg * this.fx.hurtMul // Step 74: a Strong man takes less
    if (this.hp > 0 && this.bitten < 0 && Math.random() < this.biteOdds) { this.bitten = 0; this.bitNow = true } // Step 78
    if (from) this.react.hit(new THREE.Vector3(this.pos.x - from.x, 0, this.pos.z - from.z), dmg * 12, 'torso', 1.1)
    if (this.hp <= 0) {
      this.alive = false
      this.body.playOnce('Death01', 0.15, 1)
    }
  }

  chestPosition(out:THREE.Vector3):THREE.Vector3 {
    return this.c.bones.get('spine_03')?.getWorldPosition(out) ?? out.copy(this.pos)
  }

  faceAttack(at:THREE.Vector3):void {
    this.c.root.rotation.y=Math.atan2(at.x-this.pos.x,at.z-this.pos.z)
  }

  /** Muzzle point (world). */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    return this.rifle.localToWorld(out.set(0, 0.012, -0.68))
  }

  update(dt: number, cam: THREE.Camera): void {
    if(this.takeCover)this.c.model.position.y=0
    this.camDist = this.pos.distanceTo(cam.position)
    updateDetail(this.c, cam, SQUAD_DETAIL.near, SQUAD_DETAIL.far)
    // Realism Stage 4: own skin and wear; the .lod/.far meshes arrive later and are patched as they come
    const nMeshes = this.c.detail.low.length + this.c.detail.far.length
    if (nMeshes !== this.fleshN) { this.fleshN = nMeshes; applyFlesh(this.c, 'living') }
    if (!this.alive) {
      this.deadT += dt
      this.body.update(dt)
      // One shoulder tugs upward with the attacker's pull. Release as soon
      // as the grip breaks, even if the soldier has already fallen.
      if(this.struggling>RESCUE){
        const pull=biteCycle(this.struggling).pull
        const axis=this.coverAim.set(Math.cos(this.c.root.rotation.y),0,-Math.sin(this.c.root.rotation.y))
        this.body.twist('spine_02',axis,.17*pull)
        this.body.twist('neck_01',axis,-.12*pull)
      }
      settleCorpse(this.body, groundAt, dt) // Characters: slide off the fire step instead of lying in mid-air
      poseHands(this.body, dt, this.camDist, 'limp') // Characters: slack hands
      return
    }
    if (this.struggling>0) {
      this.body.play('Idle_Loop',.12)
      this.body.update(dt)
      const t=this.struggling
      const axis=this.coverAim.set(Math.cos(this.c.root.rotation.y),0,-Math.sin(this.c.root.rotation.y))
      const recoil=biteCycle(t).dive
      this.body.twist('spine_02',axis,-.2+.12*Math.sin(11*t)-.21*recoil)
      this.body.twist('neck_01',axis,-.22*Math.sin(8*t)-.24*recoil)
      for(const side of ['l','r']){
        axis.set(Math.sin(this.c.root.rotation.y),.2+.35*Math.sin(13*t+(side==='r'?2:0)),Math.cos(this.c.root.rotation.y))
        this.body.aim('upperarm_'+side,'lowerarm_'+side,axis,.9)
        this.body.aim('lowerarm_'+side,'hand_'+side,axis,.9)
      }
      poseHands(this.body,dt,this.camDist,'grab')
      return
    }
    if (this.errand) { this.runErrand(dt); return }
    this.covering = Math.max(0, this.covering - dt)
    if (this.covering > 0) this.wantDir.copy(this.coverAim)
    if (this.post && !this.posted) { this.walkTo(this.post.at, dt, this.post.pace); return } // Step 76: going to his post
    // aim swings toward the wanted direction (not instantly)
    this.aimDir.lerp(this.wantDir, Math.min(1, dt * 3 * this.skill)).normalize()
    // turn the body (model faces +z) to the aim, flattened
    const yaw = Math.atan2(this.aimDir.x, this.aimDir.z)
    let d = yaw - this.c.root.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.c.root.rotation.y += d * Math.min(1, dt * 4)
    // far away: animate every third frame
    this.frameNo++
    this.skipDt += dt
    if (this.camDist > 35 && this.frameNo % 3 !== 0) { this.placeRifle(); return }
    this.body.update(this.skipDt)
    standGait(this.body, this.c.root.rotation.y, this.skipDt)
    this.skipDt = 0
    const up = this.reloading > 0 ? 0.2 : 1
    const ad = this.reloading > 0 ? this.aimDir.clone().setY(-0.6).normalize() : this.aimDir
    if(this.takeCover && this.reloading>0 && this.camDist<15) {
      const phase=1-this.reloading/SQUAD.reload
      const duck=Math.min(1,phase*6,(1-phase)*6)
      const yaw=this.c.root.rotation.y
      const dir=this.coverAim
      this.c.model.position.y=-.29*duck
      this.body.twist('spine_02',dir.set(Math.cos(yaw),0,-Math.sin(yaw)),.32*duck)
      for(const side of ['l','r']){
        this.body.aim('thigh_'+side,'calf_'+side,dir.set(Math.sin(yaw),-1,Math.cos(yaw)),duck)
        this.body.aim('calf_'+side,'foot_'+side,dir.set(-Math.sin(yaw),-1,-Math.cos(yaw)),duck)
      }
      ad.y+=.24*Math.sin(phase*Math.PI*3)
    }
    rifleReady(this.body, ad, up)
    // head follows the aim
    this.body.aim('neck_01', 'Head', new THREE.Vector3(this.aimDir.x * 0.3, 1, this.aimDir.z * 0.3).normalize(), 0.5)
    this.react.update(dt, this.body, this.c.root, this.c.model, false)
    poseHands(this.body, dt, this.camDist, this.reloading > 0 ? 'loose' : 'grip', 'trigger') // Characters: fingers round the rifle
    this.placeRifle()
  }

  /** Realism stage 14: turn toward a heading at up to ~1.4 turns a second instead of snapping round. */
  private turnTo(yaw: number, dt: number): void {
    let d = yaw - this.c.root.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.c.root.rotation.y += THREE.MathUtils.clamp(d * Math.min(1, dt * 10), -9 * dt, 9 * dt)
  }

  /** Step 76: walk (jog) toward `to`. */
  private walkTo(to: THREE.Vector3, dt: number, pace: number): void {
    const dx = to.x - this.pos.x, dz = to.z - this.pos.z, d = Math.hypot(dx, dz)
    const step = Math.min(d, REVIVE.speed * pace * dt)
    if (d > 1e-4) { this.pos.x += (dx / d) * step; this.pos.z += (dz / d) * step; this.turnTo(Math.atan2(dx, dz), dt) }
    this.pos.y = groundAt(this.pos.x, this.pos.z)
    this.body.play('Jog_Fwd_Loop', 0.2, Math.min(1.4, pace))
    this.body.update(dt)
    if (this.advanceLine >= 0 || this.post?.retiring) {
      const firing = this.covering > 0
      if (firing) this.aimDir.lerp(this.coverAim, Math.min(1, dt*18)).normalize()
      else this.aimDir.set(Math.sin(this.c.root.rotation.y), -.32, Math.cos(this.c.root.rotation.y)).normalize()
      rifleReady(this.body, this.aimDir, firing ? 1 : .67)
      poseHands(this.body, dt, this.camDist, 'grip', 'trigger')
    } else poseHands(this.body, dt, this.camDist, 'loose')
    this.placeRifle()
  }

  /** Run to the downed player, kneel and patch him up, run back (Step 15). */
  private runErrand(dt: number): void {
    const e = this.errand!
    const goal = e.phase === 'back' ? this.home : e.to
    const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z
    const d = Math.hypot(dx, dz)
    const stop = e.phase === 'go' ? REVIVE.reach : 0.05
    if (e.phase === 'work') {
      // Step 64: kneel at the job and hammer (a bob of the back, a beat of the hammer every ~0.6 s)
      e.t += dt
      this.body.play('Idle_Loop', 0.25)
      this.body.update(dt)
      const ax = new THREE.Vector3(Math.cos(this.c.root.rotation.y), 0, -Math.sin(this.c.root.rotation.y))
      const beat = Math.max(0, Math.sin(e.t * 10.5))
      this.body.twist('spine_02', ax, 0.45 + beat * 0.18); this.body.twist('spine_03', ax, 0.25 + beat * 0.12)
      poseHands(this.body, dt, this.camDist, 'grip')
      this.placeRifle()
      return
    }
    if (e.phase !== 'revive' && d > stop) {
      const step = Math.min(d - stop, REVIVE.speed * dt)
      this.pos.x += (dx / d) * step
      this.pos.z += (dz / d) * step
      this.pos.y = groundAt(this.pos.x, this.pos.z)
      this.turnTo(Math.atan2(dx, dz), dt)
      this.body.play('Jog_Fwd_Loop', 0.2)
    } else if (e.phase === 'go') {
      e.phase = 'revive'; e.t = 0
      this.c.root.rotation.y = Math.atan2(e.to.x - this.pos.x, e.to.z - this.pos.z)
      this.body.play('Idle_Loop', 0.25)
    } else if (e.phase === 'revive') {
      e.t += dt
      if (e.t >= REVIVE.time) { e.phase = 'back'; e.done() }
    } else {
      this.pos.copy(this.home)
      this.c.root.rotation.y = Math.PI
      this.errand = null
      this.body.play('Idle_Loop', 0.25)
    }
    this.body.update(dt)
    // kneeling over him: bend down
    if (e.phase === 'revive') { const ax = new THREE.Vector3(Math.cos(this.c.root.rotation.y), 0, -Math.sin(this.c.root.rotation.y)); this.body.twist('spine_02', ax, 0.5); this.body.twist('spine_03', ax, 0.3) }
    poseHands(this.body, dt, this.camDist, 'loose')
    this.placeRifle()
  }

  /** The rifle sits in the right hand and points along the aim (or down while reloading). */
  private placeRifle(): void {
    const hand = this.c.bones.get('hand_r')
    const handL = this.c.bones.get('hand_l')
    if (!hand || !handL) return
    const a = hand.getWorldPosition(new THREE.Vector3())
    const b = handL.getWorldPosition(new THREE.Vector3())
    // rifle runs from the right hand through the left hand
    const dir = b.clone().sub(a)
    if (dir.lengthSq() < 1e-4) dir.copy(this.aimDir)
    dir.normalize()
    this.rifle.position.copy(a).addScaledVector(dir, -0.08)
    this.rifle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir)
    this.rifle.updateMatrix()
    this.rifle.matrixWorld.copy(this.rifle.matrix)
  }

  setWant(dir: THREE.Vector3): void {
    this.wantDir.copy(dir).normalize()
  }
}

/** Reviving the downed player (Step 15). Tim: change these. */

export class Squad {
  readonly men: Soldier[] = []
  /** Last Stand (Step 61): out of ammunition, the men fire this much as often. */
  fireMul = 1
  /** How hard the last nearby shell shook the line (0..~0.15 when it lands, fades over ~1.5 s). For the men's flinch. */
  blastK = 0
  /** A shell burst close by (game.ts, from the soundscape's artillery). */
  blast(k: number): void { this.blastK = Math.max(this.blastK, k) }
  onCallout: ((c: Callout) => void) | null = null
  private lastCall = -99
  private time = 0
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()
  private light = new THREE.PointLight(0xffb060, 0, 10, 1.6)
  private wireCalled = -99
  /** All the rifles in two draws (wood, steel), placed per soldier each frame. */
  private rifles: THREE.InstancedMesh[] = []

  constructor(private scene: THREE.Scene, private audio: Audio, private puffs: Puffs, private gore: Gore) {
    scene.add(this.light)
  }

  private makeRifles(n: number): void {
    const model = buildGun('rifle', { lite: true }) // the men's rifles: a light model (248 triangles), seen from metres away
    model.parts.clip.visible = false
    model.root.updateMatrixWorld(true)
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
    model.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !o.visible || !o.parent?.visible) return
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld)
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k)
      if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
      const mat = m.material as THREE.Material
      if (!byMat.has(mat)) byMat.set(mat, [])
      byMat.get(mat)!.push(g)
    })
    for (const [mat, gs] of byMat) {
      const im = new THREE.InstancedMesh(mergeGeometries(gs, false)!, mat, n)
      im.frustumCulled = false
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.scene.add(im)
      this.rifles.push(im)
    }
  }

  /** Load the line: 24 soldiers along the fire step, leaving a gap round the player at x = 0. */
  async load(count = SQUAD.men, lean = false): Promise<void> {
    const xs: number[] = []
    // a little more crowded near the middle, gaps by the ladders
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1
      const k = Math.floor(i / 2)
      let x = side * (2.2 + k * 4.4 + (Math.random() - 0.5) * 1.2)
      for (const lx of [...T.ladders, ...T.over]) if (Math.abs(x - lx) < 0.8) x += 1.2
      xs.push(THREE.MathUtils.clamp(x, T.x0 + 1, T.x1 - 1))
    }
    await Promise.all(xs.map(async (x, i) => {
      const c = await loadCharacter(lean ? 'models/soldier_1.json' : `./models/${MODELS[i % MODELS.length]}.json`, { lod: true })
      const s = new Soldier(c, NAMES[i % NAMES.length], new THREE.Vector3(x, T.step, STEP_Z))
      this.scene.add(c.root)
      this.men.push(s)
    }))
    this.makeRifles(this.men.length)
  }

  onVolley?: (origin:THREE.Vector3,target:THREE.Vector3)=>void

  say(kind: keyof typeof LINES, who?: Soldier, n?: string): void {
    if (this.time - this.lastCall < 3.5) return
    const alive = this.men.filter((m) => m.alive)
    const s = who ?? alive[(Math.random() * alive.length) | 0]
    if (!s) return
    const list = LINES[kind]
    const text = list[(Math.random() * list.length) | 0].replace('{n}', n ?? 'him')
    this.lastCall = this.time
    this.onCallout?.({ who: s.name, text })
  }

  update(dt: number, cam: THREE.Camera, zombies: Zombie[]): void {
    this.time += dt
    this.blastK = Math.max(0, this.blastK - dt * 0.1)
    this.light.intensity = Math.max(0, this.light.intensity - dt * 600)
    for (const s of this.men) {
      if (s.post?.order === 'follow' && this.leader) { const d = Math.hypot(s.pos.x - this.leader.x, s.pos.z - this.leader.z); this.leader.spot(s.post.at); s.post.pace = followPace(d) }
      if (s.post?.order === 'back' && s.posted) { s.post = null; s.c.root.rotation.y = Math.PI }
      s.update(dt, cam)
      if (s.alive) this.bite(s, dt)
      if (s.person && !s.alive && !s.mourned) { s.mourned = true; this.mourn(s) }
      if (!s.alive || s.errand || s.struggling) continue
      if(s.target?.grabbing)s.target=null
      const moving = s.post && !s.posted
      if (moving && s.advanceLine < 0) continue
      if (s.person && (s.nerveT -= dt) <= 0) { s.nerveT = 0.5; this.steady(s, zombies) }
      // thinking: far soldiers less often
      s.thinkT -= dt
      if (s.thinkT <= 0) {
        s.thinkT = s.camDist > 30 ? 0.4 : 0.15
        this.choose(s, zombies)
      }
      // reloading
      if (s.reloading > 0) {
        s.reloading -= dt
        if (s.reloading <= 0) s.ammo = SQUAD.mag
        continue
      }
      s.nextShot -= dt * this.fireMul * (this.ceased ? 0 : 1) * (s.post?.order === 'gun' ? ORDERS.gunRate : 1) // Step 76: cease fire; a man on a machine gun
      if (s.target && s.target.alive && s.nextShot <= 0) {
        s.coverAim.copy(s.target.pos).sub(s.pos).normalize()
        s.covering = .38
        this.fire(s)
      }
    }
    // rifles follow the hands (hidden for the dead)
    const zero = new THREE.Matrix4().makeScale(0, 0, 0)
    for (const im of this.rifles) {
      this.men.forEach((s, i) => im.setMatrixAt(i, s.alive && !s.struggling && s.c.root.visible ? s.rifle.matrixWorld : zero))
      im.instanceMatrix.needsUpdate = true
    }
    // shout when they reach the wire or get in
    for (const z of zombies) {
      if (!z.alive) continue
      if (z.state === 'advance' && Math.abs(z.pos.z - T.wire[2]) < 0.6 && this.time - this.wireCalled > 25) { this.wireCalled = this.time; this.say('wire') }
      if (z.state === 'trench' && Math.random() < dt * 0.05) this.say('close')
    }
  }

  // Share the soldier's ammunition, reload clock and muzzle effects with distant targets.
  cover(s: Soldier, shoot: (origin:THREE.Vector3, dir:THREE.Vector3, pushing:boolean)=>boolean): void {
    if (s.reloading>0 || s.nextShot>0 || s.errand || this.ceased || s.target?.alive) return
    const muzzle = s.muzzle(this.v)
    const pushing = s.advanceLine >= 0
    s.nextShot = .25 + Math.random()*.15
    if (!shoot(muzzle, s.coverAim, pushing)) return
    s.setWant(s.coverAim)
    s.covering = .42
    s.nextShot = 1.6 + Math.random()*1.3
    if (--s.ammo <= 0) s.reloading = SQUAD.reload
    if (s.camDist < 14) {
      this.light.position.copy(muzzle)
      this.light.intensity = 19
      this.puffs.burst(muzzle, s.coverAim, {count:2, speed:1.5, spread:.35, size:[.1,.55], life:.65, alpha:.15, color:0x81776b, drag:2, grav:0})
    }
  }

  /** Pick a zombie: closest in front, within ~25 m to the side, inside the fog's reach. */
  private choose(s: Soldier, zombies: Zombie[]): void {
    let best: Zombie | null = null, bestScore = Infinity
    for (const z of zombies) {
      if (!z.alive || z.grabbing) continue
      // behind the back wall (the trenches behind, the ground beyond): out of sight from the fire step
      if (z.pos.z > T.back + 0.3) continue
      const dx = z.pos.x - s.pos.x, dz = z.pos.z - s.pos.z
      const d = Math.hypot(dx, dz)
      if (d > SQUAD.range || Math.abs(dx) > 22 + d * 0.3) continue
      // in the trench and close counts first
      const score = d + (z.state === 'trench' ? -20 : z.state === 'tear' ? -10 : 0) + (z.kind === 'tank' ? -6 : 0) + (z.pinning ? -40 : 0) + (z === s.target ? -3 : 0)
      if (score < bestScore) { bestScore = score; best = z }
    }
    if (best !== s.target && best?.kind === 'tank' && Math.random() < 0.3) this.say('tank', s)
    s.target = best
    if (best) {
      best.chest(this.v)
      this.v2.copy(s.pos)
      this.v2.y += 1.45
      s.setWant(this.v.sub(this.v2))
    } else s.setWant(this.v.set(0, -0.05, -1))
  }

  private fire(s: Soldier): void {
    const z = s.target!
    s.ammo--
    s.nextShot = SQUAD.interval[0] + Math.random() * (SQUAD.interval[1] - SQUAD.interval[0])
    if (s.ammo <= 0) {
      s.reloading = SQUAD.reload
      if (Math.random() < 0.25) this.say('reload', s)
    }
    const m = s.muzzle(this.v)
    this.onVolley?.(m,z.pos)
    // sound (3D) and a puff of smoke; a flash of light when near the camera
    this.audio.play(s.post?.order === 'gun' ? 'mg' : 'rifle', { at: m, volume: 0.75, ref: 6, reverb: 0.25 })
    const fwd = this.v2.set(0, 0, -1).applyQuaternion(s.rifle.quaternion)
    this.puffs.burst(m, fwd, { count: 3, speed: 1.8, spread: 0.35, size: [0.1, 0.8], life: 1.8, alpha: 0.18, color: 0x6a6964, drag: 2.5, grav: 0.25 })
    if (s.camDist < 14) { this.light.position.copy(m); this.light.intensity = 30 }
    // did it hit? better close up, worse in fog, better if they've been aiming at this one a while
    const d = s.pos.distanceTo(z.pos)
    const p = squadHitChance(d, s.skill, z.crawling) * s.fx.hitMul * nerveHit(s.nerve) * (s.person ? boost('marks', levelOf(s.person.skills.marks)) : 1) // Step 74: a Sharpshooter hits more, a shaken man less; Step 75: Marksmanship
    if (Math.random() > p) return
    if (s.person) learn(s.person.skills, 'marks', SKILL.xp.squadHit) // Step 75: better with practice
    const r = Math.random()
    const where = squadHitPart(r)
    const part: PartId = where === 'limb' ? (['upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r', 'forearm_l', 'shin_r'] as PartId[])[(Math.random() * 6) | 0] : where
    const dir = z.pos.clone().sub(s.pos).setY(0).normalize()
    const dmg = squadDamage(where)
    const wasAlive = z.alive
    if (z.armourHit(part, dmg, dir)) { this.audio.play('ping', { at: z.chest(new THREE.Vector3()), volume: 0.7, ref: 4 }); return } // the Brute's steel (Step 54)
    const hit = z.damage(part, dmg, dir)
    if (wasAlive) {
      bus.emit('zombieHit', { kind: z.kind, part, weapon: 'rifle', by: 'squad', result: hit.result === 'head' || hit.result === 'kill' ? hit.result : 'hit', at: at(z.pos) })
      if (!z.alive) bus.emit('zombieKilled', { kind: z.kind, part, weapon: 'rifle', by: 'squad', head: part === 'head', at: at(z.pos) })
    }
    const pt = z.chest(new THREE.Vector3())
    this.gore.hit(pt, dir, part === 'head', part === 'torso' && z.camDist < 20 ? z.c : undefined) // wound mark on near bodies (gore.ts)
    if (hit.severed.length) {
      const first = hit.severed[0]
      this.gore.sever(first, pt, dir, z.stump(first), z.kind === 'howler')
    }
  }

  /** Step 78: bitten men turn (null: off). `nightSec`: Last Stand's night length; `stand`: Last Stand. */
  turning: { stand: boolean; nightSec: number } | null = null
  onTurn: ((at: THREE.Vector3, name: string) => void) | null = null

  /** Step 78: a bitten man's bite runs on; when it's done he turns. */
  private bite(s: Soldier, dt: number): void {
    s.biteOdds = this.turning ? TURNING.bite : 0
    if (s.bitNow) { s.bitNow = false; this.onCallout?.({ who: s.name, text: "I'm bitten!" }) }
    if (!this.turning || s.bitten < 0 || !s.alive) return
    s.bitten = turnStep(s.bitten, dt, this.turning.stand, this.turning.nightSec)
    if (s.person) s.person.bitten = s.bitten
    if (s.bitten < 1) return
    s.alive = false; s.hp = 0; s.reported = true; s.errand = null; s.post = null; s.deadT = 999
    s.c.root.visible = false
    if (s.person) delete s.person.bitten
    s.bitten = -1
    { const l = LINES.turned; this.onCallout?.({ who: this.men.find((m) => m.alive)?.name ?? s.name, text: l[(Math.random() * l.length) | 0]!.replace('{n}', s.name) }) }
    this.onTurn?.(s.pos.clone(), s.name)
  }

  /** Step 76: the section holding its fire (Cease fire), and where you are (a follower keeps up). */
  ceased = false
  leader: { x: number; z: number; spot: (out: THREE.Vector3) => THREE.Vector3 } | null = null

  /** Step 76: put a man on an order at `at` (follow: the squad moves his spot after you). */
  order(s: Soldier, order: OrderId, at: THREE.Vector3): void {
    if (order === 'follow') for (const m of this.men) if (m.post?.order === 'follow') m.post = null // one companion
    s.post = { at: at.clone(), order, pace: 1 }
    s.errand = null; s.target = null
  }

  /** Step 76: every man on an order walks back to his place in the line. */
  recallPosts(): string[] {
    const out: string[] = []
    for (const s of this.men) if (s.post && s.alive) { s.post = { at: s.home.clone(), order: 'back', pace: 1.2 }; out.push(s.name) }
    return out
  }

  /** Step 74 (Last Stand): the fog, the dark (set by the game each frame) and the lanterns, for the men's nerve. */
  mood = { fog: 0, dark: 0 }
  lanterns: THREE.Vector3[] = []

  /** Give the men their people (Last Stand), or make them plain riflemen again (null: Hold the Line). */
  setPeople(list: Person[] | null): void {
    this.men.forEach((s, i) => {
      const p = list?.[i] ?? null
      s.person = p
      s.name = p?.name ?? NAMES[i % NAMES.length]!
      s.fx = manEffects(p ?? undefined)
      s.nerve = p?.nerve ?? 75
      s.mourned = !s.alive
      s.post = null
      s.bitten = p?.bitten ?? -1
    })
    this.ceased = false
  }

  /** Every half second: a man's nerve drifts toward where the fog, the dark, Howlers, his wounds, his mates and the
   *  lanterns put it (his traits scale the bad). */
  private steady(s: Soldier, zombies: Zombie[]): void {
    let howler = Infinity
    for (const z of zombies) if (z.alive && z.kind === 'howler') howler = Math.min(howler, Math.hypot(z.pos.x - s.pos.x, z.pos.z - s.pos.z))
    let men = 0
    for (const m of this.men) if (m !== s && m.alive && Math.abs(m.pos.x - s.pos.x) < NERVE.menNear && Math.abs(m.pos.z - s.pos.z) < NERVE.menNear) men++
    const lantern = this.lanterns.some((l) => Math.hypot(l.x - s.pos.x, l.z - s.pos.z) < NERVE.lanternNear)
    const target = settle({ fog: this.mood.fog, dark: this.mood.dark, howler, health: s.hp / SQUAD.hp, men, lantern, badMul: s.fx.badMul })
    s.nerve = drift(s.nerve, target, 0.5)
    s.person!.nerve = s.nerve
  }

  /** A man fell: those near him are shaken. */
  private mourn(dead: Soldier): void {
    for (const m of this.men) if (m.alive && m.person && m.pos.distanceTo(dead.pos) < NERVE.diedNear) { m.nerve = jolt(m.nerve, 'manDied'); m.person.nerve = m.nerve }
  }

  /** Send the nearest free man (within REVIVE.range along the line) to revive the player at `at`.
   *  `done` runs when he has finished. Returns his name, or null if nobody can come. */
  sendMedic(at: THREE.Vector3, done: () => void): string | null {
    let best: Soldier | null = null, bestD = Infinity
    for (const s of this.men) {
      if (!s.alive || s.errand) continue
      const d = Math.abs(s.pos.x - at.x) + Math.abs(s.pos.z - at.z)
      if (d < bestD && d < REVIVE.range) { best = s; bestD = d }
    }
    if (!best) return null
    best.errand = { to: at.clone(), phase: 'go', t: 0, done }
    best.target = null
    return best.name
  }

  /** Step 64: take `n` men off the line for the night to build at `at` (facing the back wall, spread along it).
   *  They're there at once (sent back at dusk) and come back to the line at dawn. Returns their names. */
  sendWorkers(at: THREE.Vector3, n: number, wide: number): string[] {
    const free = this.men.filter((s) => s.alive && !s.errand)
    // the men furthest along the line go (the middle stays strong)
    free.sort((a, b) => Math.abs(b.home.x) - Math.abs(a.home.x))
    const out: string[] = []
    free.slice(0, n).forEach((s, k) => {
      const x = at.x + (n > 1 ? (k / (n - 1) - 0.5) * wide : 0)
      s.errand = { to: new THREE.Vector3(x, at.y, at.z), phase: 'work', t: k * 0.27, done: () => {} }
      s.target = null
      s.pos.set(x, at.y, at.z - 0.55)
      s.c.root.rotation.y = 0 // facing +z, the back wall
      out.push(s.name)
    })
    return out
  }

  /** Call a medic off (the player died or got up alone). */
  recallMedics(): void { for (const s of this.men) if (s.errand && s.errand.phase !== 'back' && s.errand.phase !== 'work') s.errand.phase = 'back' }

  /** Between waves: the dead are carried off and up to `n` fresh men come up the line. */
  reinforce(n: number): string[] {
    const back: string[] = []
    for (const s of this.men) {
      if (s.alive || n <= 0) continue
      n--
      s.alive = true
      s.hp = SQUAD.hp
      s.deadT = 0
      s.ammo = SQUAD.mag
      s.reloading = 0
      s.reported = false
      s.mourned = false
      s.bitten = -1
      s.c.root.position.copy(s.home)
      s.c.root.visible = true
      s.body.current = ''
      s.body.mixer.stopAllAction()
      s.body.play('Idle_Loop')
      back.push(s.name)
    }
    return back
  }

  /** Last Stand (Step 56): the men at these places in the squad are gone for good (carried off, not drawn). */
  lose(idx: readonly number[]): void {
    idx.forEach((i) => {
      const s = this.men[i]
      if (!s) return
      s.alive = false; s.reported = true; s.mourned = true; s.errand = null; s.deadT = 999
      s.c.root.visible = false
    })
  }

  /** Last Stand (Step 56): dawn. The dead are carried off, the living patched up and back at their posts.
   *  Step 65: `heal` gives a man's health after the day (wounds carry over; the Aid Post heals faster). */
  dawn(heal: (hp: number) => number = () => SQUAD.hp): void {
    const dead = this.men.flatMap((s, i) => (s.alive ? [] : [i]))
    this.lose(dead)
    for (const s of this.men) if (s.alive) { s.hp = Math.max(1, heal(s.hp)); s.ammo = SQUAD.mag; s.reloading = 0; s.errand = null; s.post = null; s.target = null; s.c.root.position.copy(s.home) }
    this.ceased = false
  }

  /** Report deaths for call-outs (call each frame after update). */
  checkLosses(): void {
    for (const s of this.men) {
      if (s.alive || s.reported) continue
      s.reported = true
      this.lastCall = -99 // always shout this one
      this.say('down', undefined, s.name)
    }
  }

  get aliveCount(): number { return this.men.filter((m) => m.alive).length }
}
