// Things lying in the trench you can pick up with the use key (E / TAKE button / LB): a Lewis gun left on
// a crate of spare drums by the left dugout, and wooden ammunition boxes along the line, each good for
// a handful of clips and drums before it is empty (they are brought back up the line after a while).
// The mounted guns come first when both are in reach (game.ts asks the emplacements before us).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildGun, gunMats, type GunId } from './guns.ts'
import { T } from './map.ts'
import type { Audio } from '../engine/audio.ts'

/** Tuning. */
export const PICKUPS = {
  /** How close (m, along the ground) you must be to take something. */
  reach: 1.35,
  /** What one ammo box gives (rounds of spare ammunition per gun), and how long before it is refilled (s). */
  box: { rifle: 20, pistol: 12, mg: 47 } as Record<GunId, number>,
  refill: 120,
}

interface Item {
  kind: 'gun' | 'ammo'
  gun?: GunId
  label: string
  at: THREE.Vector3
  root: THREE.Group
  /** What disappears when it is taken (the gun; the box's contents). */
  shows: THREE.Object3D
  taken: boolean
  t: number
}

/** The interface of the viewmodel pick-ups need. */
export interface Armoury {
  unlock(id: GunId): void
  addAmmo(id: GunId, n: number): void
}

// ---- merging: every pick-up is drawn as a few meshes (phone draw calls). Each part keeps its own colour,
// roughness and metalness as vertex data, so one shared material draws wood, tin and brass together.
let baked: THREE.MeshStandardMaterial | null = null
function bakedMat(): THREE.MeshStandardMaterial {
  if (baked) return baked
  baked = new THREE.MeshStandardMaterial({ vertexColors: true })
  baked.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 rm;\nvarying vec2 vRM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRM;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;')
  }
  baked.customProgramCacheKey = () => 'pickup-baked'
  return baked
}
/** Textured parts (the gun's grained wood) get this flat colour instead. */
const TEXTURED = new THREE.Color(0x5e4129)

/** Merge every mesh under `node` into one mesh (in node's own space) that replaces node's children. */
function bake(node: THREE.Object3D, castShadow: boolean): THREE.Mesh {
  node.updateWorldMatrix(true, true)
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert()
  const parts: THREE.BufferGeometry[] = []
  node.traverseVisible((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    if (!g.attributes.normal) g.computeVertexNormals()
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))
    const n = g.attributes.position.count
    const c = mat.map ? TEXTURED : mat.color
    const col = new Float32Array(n * 3), rm = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3)
      rm.set([mat.roughness ?? 0.8, mat.metalness ?? 0], i * 2)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('rm', new THREE.BufferAttribute(rm, 2))
    parts.push(g)
  })
  const mesh = new THREE.Mesh(mergeGeometries(parts), bakedMat())
  for (const p of parts) p.dispose()
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  node.clear()
  node.add(mesh)
  return mesh
}

export class Pickups {
  private items: Item[] = []

  constructor(scene: THREE.Scene, private audio: Audio) {
    const duck = T.duck
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b4530, roughness: 0.85 })
    const lid = new THREE.MeshStandardMaterial({ color: 0x4d3a28, roughness: 0.9 })
    const tin = new THREE.MeshStandardMaterial({ color: 0x2f302b, roughness: 0.5, metalness: 0.6 })
    const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.35, metalness: 0.8 })

    /** A wooden ammunition box (rope handles, lid propped open), with drums or clips inside. */
    const box = (x: number, z: number, yaw: number, drums: boolean): { root: THREE.Group; contents: THREE.Group } => {
      const root = new THREE.Group()
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.34), wood)
      body.position.y = 0.15
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.025, 0.36), lid)
      top.position.set(0, 0.32, 0.2)
      top.rotation.x = -1.2 // propped open against the wall
      const bands = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.31, 0.02), lid)
      bands.position.set(0, 0.15, 0)
      const contents = new THREE.Group()
      if (drums) {
        // Lewis gun pan magazines, stacked
        for (let i = 0; i < 2; i++) {
          const d = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.045, 18), tin)
          d.position.set(-0.14 + i * 0.27, 0.32 + (i ? 0.01 : 0), 0)
          d.rotation.z = (i - 0.5) * 0.08
          contents.add(d)
        }
      } else {
        // bandoliers and five-round clips of brass
        for (let i = 0; i < 9; i++) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.012), brass)
          c.position.set(-0.22 + (i % 5) * 0.1, 0.3, -0.07 + Math.floor(i / 5) * 0.12)
          c.rotation.y = (Math.random() - 0.5) * 0.6
          contents.add(c)
        }
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 5, 14), lid)
        band.rotation.x = Math.PI / 2
        band.scale.set(1.4, 1, 1)
        band.position.set(0.05, 0.31, 0.02)
        contents.add(band)
      }
      const shell = new THREE.Group()
      shell.add(body, top, bands)
      bake(shell, true) // the box itself: one mesh, the only one casting a shadow
      bake(contents, false) // drums or clips: one mesh, hidden when taken
      root.add(shell, contents)
      root.position.set(x, duck, z)
      root.rotation.y = yaw
      scene.add(root)
      return { root, contents }
    }

    // ---- the Lewis gun: on its bipod on a box of drums, by the left dugout
    {
      const d = T.dugouts[0] + 1.6
      const b = box(d, 0.62, 0.15, true)
      const g = buildGun('mg').root
      const M = gunMats()
      // a bipod under the jacket, folded down onto the lid
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.28, 5), M.steel)
        leg.position.set(s * 0.06, -0.11, -0.45)
        leg.rotation.z = s * 0.35
        g.add(leg)
      }
      g.position.set(0, 0.38, 0)
      g.rotation.set(0, 0.5, 0.18) // lying a little on its side
      const holder = new THREE.Group()
      holder.add(g)
      bake(holder, false) // the whole gun: one mesh
      b.root.add(holder)
      this.items.push({ kind: 'gun', gun: 'mg', label: 'Lewis gun', at: b.root.position.clone(), root: b.root, shows: holder, taken: false, t: 0 })
      // its spare drums can be taken as ammunition once the gun is gone
      this.items.push({ kind: 'ammo', label: 'ammunition', at: b.root.position.clone(), root: b.root, shows: b.contents, taken: false, t: 0 })
    }
    // ---- ammunition boxes along the line
    for (const [x, z, yaw] of [[-12.5, 0.66, -0.1], [8.5, 0.66, 0.08], [T.dugouts[2] - 1.7, 0.64, 0.12], [46, 0.66, -0.05]] as const) {
      const b = box(x, z, yaw, false)
      this.items.push({ kind: 'ammo', label: 'ammunition', at: b.root.position.clone(), root: b.root, shows: b.contents, taken: false, t: 0 })
    }
  }

  /** What can be taken from where the player stands (the nearest), or null. A gun before ammunition. */
  near(p: THREE.Vector3): { label: string } | null {
    let best: Item | null = null, bd = PICKUPS.reach
    for (const it of this.items) {
      if (it.taken) continue
      if (it.kind === 'ammo' && this.items.some((g) => g.kind === 'gun' && !g.taken && g.root === it.root)) continue // the gun first
      if (Math.abs(p.y - it.at.y) > 1.3) continue
      const d = Math.hypot(p.x - it.at.x, p.z - it.at.z)
      if (d < bd) { bd = d; best = it }
    }
    return best
  }

  /** Take what is in reach. Returns a line for the HUD banner, or null if there was nothing. */
  take(p: THREE.Vector3, vm: Armoury): string | null {
    const it = this.near(p) as Item | null
    if (!it) return null
    it.taken = true
    it.t = 0
    it.shows.visible = false
    if (it.kind === 'gun' && it.gun) {
      vm.unlock(it.gun)
      this.audio.play('bolt_back', { volume: 0.9, group: 'effects', rate: 0.8 })
      this.audio.play('clip', { volume: 0.7, group: 'effects', rate: 0.7 })
      return `${it.label} taken: SWAP to use it`
    }
    for (const [g, n] of Object.entries(PICKUPS.box) as [GunId, number][]) vm.addAmmo(g, n)
    this.audio.play('clip', { volume: 0.9, group: 'effects' })
    this.audio.play('shell', { volume: 0.6, group: 'effects', rate: 0.8 })
    return 'Ammunition taken'
  }

  /** Empty ammunition boxes are brought back up the line after a while (the gun is not). */
  update(dt: number): void {
    for (const it of this.items) {
      if (!it.taken || it.kind !== 'ammo') continue
      it.t += dt
      if (it.t >= PICKUPS.refill) { it.taken = false; it.shows.visible = true }
    }
  }

  /** A hint for the HUD while the Lewis gun still lies there. */
  hint(): string | null {
    return this.items.some((i) => i.kind === 'gun' && !i.taken) ? 'A Lewis gun lies by the left-hand dugout' : null
  }
}
