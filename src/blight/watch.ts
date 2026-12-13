// Blighthold Step 116 (The Watch, your militia), Realism stage 13: the knight's armed company fights beside you.
// A small copy of the idea of Fogline's squad (squad.ts is not touched): each man-at-arms keeps a place in a loose
// escort behind the knight (Follow) or stays where he was told (Hold), breaks off to fight any of the dead that come
// near, swings his sword with the same clips as the knight, and can be knocked down (he gets up again after a while,
// sooner with the knight beside him). They wear their Step 52.5 loadouts (kit.ts). Original names and lines.
import * as THREE from 'three'
import { loadCharacter, type Character } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { playStride, strideFor, breathe } from '../engine/gait.ts'
import { poseHands } from '../engine/hands.ts'
import { wearKit, kitCatchUp, loadoutFor } from './kit.ts'
import { armWithSword, HERO } from './hero.ts'
import { CharacterLod } from './lod.ts'
import type { Tracker } from './memory.ts'
import type { Dead } from './dead.ts'
import type { PartId } from '../game/limbs.ts'

export const WATCH = {
  /** Who turns out (Step 28 cast ids) and what each is called. */
  members: [
    { id: 'watch_captain', name: 'Edda' },
    { id: 'watch_spear_1', name: 'Osk' },
    { id: 'watch_spear_2', name: 'Maud' },
    { id: 'watch_spear_3', name: 'Tobin' },
    { id: 'watch_crossbow_1', name: 'Brannoc' },
  ],
  /** Escort places behind the knight: [right, back] in metres. */
  // abreast of the knight, out of the follow camera (it sits ~2.5 m behind)
  slots: [[-1.8, 0.2], [1.8, 0.2], [-3.1, 0.9], [3.1, 0.9], [-4.3, 1.6]] as [number, number][],
  /** Go for the dead within this distance of themselves, but no further than `leash` from the knight (Follow). */
  engage: 8, leash: 13,
  /** Sword reach (m), seconds between swings, damage per cut (the knight's is HERO.damage), chance a cut takes the head. */
  reach: 1.45, every: 1.25, damage: 44, headChance: 0.12,
  /** Paces (m/s): walking to their place, jogging into a fight. */
  walk: 1.5, jog: 3.4,
  /** Health; down for this long (s) unless the knight stands by them (then `helpUp`). */
  hp: 140, down: 18, helpUp: 2.5, regen: 4,
  /** Keep this far from each other and from the knight. */
  apart: 0.85,
}

/** Short original call-outs (shown at the bottom of the screen, not too often). */
const LINES = {
  engage: ['To me! They come!', 'Here, the dead!', 'Close up, close up!', 'Steel, lads!'],
  kill: ['Down you go.', 'That one stays down.', 'Got him.', 'Another for the pit.'],
  down: ['I\'m down!', 'Help me up!', 'They have me!'],
  up: ['On my feet.', 'Still here.', 'Thank you, sir.'],
  hold: ['Holding here.', 'We hold.'],
  follow: ['With you, sir.', 'Behind you.'],
}

type Mode = 'follow' | 'hold'

export class WatchMember {
  readonly body: Body
  hp = WATCH.hp
  alive = true
  /** Knocked down: seconds left on the ground. */
  downT = 0
  heading = 0
  target: Dead | null = null
  holdAt = new THREE.Vector3()
  private swingT = -1
  private swingLen = 1
  private hitDone = false
  private cool = Math.random()
  private swingN = Math.floor(Math.random() * 3)
  lod: CharacterLod | null = null
  lodDist: readonly number[] = [7, 24]
  camDist = 0
  kills = 0

  constructor(readonly c: Character, readonly name: string, readonly slot: number) {
    this.body = new Body(c)
    this.body.play('Sword_Idle', 0)
  }

  get pos(): THREE.Vector3 { return this.c.root.position }
  get up(): boolean { return this.alive && this.downT <= 0 }
  get swinging(): boolean { return this.swingT >= 0 }

  /** Start a cut at the target. */
  private swing(): void {
    const clips = ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Attack']
    const clip = clips[this.swingN++ % clips.length]
    const speed = 1.15 + Math.random() * 0.2
    this.body.playOnce(clip, 0.1, speed)
    this.swingLen = (this.body.action(clip)?.getClip().duration ?? 1) / speed
    this.swingT = 0
    this.hitDone = false
  }

  /** Knocked down (health gone). */
  fall(): void {
    this.downT = WATCH.down
    this.swingT = -1
    this.body.playOnce('Death01', 0.15, 1)
  }

  private rise(): void {
    this.hp = WATCH.hp * 0.6
    this.body.playOnce('LayToIdle', 0.2, 1.4)
    this.swingT = 0; this.swingLen = 1.6; this.hitDone = true // the get-up counts as a busy move
  }

  /**
   * One frame. `want`: where to stand (or null in a fight); `cut` is called when a swing reaches the target.
   * Returns a call-out kind when something worth saying happened.
   */
  update(dt: number, cam: THREE.Camera, want: THREE.Vector3, face: number, cut: (m: WatchMember, d: Dead) => void, knightNear: boolean, move: (m: WatchMember, dx: number, dz: number) => void): keyof typeof LINES | null {
    kitCatchUp(this.c) // late .lod / .far meshes get their kit before the LOD system sees them
    this.camDist = this.pos.distanceTo(cam.position)
    this.lod?.update(dt, this.camDist, this.lodDist)
    this.cool -= dt
    let said: keyof typeof LINES | null = null
    if (this.downT > 0) {
      this.downT -= dt * (knightNear ? WATCH.down / WATCH.helpUp : 1)
      if (this.downT <= 0) { this.rise(); said = 'up' }
      this.body.update(dt)
      poseHands(this.body, dt, this.camDist, 'limp')
      return said
    }
    this.hp = Math.min(WATCH.hp, this.hp + dt * WATCH.regen * (this.target ? 0 : 1))
    let speed = 0
    if (this.swingT >= 0) {
      this.swingT += dt
      const t = this.swingT / this.swingLen
      if (!this.hitDone && t > 0.42 && this.target) { this.hitDone = true; cut(this, this.target) }
      if (this.swingT >= this.swingLen) { this.swingT = -1; this.body.current = '' }
    }
    const d = this.target
    let goal: THREE.Vector3 | null = want
    if (d && d.alive) {
      const dx = d.pos.x - this.pos.x, dz = d.pos.z - this.pos.z, dist = Math.hypot(dx, dz)
      this.turn(Math.atan2(dx, dz), dt, 10)
      if (dist > WATCH.reach) goal = d.pos
      else {
        goal = null
        if (this.swingT < 0 && this.cool <= 0) { this.swing(); this.cool = WATCH.every * (0.85 + Math.random() * 0.3) }
      }
    }
    if (goal && this.swingT < 0) {
      const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, dist = Math.hypot(dx, dz)
      const stop = d ? WATCH.reach * 0.85 : 0.35
      if (dist > stop) {
        const pace = d ? WATCH.jog : dist > 4 ? WATCH.jog : Math.min(WATCH.walk, dist * 1.2 + 0.4)
        speed = pace
        const step = Math.min(dist - stop, pace * dt)
        move(this, (dx / dist) * step, (dz / dist) * step)
        if (!d) this.turn(Math.atan2(dx, dz), dt, 7)
      } else if (!d) this.turn(face, dt, 4)
    }
    this.c.root.rotation.y = this.heading
    if (this.swingT < 0) {
      const s = strideFor(speed)
      if (s) playStride(this.body, s.clip, 0.2, s.ts)
      else this.body.play('Sword_Idle', 0.3)
    }
    this.body.update(dt)
    if (this.swingT < 0) breathe(this.body, dt)
    poseHands(this.body, dt, this.camDist, 'relaxed', 'grip')
    return said
  }

  private turn(want: number, dt: number, rate: number): void {
    let a = want - this.heading
    a = Math.atan2(Math.sin(a), Math.cos(a))
    this.heading += a * Math.min(1, dt * rate)
  }
}

/** The whole company: loading, orders, targets, and the cuts that land. */
export class Watch {
  members: WatchMember[] = []
  mode: Mode = 'follow'
  /** Bottom-of-screen call-out: the world shows it. */
  said: { text: string; t: number } | null = null
  private sayCool = 0
  kills = 0
  private readonly tmp = new THREE.Vector3()

  constructor(private t: Tracker, private scene: THREE.Object3D) {}

  async load(at: THREE.Vector3, yaw: number, prepare: (c: Character) => void, lod: { fade: boolean; dist: readonly number[]; onNew: (m: THREE.Object3D) => void }, stop: () => boolean = () => false, count = WATCH.members.length): Promise<void> {
    const base = import.meta.env.BASE_URL
    await Promise.all(WATCH.members.slice(0, count).map(async (w, i) => {
      const c = await loadCharacter(`${base}blight/models/${w.id}.json`, { lod: true })
      if (stop()) return // Thornwick was left while they loaded: nothing of theirs is kept
      const l = loadoutFor(w.id)
      if (l) wearKit(c, l)
      armWithSword(c, this.t)
      this.t.add(this.scene, c.root)
      prepare(c)
      const m = new WatchMember(c, w.name, i)
      m.lod = new CharacterLod(c, lod.fade, lod.onNew)
      m.lodDist = lod.dist
      const [r, b] = WATCH.slots[i % WATCH.slots.length]
      m.pos.set(at.x + Math.cos(yaw) * r + Math.sin(yaw) * b, at.y, at.z - Math.sin(yaw) * r + Math.cos(yaw) * b)
      m.heading = yaw + Math.PI
      m.holdAt.copy(m.pos)
      this.members[i] = m
    }))
  }

  /** Give an order (the HUD button): Follow me / Hold here. */
  order(mode: Mode): void {
    this.mode = mode
    for (const m of this.members) m.holdAt.copy(m.pos)
    this.say(this.members[0], mode === 'hold' ? 'hold' : 'follow', true)
  }

  private say(m: WatchMember | undefined, kind: keyof typeof LINES, force = false): void {
    if (!m || (!force && this.sayCool > 0)) return
    const l = LINES[kind]
    this.said = { text: `${m.name}: ${l[Math.floor(Math.random() * l.length)]}`, t: 0 }
    this.sayCool = 6
  }

  /**
   * One frame. `knight`: the player's position and facing (camera yaw: forward is -z at yaw 0); `dead`: the bodies;
   * `cut`: deal a cut (the world applies damage, gore and the kill count); `move`: slide a member along walls.
   */
  update(dt: number, cam: THREE.Camera, knight: THREE.Vector3, yaw: number, dead: Dead[], cut: (d: Dead, part: PartId, amount: number, from: THREE.Vector3) => boolean, move: (m: WatchMember, dx: number, dz: number) => void): void {
    this.sayCool -= dt
    if (this.said) this.said.t += dt
    // the knight faces -z at yaw 0: his "back" is +z rotated by yaw
    const face = yaw + Math.PI
    let fought = false
    this.members.forEach((m, i) => {
      if (!m) return
      // pick (or keep) a target: the nearest living one in reach of this man and not too far from the knight
      if (m.target && (!m.target.alive || m.target.pos.distanceTo(m.pos) > WATCH.engage * 1.3)) m.target = null
      if (!m.target || (m.target && m.target.pos.distanceTo(m.pos) > 2.5)) {
        let best: Dead | null = null, bd = WATCH.engage
        for (const d of dead) {
          if (!d.alive) continue
          const dd = Math.hypot(d.pos.x - m.pos.x, d.pos.z - m.pos.z)
          const fromKnight = Math.hypot(d.pos.x - knight.x, d.pos.z - knight.z)
          if (dd < bd && (this.mode === 'hold' || fromKnight < WATCH.leash)) { bd = dd; best = d }
        }
        if (best && !m.target && m.up) { fought = true; if (Math.random() < 0.5) this.say(m, 'engage') }
        m.target = best
      }
      // where to stand when not fighting
      const want = this.tmp
      if (this.mode === 'hold') want.copy(m.holdAt)
      else {
        const [r, b] = WATCH.slots[i % WATCH.slots.length]
        want.set(knight.x + Math.cos(yaw) * r + Math.sin(yaw) * b, knight.y, knight.z - Math.sin(yaw) * r + Math.cos(yaw) * b)
      }
      const near = Math.hypot(knight.x - m.pos.x, knight.z - m.pos.z) < 1.6
      const said = m.update(dt, cam, want, face, (mm, d) => {
        // the cut: head now and then, else the body or an arm; out of reach (it stepped back) = a miss
        if (Math.hypot(d.pos.x - mm.pos.x, d.pos.z - mm.pos.z) > WATCH.reach + 0.35) return
        const r = Math.random()
        const part: PartId = r < WATCH.headChance ? 'head' : r < 0.6 ? 'torso' : r < 0.8 ? 'forearm_l' : 'forearm_r'
        if (cut(d, part, WATCH.damage * (0.85 + Math.random() * 0.3), mm.pos)) { mm.kills++; this.kills++; this.say(mm, 'kill') }
      }, near, move)
      if (said) this.say(m, said, said === 'up')
      // keep apart (each other)
      for (const o of this.members) {
        if (!o || o === m || !o.up) continue
        const dx = m.pos.x - o.pos.x, dz = m.pos.z - o.pos.z, dd = Math.hypot(dx, dz)
        if (dd < WATCH.apart && dd > 1e-3) move(m, (dx / dd) * (WATCH.apart - dd) * 0.5, (dz / dd) * (WATCH.apart - dd) * 0.5)
      }
      const kx = m.pos.x - knight.x, kz = m.pos.z - knight.z, kd = Math.hypot(kx, kz)
      if (m.up && kd < WATCH.apart && kd > 1e-3) move(m, (kx / kd) * (WATCH.apart - kd) * 0.5, (kz / kd) * (WATCH.apart - kd) * 0.5)
    })
    void fought
  }

  /** One of the dead hits a man-at-arms. */
  hurt(m: WatchMember, dmg: number): void {
    if (!m.up) return
    m.hp -= dmg
    if (m.hp <= 0) { m.fall(); this.say(m, 'down', true) }
  }
}

/** The knight's sword damage, for comparison in tests and tuning. */
export const KNIGHT_DAMAGE = HERO.damage
