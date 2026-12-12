// Genre C11: drawing Holdfast's dead (deadsim.ts holds them as data). The nearest get a full body from a fixed pool
// (the phone caps of plan rule R5: CROWD.maxNear), everyone else is a far card from the A5 crowd atlas (one draw).
// Bodies are handed back to the pool when their zombie walks out of range or its corpse goes. Fogline's zombie
// bodies stand in until the modern Forge recipes arrive (Step C14). Also the Blight Nests (C11.2).
import * as THREE from 'three'
import { loadCharacter, setDetail, updateDetail, type Character } from '../../engine/character.ts'
import { Body } from '../../engine/body.ts'
import { dress } from '../../game/gear.ts'
import { shamble } from '../../game/poses.ts'
import { assign, fadeCards, CROWD, type CrowdTier } from '../../genre/crowdrules.ts'
import { bakeCrowd, FarCrowd, CROWD_LOOK } from '../../genre/crowd.ts'
import type { Tracker } from '../../genre/track.ts'
import { alive, sweep, type Dead } from './deadsim.ts'
import type { Nest } from './outposts.ts'

/** Tim: the bodies used for Ridgeway's dead (one far-card row each), and the far-card budget. */
export const DEAD_LOOK = { bodies: ['zombie_thin', 'zombie_heavy', 'zombie_runner', 'zombie_helmet'], maxCards: 220 }

interface Slot { c: Character; body: Body; d: Dead | null; seed: number; swung: boolean; hitT: number; died: boolean }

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
    const load = (id: string) => loadCharacter(`./models/${id}.json`, { lod: true }).then((c) => { dress(c, c.meta.gear ?? {}); this.t.track(c.root); return c })
    const bake = await Promise.all(DEAD_LOOK.bodies.map(load))
    if (this.t.disposed) return
    const atlas = bakeCrowd(this.t, renderer, bake)
    this.far = new FarCrowd(this.t, atlas, DEAD_LOOK.maxCards)
    this.root.add(this.far.mesh)
    const cap = CROWD.maxNear[this.tier]
    for (let i = 0; i < cap; i++) {
      const c = i < bake.length ? bake[i] : await load(DEAD_LOOK.bodies[i % DEAD_LOOK.bodies.length])
      if (this.t.disposed) return
      c.root.visible = false
      this.root.add(c.root)
      const body = new Body(c)
      body.play('Walk_Loop', 0, 0.7)
      setDetail(c, 'low')
      this.slots.push({ c, body, d: null, seed: (i * 0.37) % 1, swung: false, hitT: 0, died: false })
    }
    this.ready = true
  }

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
      const s = this.slots.find((x) => !x.d)
      if (!s) break
      s.d = d; s.swung = false; s.hitT = 0; s.died = false; s.c.root.visible = true
      s.body.mixer.stopAllAction(); s.body.current = ''
      if (!alive(d)) { s.body.playOnce('Death01', 0, 1); s.died = true }
    }
    for (const s of this.slots) {
      const d = s.d
      if (!d) continue
      const r = s.c.root
      r.position.set(d.x, 0, d.z)
      r.rotation.y = d.heading
      r.scale.setScalar(d.scale)
      if (!alive(d)) {
        if (!s.died) { s.body.playOnce('Death01', 0.1, 0.9 + s.seed * 0.4); s.died = true }
      } else if (d.swing > 0 && !s.swung) { s.body.playOnce(s.seed < 0.5 ? 'Punch_Cross' : 'Melee_Hook', 0.12, 1.1); s.swung = true }
      else if (d.swing <= 0 && s.hitT <= 0) {
        s.swung = false
        const run = d.kind === 'runner' || d.kind === 'nightrunner' || d.kind === 'listener'
        if (run) s.body.play('Sprint_Loop', 0.2, 0.9 + s.seed * 0.2)
        else s.body.play('Walk_Loop', 0.25, d.speed * 0.7)
      }
      s.hitT = Math.max(0, s.hitT - dt)
      s.body.update(dt)
      if (alive(d) && d.swing <= 0 && s.hitT <= 0) shamble(s.body, this.time, s.seed, d.kind === 'runner' ? 0.45 : 1)
      const [n, f] = CROWD_LOOK.detail[this.tier]
      updateDetail(s.c, cam, n, f)
    }
    this.far.sync(list)
    this.far.update(dt)
  }

  get bodies(): number { return this.slots.filter((s) => s.d).length }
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
  burst(m: NestMesh, radius: number): void {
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
