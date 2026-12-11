// Gas clouds (plan Steps 51-52): a burst Gasbag leaves a low yellow-green cloud that hangs and slowly drifts (rules:
// rules/gas.ts). Drawn as soft puffs from their own small pool (one draw call, and none when the air is clear),
// fed a few at a time while the cloud lasts. Also the Gasbag's sacks: lumpy, swollen bladders under its tunic.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Puffs } from './effects.ts'
import { GAS, cloudRadius, cloudThickness, gasAt, type Cloud } from './rules/gas.ts'
import type { Character } from '../engine/character.ts'

const UP = new THREE.Vector3(0, 1, 0)

export class GasFx {
  readonly clouds: Cloud[] = []
  private puffs: Puffs
  private feed = 0
  private wideT = 0
  private at = new THREE.Vector3()
  private v = new THREE.Vector3()

  constructor(scene: THREE.Scene) {
    this.puffs = new Puffs(scene, 72)
  }

  /** A new cloud at (x, z) on ground height y. */
  add(x: number, y: number, z: number): void {
    this.clouds.push({ x, z, t: 0 })
    if (this.clouds.length > 6) this.clouds.shift()
    // the burst itself: a thick gout
    this.at.set(x, y + 1, z)
    this.puffs.burst(this.at, UP, { count: 8, speed: 3.2, spread: 1, size: [0.6, 3.2], life: 3.5, alpha: 0.5, color: 0x8c9a3a, drag: 1.6, grav: -0.1 })
  }

  /** How much gas the player breathes at (x, y, z), 0..1. */
  at01(x: number, y: number, z: number): number { return gasAt(this.clouds, x, z, y) }

  /** `wide`: a gas round's gas over everything (0..1 of its full strength), drawn as big low banks drifting
   *  past around `eye`. */
  update(dt: number, fog: THREE.FogExp2 | null, groundAt: (x: number, z: number) => number, wide = 0, eye?: THREE.Vector3): void {
    for (const c of this.clouds) c.t += dt
    this.wideT -= dt
    if (wide > 0.02 && eye && this.wideT <= 0) {
      this.wideT = 0.22
      const a = Math.random() * Math.PI * 2, d = 4 + Math.random() * 22
      const x = eye.x + Math.cos(a) * d, z = eye.z + Math.sin(a) * d
      this.at.set(x, groundAt(x, z) + 0.6 + Math.random() * 1.2, z)
      this.v.set(1, 0, 0.3)
      this.puffs.burst(this.at, this.v, { count: 1, speed: 0.5, spread: 0.3, size: [5, 9], life: 6, alpha: 0.6 * wide, color: Math.random() < 0.5 ? 0xa4b04a : 0xbcc461, drag: 0.1, grav: 0.02 })
    }
    while (this.clouds.length && this.clouds[0].t >= GAS.cloud.life) this.clouds.shift()
    // keep each cloud fed: a few slow, low, long-lived puffs inside it
    this.feed -= dt
    if (this.feed <= 0 && this.clouds.length) {
      this.feed = 0.3
      for (const c of this.clouds) {
        const k = cloudThickness(c.t), r = cloudRadius(c.t)
        if (k <= 0.05) continue
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r * 0.75
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d
        this.at.set(x, groundAt(x, z) + 0.4 + Math.random() * 0.8, z)
        this.puffs.burst(this.at, UP, { count: 1, speed: 0.25, spread: 1, size: [1.4, 3.4], life: 3.8, alpha: 0.42 * k, color: Math.random() < 0.5 ? 0x7e8a34 : 0x99a04c, drag: 0.6, grav: 0.04 })
      }
    }
    this.puffs.update(dt, fog)
  }
}

/** The Gasbag's sacks: swollen bladders bulging from its chest and belly, on the spine so they move with it. */
export function addSacks(c: Character): THREE.Mesh | null {
  const bone = c.bones.get('spine_02') ?? c.bones.get('spine_01')
  if (!bone) return null
  c.root.updateMatrixWorld(true)
  const h = (c.meta.height ?? 1.75) / 1.75
  const parts: THREE.BufferGeometry[] = []
  const spots: [number, number, number, number][] = [[0.09, 1.2, 0.2, 0.13], [-0.1, 1.08, 0.22, 0.15], [0.05, 0.95, 0.24, 0.12], [-0.2, 1.2, 0.08, 0.1], [0.21, 1.05, 0.1, 0.11]]
  for (const [x, y, z, r] of spots) {
    const g = new THREE.SphereGeometry(r * h, 12, 9)
    // lumpy: push the surface in and out a little
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i)
      const k = 1 + 0.12 * Math.sin(vx * 40 + vy * 23) * Math.cos(vz * 31 - vy * 17)
      p.setXYZ(i, vx * k, vy * k * 0.9, vz * k)
    }
    g.computeVertexNormals()
    const w = new THREE.Vector3(x * h, y * h, z * h)
    c.root.localToWorld(w)
    bone.worldToLocal(w)
    // undo the bone's own scale/rotation so the sack stays round
    const q = new THREE.Quaternion(), sc = new THREE.Vector3()
    bone.matrixWorld.decompose(new THREE.Vector3(), q, sc)
    g.applyQuaternion(q.invert())
    g.scale(1 / sc.x, 1 / sc.y, 1 / sc.z)
    g.translate(w.x, w.y, w.z)
    parts.push(g)
  }
  const merged = new THREE.BufferGeometry()
  // merge by hand (few parts): positions, normals, index
  let vn = 0, inN = 0
  for (const g of parts) { vn += g.attributes.position.count; inN += g.index!.count }
  const pos = new Float32Array(vn * 3), nor = new Float32Array(vn * 3), idx = new Uint32Array(inN)
  let vo = 0, io = 0
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, vo * 3)
    nor.set(g.attributes.normal.array as Float32Array, vo * 3)
    const ix = g.index!.array
    for (let i = 0; i < ix.length; i++) idx[io + i] = ix[i] + vo
    vo += g.attributes.position.count; io += ix.length
  }
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  merged.setIndex(new THREE.BufferAttribute(idx, 1))
  const mat = new THREE.MeshStandardMaterial({ color: 0x8c8752, roughness: 0.32, metalness: 0, emissive: 0x161704 })
  const m = new THREE.Mesh(merged, mat)
  m.castShadow = true
  bone.add(m)
  return m
}

/** A gas mask (Step 52): a rubberised canvas face piece, two round eyepieces, a corrugated hose down to a canister.
 *  Faces +z. About 35 cm tall with the canister. Merged by material: four draw calls. */
export function buildMask(): THREE.Group {
  const mats = {
    cloth: new THREE.MeshStandardMaterial({ color: 0x4f4d3c, roughness: 0.85 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1f1d1a, roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x6b7a74, roughness: 0.15, metalness: 0.3 }),
    tin: new THREE.MeshStandardMaterial({ color: 0x4a5040, roughness: 0.55, metalness: 0.5 }),
  }
  const parts: Record<keyof typeof mats, THREE.BufferGeometry[]> = { cloth: [], rubber: [], glass: [], tin: [] }
  const o = new THREE.Object3D()
  const put = (geo: THREE.BufferGeometry, m: keyof typeof mats, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], sc: [number, number, number] = [1, 1, 1]) => {
    o.position.set(...pos); o.rotation.set(...rot); o.scale.set(...sc); o.updateMatrix()
    const g = geo.index ? geo.toNonIndexed() : geo
    g.applyMatrix4(o.matrix)
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    parts[m].push(g)
  }
  put(new THREE.SphereGeometry(0.1, 14, 10), 'cloth', [0, 0, 0], [0, 0, 0], [1, 1.25, 0.55])
  for (const sx of [-1, 1]) {
    put(new THREE.TorusGeometry(0.032, 0.008, 6, 14), 'rubber', [sx * 0.042, 0.035, 0.05])
    put(new THREE.CircleGeometry(0.03, 14), 'glass', [sx * 0.042, 0.035, 0.052])
  }
  // the snout and the hose: rings stepping down
  put(new THREE.CylinderGeometry(0.022, 0.03, 0.06, 10), 'rubber', [0, -0.06, 0.055], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 6; i++) put(new THREE.TorusGeometry(0.016, 0.006, 5, 10), 'rubber', [0, -0.09 - i * 0.028, 0.07 - i * 0.006], [Math.PI / 2 + i * 0.12, 0, 0])
  put(new THREE.CylinderGeometry(0.035, 0.035, 0.09, 12), 'tin', [0, -0.29, 0.04])
  // the head strap
  put(new THREE.TorusGeometry(0.095, 0.006, 4, 16, Math.PI), 'cloth', [0, 0.02, -0.02], [0, Math.PI / 2, Math.PI / 2])
  const grp = new THREE.Group()
  for (const k of Object.keys(parts) as (keyof typeof mats)[]) {
    const m = new THREE.Mesh(mergeGeometries(parts[k]), mats[k])
    m.castShadow = true
    grp.add(m)
  }
  return grp
}
