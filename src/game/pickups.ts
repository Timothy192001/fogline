// Things lying in the trench you can pick up with the use key (E / TAKE button / LB): a Lewis gun left on
// a crate of spare drums by the left dugout, a trench shotgun on a box of cartridges by the right dugout, and wooden ammunition boxes along the line, each good for
// a handful of clips and drums before it is empty (they are brought back up the line after a while).
// In Hold the Line the two guns aren't there (bought from racks instead, racks.ts) and a box costs a little Pay.
// The mounted guns come first when both are in reach (game.ts asks the emplacements before us).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildGun, gunMats, shellGeometry, type GunId } from './guns.ts'
import { T } from './map.ts'
import { NET } from './rules/trenchnet.ts'
import type { Audio } from '../engine/audio.ts'

/** Tuning. */
export const PICKUPS = {
  /** How close (m, along the ground) you must be to take something. */
  reach: 1.35,
  /** What one ammo box gives (rounds of spare ammunition per gun), and how long before it is refilled (s). */
  box: { rifle: 20, pistol: 12, mg: 47, shotgun: 12 } as Record<GunId, number>,
  refill: 120,
}

export interface Item {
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
/** Textured parts (grained wood, blued steel) get the texture's average colour times the material colour. */
const TEXTURED = new THREE.Color(0x5e4129)
const avg = new Map<string, THREE.Color>()
function flatColour(mat: THREE.MeshStandardMaterial): THREE.Color {
  const map = mat.map
  if (!map) return mat.color
  let c = avg.get(map.uuid)
  if (!c) {
    c = TEXTURED.clone()
    const img = map.image as CanvasImageSource | undefined
    try {
      if (img) {
        const cv = document.createElement('canvas')
        cv.width = cv.height = 1
        const g = cv.getContext('2d')!
        g.drawImage(img, 0, 0, 1, 1)
        const d = g.getImageData(0, 0, 1, 1).data
        c = new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace)
      }
    } catch { /* keep the fallback */ }
    avg.set(map.uuid, c)
  }
  return c.clone().multiply(mat.color)
}

/** Merge every mesh under `node` into one mesh (in node's own space) that replaces node's children. */
export function bake(node: THREE.Object3D, castShadow: boolean): THREE.Mesh {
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
    const c = flatColour(mat)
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
    const tin = new THREE.MeshStandardMaterial({ color: 0x2a2b27, roughness: 0.55, metalness: 0.6 })
    const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.35, metalness: 0.8 })
    const iron = new THREE.MeshStandardMaterial({ color: 0x2b2724, roughness: 0.7, metalness: 0.5 })
    const rope = new THREE.MeshStandardMaterial({ color: 0x4a4132, roughness: 1 })
    const webbing = new THREE.MeshStandardMaterial({ color: 0x504a33, roughness: 0.95 })
    // weathered deal planks: each plank its own shade (only colour data: the box is merged into one mesh)
    const planks = [0x5b4530, 0x544029, 0x62492f, 0x4e3b28, 0x584430].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }))
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c2118, roughness: 0.95 }) // inside, out of the light
    let pk = 0
    const plank = () => planks[pk++ % planks.length]
    const part = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
      const o = new THREE.Mesh(g, m)
      o.position.set(x, y, z)
      o.rotation.set(rx, ry, rz)
      return o
    }

    /** A wooden ammunition box: plank walls with small gaps, end cleats with rope handles, iron straps, and a
     *  hinged plank lid propped open against the trench wall. Hollow, so what is inside shows. */
    const box = (x: number, z: number, yaw: number, fill: 'clips' | 'drums' | 'shells'): { root: THREE.Group; contents: THREE.Group } => {
      const root = new THREE.Group()
      const shell = new THREE.Group()
      const L = 0.62, H = 0.3, D = 0.34, t = 0.016, gap = 0.003
      const ph = (H - t - 2 * gap) / 3 // three planks up each wall
      for (let i = 0; i < 3; i++) {
        const y = t + ph / 2 + i * (ph + gap)
        for (const sz of [-1, 1]) shell.add(part(new THREE.BoxGeometry(L, ph, t), plank(), 0, y, sz * (D / 2 - t / 2)))
        for (const sx of [-1, 1]) shell.add(part(new THREE.BoxGeometry(t, ph, D - 2 * t), plank(), sx * (L / 2 - t / 2), y, 0))
      }
      shell.add(part(new THREE.BoxGeometry(L, t, D), plank(), 0, t / 2, 0)) // bottom
      shell.add(part(new THREE.BoxGeometry(L - 2 * t, 0.002, D - 2 * t), dark, 0, t + 0.001, 0)) // shadowed floor
      // gaps between the planks read as dark lines: a dark core just inside the walls
      for (const sz of [-1, 1]) shell.add(part(new THREE.BoxGeometry(L - 0.004, H - t, 0.002), dark, 0, t + (H - t) / 2, sz * (D / 2 - t - 0.001)))
      for (const sx of [-1, 1]) {
        // end cleat with a rope handle looped through it
        shell.add(part(new THREE.BoxGeometry(0.022, 0.05, D - 0.06), plank(), sx * (L / 2 + 0.011), H - 0.07, 0))
        const handle = new THREE.TorusGeometry(0.045, 0.007, 5, 12, Math.PI)
        shell.add(part(handle, rope, sx * (L / 2 + 0.03), H - 0.1, 0, 0, Math.PI / 2, Math.PI))
        // iron corner straps
        for (const sz of [-1, 1]) shell.add(part(new THREE.BoxGeometry(0.035, H + 0.002, 0.035), iron, sx * (L / 2 - 0.012), H / 2, sz * (D / 2 - 0.012)))
      }
      // two iron bands round the long sides
      for (const bx of [-0.19, 0.19]) for (const sz of [-1, 1]) shell.add(part(new THREE.BoxGeometry(0.028, H - 0.01, 0.004), iron, bx, H / 2, sz * (D / 2 + 0.002)))
      // the lid: two planks on two battens, hinged at the back edge and leaning back against the wall
      const lid = new THREE.Group()
      for (const k of [0, 1]) lid.add(part(new THREE.BoxGeometry(L + 0.02, 0.018, D / 2 - 0.002), plank(), 0, 0.009, -(k + 0.5) * (D / 2)))
      for (const bx of [-0.22, 0.22]) lid.add(part(new THREE.BoxGeometry(0.05, 0.016, D - 0.05), plank(), bx, -0.008, -D / 2))
      for (const bx of [-0.2, 0.2]) {
        lid.add(part(new THREE.BoxGeometry(0.03, 0.004, 0.14), iron, bx, 0.02, -0.07)) // hinge straps
        lid.add(part(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), iron, bx, 0.005, 0, 0, 0, Math.PI / 2)) // knuckle
      }
      lid.position.set(0, H, D / 2)
      lid.rotation.x = 1.92 // just past upright, resting on the revetment
      shell.add(lid)

      const contents = new THREE.Group()
      if (fill === 'drums') {
        // Lewis gun pan magazines (47 rounds each): flat drums with a centre hub, stacked inside
        const pan = (px: number, py: number, pz: number, tilt: number) => {
          contents.add(part(new THREE.CylinderGeometry(0.11, 0.11, 0.045, 20), tin, px, py, pz, tilt, 0, tilt * 0.6))
          contents.add(part(new THREE.CylinderGeometry(0.028, 0.028, 0.062, 10), iron, px, py + 0.004, pz, tilt, 0, tilt * 0.6))
        }
        pan(-0.15, 0.2, 0, 0.03); pan(0.15, 0.2, 0.01, -0.04)
        pan(-0.14, 0.247, 0.01, -0.02); pan(0.15, 0.25, -0.01, 0.06)
      } else if (fill === 'shells') {
        // 12-bore cartridges: red paper hulls with brass heads, standing in rows, a few lying loose on top
        const { hull, head } = shellGeometry()
        const red = new THREE.MeshStandardMaterial({ color: 0x7c2418, roughness: 0.8 })
        // packets of cartridges filling the box, the top layer opened
        contents.add(part(new THREE.BoxGeometry(L - 2 * t - 0.01, 0.18, D - 2 * t - 0.01), new THREE.MeshStandardMaterial({ color: 0x3d3226, roughness: 0.95 }), 0, 0.016 + 0.09, 0))
        for (let i = 0; i < 40; i++) {
          const px = -0.25 + (i % 10) * 0.055, pz = -0.11 + Math.floor(i / 10) * 0.07
          contents.add(part(hull, red, px, 0.2, pz), part(head, brass, px, 0.2, pz))
        }
        for (let i = 0; i < 5; i++) {
          const px = -0.15 + i * 0.07 + Math.random() * 0.02, pz = (Math.random() - 0.5) * 0.12, ry = Math.random() * 6
          contents.add(part(hull, red, px, 0.275, pz, Math.PI / 2, ry, 0), part(head, brass, px, 0.275, pz, Math.PI / 2, ry, 0))
        }
      } else {
        // cotton bandolier packets in rows, loose five-round charger clips on top, and a slung bandolier
        for (let i = 0; i < 8; i++) {
          const g = new THREE.BoxGeometry(0.13, 0.055, 0.075)
          contents.add(part(g, webbing, -0.21 + (i % 4) * 0.14, 0.2 + (i % 3) * 0.004, -0.075 + Math.floor(i / 4) * 0.15, 0, (Math.random() - 0.5) * 0.08))
        }
        const clip = new THREE.BoxGeometry(0.056, 0.012, 0.016)
        for (let i = 0; i < 9; i++) {
          contents.add(part(clip, brass, -0.2 + (i % 5) * 0.095 + Math.random() * 0.02, 0.235, -0.07 + Math.floor(i / 5) * 0.12 + Math.random() * 0.03, 0, (Math.random() - 0.5) * 1.2))
        }
        const sling = new THREE.TorusGeometry(0.12, 0.016, 5, 16)
        const s = part(sling, webbing, 0.08, 0.245, 0.02, Math.PI / 2, 0, 0.3)
        s.scale.set(1.35, 1, 0.5)
        contents.add(s)
      }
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
      const b = box(d, 0.62, 0.15, 'drums')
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
    // ---- the trench shotgun: lying across a box of cartridges, by the right dugout
    {
      const b = box(T.dugouts[2] + 1.7, 0.63, -0.12, 'shells')
      const g = buildGun('shotgun').root
      g.position.set(-0.05, 0.335, -0.02)
      g.rotation.set(0, -Math.PI / 2 + 0.08, 1.5, 'YXZ') // on its side along the open box
      const holder = new THREE.Group()
      holder.add(g)
      bake(holder, false)
      b.root.add(holder)
      this.items.push({ kind: 'gun', gun: 'shotgun', label: 'Trench shotgun', at: b.root.position.clone(), root: b.root, shows: holder, taken: false, t: 0 })
      this.items.push({ kind: 'ammo', label: 'ammunition', at: b.root.position.clone(), root: b.root, shows: b.contents, taken: false, t: 0 })
    }
    // ---- ammunition boxes along the line
    for (const [x, z, yaw] of [[-12.5, 0.66, -0.1], [8.5, 0.66, 0.08], [T.dugouts[2] - 1.7, 0.64, 0.12], [46, 0.66, -0.05], [NET.slots.ammo[0], NET.slots.ammo[1], 0.04]] as const) {
      const b = box(x, z, yaw, 'clips')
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
    return it ? this.takeItem(it, vm) : null
  }

  /** Everything lying about (for the interaction system, Step 16). */
  get all(): readonly Item[] { return this.items }
  /** Can this one be taken now (not taken; a box's ammunition waits until its gun is taken)? */
  ready(it: Item): boolean { return !it.taken && !(it.kind === 'ammo' && this.items.some((g) => g.kind === 'gun' && !g.taken && g.root === it.root)) }

  /** Take this one. */
  takeItem(it: Item, vm: Armoury): string {
    it.taken = true
    it.t = 0
    it.shows.visible = false
    if (it.kind === 'gun' && it.gun) {
      vm.unlock(it.gun)
      if (it.gun === 'shotgun') {
        // racks it to check the chamber
        this.audio.play('pump_back', { volume: 0.9, group: 'effects' })
        setTimeout(() => this.audio.play('pump_fwd', { volume: 0.9, group: 'effects' }), 190)
      } else {
        this.audio.play('bolt_back', { volume: 0.9, group: 'effects', rate: 0.8 })
        this.audio.play('clip', { volume: 0.7, group: 'effects', rate: 0.7 })
      }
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

  /**
   * Hold the Line (Step 26): guns are bought from the racks, so the Lewis gun and shotgun aren't lying about
   * (their boxes stay, as ammunition). Last Stand keeps them as free pick-ups.
   */
  setFreeGuns(on: boolean): void {
    for (const it of this.items) {
      if (it.kind !== 'gun') continue
      it.taken = !on
      it.shows.visible = on
    }
  }

  /** A hint for the HUD while the Lewis gun still lies there. */
  hint(): string | null {
    const left = (g: GunId) => this.items.some((i) => i.kind === 'gun' && i.gun === g && !i.taken)
    if (left('mg')) return 'A Lewis gun lies by the left-hand dugout'
    if (left('shotgun')) return 'A trench shotgun lies by the right-hand dugout'
    return null
  }
}
