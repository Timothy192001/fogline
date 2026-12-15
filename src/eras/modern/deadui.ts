// Genre C11: drawing Holdfast's dead (deadsim.ts holds them as data). The nearest get a full body from a fixed pool
// (the phone caps of plan rule R5: CROWD.maxNear), everyone else is a far card from the A5 crowd atlas (one draw).
// Bodies are handed back to the pool when their zombie walks out of range or its corpse goes. C14: the bodies are the
// modern Forge models (recipes/genre/modern/), kept in groups so a riot officer comes back as an Armoured, a bloated
// worker as a Bloater and a crawler crawls. Also the Blight Nests (C11.2).
import * as THREE from 'three'
import { terrainAt } from './terrain.ts'
import { loadCharacter, setDetail, updateDetail, type Character } from '../../engine/character.ts'
import { poseHands } from '../../engine/hands.ts'
import { footToGround } from '../../engine/gait.ts'
import { Body } from '../../engine/body.ts'
import { movesOn, movesUrl, deadAlias, deadCrawlRate } from '../../engine/wwmoves.ts'
import { dress } from '../../game/gear.ts'
import { shamble, crawl, howlPose } from '../../game/poses.ts'
import { assign, fadeCards, CROWD, type CrowdTier } from '../../genre/crowdrules.ts'
import { bakeCrowd, FarCrowd, CROWD_LOOK } from '../../genre/crowd.ts'
import type { Tracker } from '../../genre/track.ts'
import { alive, sweep, type Dead } from './deadsim.ts'
import type { DeadId } from './dead.ts'
import type { Nest } from './outposts.ts'

/** Tim: the bodies used for Ridgeway's dead, by group (each kind takes a body from its group: kindGroup below), how
 *  many of the near-body pool each special group keeps, the far-card rows and the far-card budget. */
export const DEAD_LOOK = {
  bodies: {
    // Realism stage 14: mod_rb_dead_* = Microsoft Rocketbox (MIT) townsfolk, interleaved so they are half the dead
    civ: ['mod_rb_dead_1', 'mod_dead_jeans', 'mod_rb_dead_2', 'mod_dead_hoodie', 'mod_rb_dead_3', 'mod_dead_office', 'mod_rb_dead_4', 'mod_dead_jogger', 'mod_rb_dead_5', 'mod_dead_woman', 'mod_dead_shirt', 'mod_police'],
    riot: ['mod_riot_1', 'mod_riot_2'],
    bloater: ['mod_dead_worker'],
    crawler: ['mod_dead_crawler'],
  } as Record<BodyGroup, string[]>,
  keep: { riot: 2, bloater: 2, crawler: 2 },
  cards: ['mod_dead_jeans', 'mod_dead_hoodie', 'mod_dead_jogger', 'mod_riot_1'],
  maxCards: 700, // the Horde: hundreds at once (one draw call however many)
  /** at most this many of the near dead at full detail (the nearest); the rest use their simpler bodies */
  maxHigh: { low: 6, medium: 10, high: 24 } as Record<string, number>,
  /** step 5: how fast a body turns to its heading (1/s): walkers, runners */
  turn: [5, 9] as [number, number],
  url: (id: string) => `./eras/modern/models/${id}.json`,
}
export type BodyGroup = 'civ' | 'riot' | 'bloater' | 'crawler'
export const kindGroup = (k: DeadId): BodyGroup => k === 'crawler' ? 'crawler' : k === 'bloater' ? 'bloater' : k === 'armoured' || k === 'bulwark' ? 'riot' : 'civ'

interface Slot { c: Character; body: Body; d: Dead | null; seed: number; swung: boolean; hitT: number; died: boolean; group: BodyGroup; tip: number; /** the body's drawn facing, easing toward the sim's heading */ yaw: number }

export class DeadView {
  private slots: Slot[] = []
  private far: FarCrowd | null = null
  private time = 0
  ready = false

  private readonly t: Tracker
  private readonly root: THREE.Object3D
  readonly tier: CrowdTier

  constructor(t: Tracker, root: THREE.Object3D, tier: CrowdTier) { this.t = t; this.root = root; this.tier = tier }

  async load(renderer: THREE.WebGLRenderer): Promise<void> {
    // WW moves: the WW2 dead's clips under the old names
    const load = (id: string) => loadCharacter(DEAD_LOOK.url(id), movesOn() ? { lod: true, moves: movesUrl(), alias: deadAlias() } : { lod: true }).then((c) => { dress(c, c.meta.gear ?? {}); this.t.track(c.root); return c })
    const bake = await Promise.all(DEAD_LOOK.cards.map(load))
    if (this.t.disposed) return
    const atlas = bakeCrowd(this.t, renderer, bake)
    this.far = new FarCrowd(this.t, atlas, DEAD_LOOK.maxCards)
    this.root.add(this.far.mesh)
    const cap = CROWD.maxNear[this.tier]
    const plan: [BodyGroup, string][] = []
    for (const g of ['riot', 'bloater', 'crawler'] as const) for (let i = 0; i < DEAD_LOOK.keep[g]; i++) plan.push([g, DEAD_LOOK.bodies[g][i % DEAD_LOOK.bodies[g].length]])
    for (let i = 0; plan.length < cap; i++) plan.push(['civ', DEAD_LOOK.bodies.civ[i % DEAD_LOOK.bodies.civ.length]])
    const spare = new Map(bake.map((c, i) => [DEAD_LOOK.cards[i], c]))
    const made = await Promise.all(plan.map(([, id]) => { const c = spare.get(id); if (c) { spare.delete(id); return Promise.resolve(c) } return load(id) }))
    // the simpler bodies too, before the fight starts: a crowd that arrives before them draws every body at full detail
    await Promise.all(made.map((c) => c.detail.loaded))
    if (this.t.disposed) return
    for (const c of spare.values()) c.root.removeFromParent()
    made.forEach((c, i) => {
      c.root.visible = false
      this.root.add(c.root)
      const body = new Body(c)
      body.play('Walk_Loop', 0, 0.7)
      setDetail(c, 'low')
      this.slots.push({ c, body, d: null, seed: (i * 0.37) % 1, swung: false, hitT: 0, died: false, group: plan[i][0], tip: 0, yaw: 0 })
    })
    this.ready = true
  }

  /** Screechers mid-scream (uid -> seconds left), set by the fight. */
  readonly screams = new Map<number, number>()

  /** A living zombie was hit (it flinches). */
  flinch(d: Dead): void {
    const s = this.slots.find((x) => x.d === d)
    if (!s || !alive(d)) return
    s.body.playOnce('Hit_Chest', 0.06, 1.5); s.hitT = 0.35
  }

  update(dt: number, list: Dead[], px: number, pz: number, cam: THREE.Camera): void {
    this.time += dt
    if (!this.ready || !this.far) return
    assign(list, px, pz, this.tier)
    fadeCards(list, dt)
    sweep(list)
    // bodies back to the pool from zombies that left (or are gone), then out to new near ones
    for (const s of this.slots) if (s.d && (!s.d.near || !list.includes(s.d))) { s.d = null; s.c.root.visible = false }
    for (const d of list) {
      if (!d.near || this.slots.some((s) => s.d === d)) continue
      const g = kindGroup(d.kind)
      const s = this.slots.find((x) => !x.d && x.group === g) ?? this.slots.find((x) => !x.d)
      if (!s) break
      s.d = d; s.swung = false; s.hitT = 0; s.died = false; s.c.root.visible = true; s.tip = 0; s.yaw = d.heading
      s.c.model.rotation.x = 0; s.c.model.position.set(0, 0, 0)
      s.body.mixer.stopAllAction(); s.body.current = ''
      if (!alive(d)) { s.body.playOnce('Death01', 0, 1); s.died = true }
    }
    // at most DEAD_LOOK.maxHigh[tier] bodies at full detail, the nearest: a crowd pressed round you (a breach) would
    // otherwise draw forty full bodies at once, past the phone budget
    const near: { s: Slot; d: number }[] = []
    for (const s of this.slots) if (s.d) near.push({ s, d: (s.d.x - cam.position.x) ** 2 + (s.d.z - cam.position.z) ** 2 })
    near.sort((a, b) => a.d - b.d)
    const capHigh = DEAD_LOOK.maxHigh[this.tier] ?? 12
    const rank = new Map(near.map((x, i) => [x.s, i] as const))
    for (const s of this.slots) {
      const d = s.d
      if (!d) continue
      const r = s.c.root
      r.position.set(d.x, terrainAt(d.x, d.z), d.z) // on the hills out in the wood
      // step 5: turn, not snap: ease toward the heading (runners quicker); the dead stay as they fell
      if (alive(d)) { const k = d.kind === 'runner' || d.kind === 'nightrunner' ? DEAD_LOOK.turn[1] : DEAD_LOOK.turn[0]; s.yaw += Math.atan2(Math.sin(d.heading - s.yaw), Math.cos(d.heading - s.yaw)) * Math.min(1, dt * k) }
      r.rotation.y = s.yaw
      r.scale.setScalar(d.scale)
      if (!alive(d)) {
        if (!s.died) { s.body.playOnce('Death01', 0.1, 0.9 + s.seed * 0.4); s.died = true }
      } else if (d.kind === 'crawler') {
        // face down, pulling along with the arms (the model tips inside the upright root, as Fogline's crawlers)
        // (WW moves: the real crawl clip, lying down already, at the crawl's pace)
        const real = s.c.clips.has('Zombie_Crawl')
        s.tip = real ? 0 : Math.min(1, s.tip + dt * 2.2)
        s.c.model.rotation.x = s.tip * s.tip * 1.42
        s.c.model.position.set(0, s.tip * s.tip * 0.16, -s.tip * s.tip * 0.95)
        const clip = real ? 'Zombie_Crawl' : 'Idle_Loop'
        if (s.body.current !== clip) s.body.play(clip, 0.2, real ? deadCrawlRate(d.speed / d.scale) : 1)
      } else if (d.swing > 0 && !s.swung) { s.body.playOnce(s.seed < 0.5 ? 'Punch_Cross' : 'Melee_Hook', 0.12, 1.1); s.swung = true }
      else if (d.swing <= 0 && s.hitT <= 0) {
        s.swung = false
        const run = d.kind === 'runner' || d.kind === 'nightrunner' || d.kind === 'listener'
        if (run) s.body.play('Sprint_Loop', 0.2, 0.9 + s.seed * 0.2)
        else s.body.play('Walk_Loop', 0.25, d.speed * 0.7 / d.scale)
      }
      s.hitT = Math.max(0, s.hitT - dt)
      s.body.update(dt)
      if (alive(d) && d.kind === 'crawler' && !s.c.clips.has('Zombie_Crawl')) crawl(s.body, this.time, s.seed)
      else if (alive(d) && d.swing <= 0 && s.hitT <= 0) shamble(s.body, this.time, s.seed, d.kind === 'runner' ? 0.45 : d.kind === 'listener' ? 0.3 : 1)
      if (alive(d) && (this.screams.get(d.uid) ?? 0) > 0) howlPose(s.body, this.time, Math.min(1, this.screams.get(d.uid)! / 0.3))
      const [n, f] = CROWD_LOOK.detail[this.tier]
      updateDetail(s.c, cam, n, f)
      if (s.c.detail.level === 'high' && (rank.get(s) ?? 0) >= capHigh) setDetail(s.c, 'low')
      // Realism stage 15 (A1 hands): grasping claws as they come, hooked open in a swing, slack once dead
      const shape = !alive(d) ? 'limp' : d.swing > 0 || d.kind === 'crawler' ? 'grab' : 'claw'
      poseHands(s.body, dt, Math.hypot(d.x - cam.position.x, d.z - cam.position.z), shape)
      if (alive(d) && d.kind !== 'crawler' && Math.hypot(d.x - cam.position.x, d.z - cam.position.z) < 15) footToGround(s.body, (x, z) => terrainAt(x, z) + 0.012) // Realism stage 15 (A2)
    }
    for (const [k, v] of this.screams) if (v - dt <= 0) this.screams.delete(k); else this.screams.set(k, v - dt)
    this.far.sync(list, terrainAt)
    this.far.update(dt)
  }

  get bodies(): number { return this.slots.filter((s) => s.d).length }
  /** Realism stage 15: the near dead's bodies in use (foot contact shadows). */
  *characters(): Generator<Character> { for (const s of this.slots) if (s.d && alive(s.d) && s.d.kind !== 'crawler') yield s.c }
  /** Every pooled body, shown or not (Realism stage 15, A7: dead skin goes on each once). */
  *pool(): Generator<Character> { for (const s of this.slots) yield s.c }
}

/** Tim: how a Blight Nest looks (radius m, colours, pulse rate) and its gas cloud. */
export const NEST_LOOK = { radius: 1.7, color: 0x4a1a1e, glow: 0x9a2a2a, pulse: 1.3, gasColor: 0x8a9a3a, gasSec: 6 }

interface NestMesh { nest: Nest; mesh: THREE.Mesh; x: number; z: number }
interface Gas { mesh: THREE.Mesh; t: number; x: number; z: number; r: number }

/** The nests' bodies, their hit test and their gas clouds. */
export class NestView {
  readonly list: NestMesh[] = []
  private gas: Gas[] = []
  private time = 0
  private readonly geo: THREE.BufferGeometry
  private readonly mat: THREE.MeshStandardMaterial
  private readonly gasGeo: THREE.BufferGeometry
  private readonly gasMat: THREE.MeshBasicMaterial

  private readonly t: Tracker
  private readonly root: THREE.Object3D

  constructor(t: Tracker, root: THREE.Object3D) {
    this.t = t; this.root = root
    const g = new THREE.IcosahedronGeometry(NEST_LOOK.radius, 3)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const k = 1 + 0.18 * Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7) + 0.08 * Math.sin(x * 9 + y * 7)
      p.setXYZ(i, x * k, Math.max(-0.2, y * k * 0.75), z * k)
    }
    g.computeVertexNormals()
    this.geo = t.track(g)
    this.mat = t.track(new THREE.MeshStandardMaterial({ color: NEST_LOOK.color, emissive: NEST_LOOK.glow, emissiveIntensity: 0.4, roughness: 0.55 }))
    this.gasGeo = t.track(new THREE.SphereGeometry(1, 16, 10))
    this.gasMat = t.track(new THREE.MeshBasicMaterial({ color: NEST_LOOK.gasColor, transparent: true, opacity: 0.2, depthWrite: false }))
  }

  /** Show the living nests at their spots. */
  sync(nests: readonly Nest[], at: (n: Nest) => { x: number; z: number }): void {
    for (const n of nests) {
      let m = this.list.find((x) => x.nest === n)
      if (!m) {
        const p = at(n)
        const mesh = new THREE.Mesh(this.geo, this.mat)
        mesh.position.set(p.x, NEST_LOOK.radius * 0.55, p.z)
        mesh.castShadow = true
        this.root.add(mesh)
        this.t.later(() => mesh.removeFromParent())
        m = { nest: n, mesh, x: p.x, z: p.z }
        this.list.push(m)
      }
      m.mesh.visible = !n.dead
    }
  }

  /** Where a ray first meets a living nest (distance along it), or null. */
  hit(o: THREE.Vector3, v: THREE.Vector3, range: number): { m: NestMesh; t: number } | null {
    let best: { m: NestMesh; t: number } | null = null
    const ray = new THREE.Ray(o, v), sph = new THREE.Sphere(), out = new THREE.Vector3()
    for (const m of this.list) {
      if (m.nest.dead) continue
      sph.set(m.mesh.position, NEST_LOOK.radius * 1.05)
      if (!ray.intersectSphere(sph, out)) continue
      const t = out.distanceTo(o)
      if (t <= range && (!best || t < best.t)) best = { m, t }
    }
    return best
  }

  /** A burst: a cloud of gas round the nest. */
  burst(m: { x: number; z: number }, radius: number): void {
    const mesh = new THREE.Mesh(this.gasGeo, this.gasMat)
    mesh.position.set(m.x, 1, m.z)
    mesh.scale.setScalar(0.1)
    this.root.add(mesh)
    this.t.later(() => mesh.removeFromParent())
    this.gas.push({ mesh, t: 0, x: m.x, z: m.z, r: radius })
  }

  /** Seconds of gas you stand in this frame (the world turns it into damage). */
  update(dt: number, px: number, pz: number): boolean {
    this.time += dt
    this.mat.emissiveIntensity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(this.time * NEST_LOOK.pulse * Math.PI * 2))
    for (const m of this.list) if (!m.nest.dead) m.mesh.scale.setScalar(1 + 0.03 * Math.sin(this.time * NEST_LOOK.pulse * Math.PI * 2 + m.x))
    let inGas = false
    for (let i = this.gas.length - 1; i >= 0; i--) {
      const g = this.gas[i]
      g.t += dt
      const k = Math.min(1, g.t / 0.6, NEST_LOOK.gasSec - g.t)
      g.mesh.scale.set(g.r * k, g.r * 0.5 * k, g.r * k)
      if (Math.hypot(px - g.x, pz - g.z) < g.r * k) inGas = true
      if (g.t >= NEST_LOOK.gasSec) { g.mesh.removeFromParent(); this.gas.splice(i, 1) }
    }
    return inGas
  }
}
