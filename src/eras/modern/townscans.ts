// Step 1 of "look like the video": real photo-scanned pieces on the forest floor. Ferns, mossy rocks, a stump, fallen
// trunks, dry branches and shrubs from Poly Haven (CC0), slimmed by tools/forge/scans/scans.mjs. Each piece of each
// scan is one instanced mesh; the wood holds a fixed scatter of spots for each, and only the spots near the camera
// and in front of it are drawn (picked again when the camera has moved or turned enough), so the triangle cost stays
// small. The card ferns and grass of TownPlants still fill the distance. None on Low.
import * as THREE from 'three'
import { terrainAt } from './terrain.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Tracker } from '../../genre/track.ts'
import { sway } from './townplants.ts'
import { pickNear, woodSpots, type Spot } from './scanspots.ts'

type Kind = {
  /** Poly Haven id (public/eras/modern/scans/<id>.glb) */ id: string
  /** which pieces of the file to use (node names); empty = all */ parts: string[]
  /** spots per 1000 m² of wood */ density: number
  /** drawn within this many metres of the camera */ radius: number
  /** at most this many of each piece drawn */ cap: number
  scale: [number, number]
  /** sunk into the ground by this fraction of its height */ sink: number
  /** wind stiffness (0 = still) */ sway: number
  /** colour multiplier: night-dark, damp */ tint: number
  shadow: boolean
}

/** Tim: what grows where. Density is per 1000 m² of wood; counts and reach scale with the tier. */
export const TOWN_SCANS = {
  tier: { low: 0, medium: 0.7, high: 1 } as Record<string, number>,
  woodFrom: 84, woodTo: 150,
  /** pick again after the camera moves this far (m) or turns this much (rad) */
  moveAgain: 2, turnAgain: 0.35,
  /** spots behind the camera are still drawn this close (m): shadows, and a quick look round */
  behind: 5,
  kinds: [
    { id: 'fern_02', parts: ['fern_02_b', 'fern_02_c'], density: 55, radius: 20, cap: 40, scale: [0.9, 1.5], sink: 0, sway: 0.4, tint: 0.62, shadow: false },
    { id: 'rock_moss_set_01', parts: ['rock_moss_set_01_rock01', 'rock_moss_set_01_rock05', 'rock_moss_set_01_rock06'], density: 3.2, radius: 45, cap: 12, scale: [0.9, 2.0], sink: 0.15, sway: 0, tint: 0.7, shadow: true },
    { id: 'rock_moss_set_02', parts: ['rock_moss_set_02_rock08', 'rock_moss_set_02_rock13', 'rock_moss_set_02_rock07'], density: 3.2, radius: 45, cap: 12, scale: [0.9, 2.2], sink: 0.15, sway: 0, tint: 0.7, shadow: true },
    { id: 'tree_stump_01', parts: [], density: 2, radius: 45, cap: 8, scale: [0.8, 1.2], sink: 0.04, sway: 0, tint: 0.7, shadow: true },
    { id: 'dead_tree_trunk', parts: [], density: 1.6, radius: 50, cap: 7, scale: [0.8, 1.15], sink: 0.12, sway: 0, tint: 0.7, shadow: true },
    { id: 'dry_branches_medium_01', parts: ['dry_branches_medium_01_a', 'dry_branches_medium_01_c'], density: 3.5, radius: 25, cap: 9, scale: [0.9, 1.4], sink: 0.1, sway: 0, tint: 0.65, shadow: false },
    { id: 'shrub_04', parts: [], density: 7, radius: 35, cap: 14, scale: [0.8, 1.5], sink: 0.02, sway: 0.12, tint: 0.6, shadow: false },
  ] as Kind[],
}

type Piece = { kind: Kind; mesh: THREE.InstancedMesh; spots: Spot[]; height: number }

const loader = new GLTFLoader()

export class TownScans {
  private readonly pieces: Piece[] = []
  private readonly mul: number
  private readonly at = new THREE.Vector3(Infinity, 0, Infinity)
  private readonly look = new THREE.Vector3(0, 0, 1)
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly v = new THREE.Vector3()
  private readonly sc = new THREE.Vector3()
  private dirty = true

  constructor(t: Tracker, root: THREE.Object3D, tier: string) {
    this.mul = TOWN_SCANS.tier[tier] ?? 0.7
    if (!this.mul) return
    const S = TOWN_SCANS
    const area = (S.woodTo * 2) ** 2 - (S.woodFrom * 2) ** 2
    S.kinds.forEach((kind, ki) => {
      loader.loadAsync(`./eras/modern/scans/${kind.id}.glb`).then((g) => {
        if (t.disposed) { g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } }); return }
        g.scene.updateMatrixWorld(true)
        const nodes: THREE.Mesh[] = []
        g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (!kind.parts.length || kind.parts.includes(m.name) || kind.parts.includes(m.parent?.name ?? ''))) nodes.push(m) })
        nodes.forEach((node, pi) => {
          // the piece on its own: centred over the origin, its foot on the ground
          const geo = t.track(node.geometry.clone().applyMatrix4(node.matrixWorld))
          geo.computeBoundingBox()
          const bb = geo.boundingBox!, c = bb.getCenter(new THREE.Vector3())
          geo.translate(-c.x, -bb.min.y, -c.z)
          const height = bb.max.y - bb.min.y
          const mat = t.track((node.material as THREE.MeshStandardMaterial).clone())
          mat.color.multiplyScalar(kind.tint)
          if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.alphaTest = Math.max(0.4, mat.alphaTest); mat.side = THREE.DoubleSide }
          if (kind.sway) sway(mat, kind.sway / Math.max(0.5, height * height))
          const n = Math.round(kind.density * area / 1000 / nodes.length)
          const spots = woodSpots(n, 101 + ki * 977 + pi * 31, S.woodFrom, S.woodTo, kind.scale)
          const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, Math.round(kind.cap * this.mul)))
          mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false
          mesh.castShadow = kind.shadow && tier === 'high'; mesh.receiveShadow = true
          mesh.name = `scan-${node.name || kind.id}`
          root.add(mesh)
          this.pieces.push({ kind, mesh, spots, height })
        })
        g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
        this.dirty = true
      }).catch((e) => console.warn('scan', kind.id, e))
    })
  }

  /** Re-pick what is drawn when the camera has moved or turned enough. */
  update(cam: THREE.Camera): void {
    if (!this.pieces.length) return
    const S = TOWN_SCANS, p = cam.position
    cam.getWorldDirection(this.v); this.v.y = 0
    if (this.v.lengthSq() < 1e-4) this.v.set(0, 0, 1)
    this.v.normalize()
    const moved = Math.hypot(p.x - this.at.x, p.z - this.at.z), turned = Math.acos(Math.min(1, this.v.dot(this.look)))
    if (!this.dirty && moved < S.moveAgain && turned < S.turnAgain) return
    this.dirty = false
    this.at.set(p.x, 0, p.z); this.look.copy(this.v)
    for (const pc of this.pieces) {
      const k = pc.kind, cap = pc.mesh.instanceMatrix.count
      const near = pickNear(pc.spots, p.x, p.z, this.look.x, this.look.z, k.radius * (0.6 + 0.4 * this.mul), S.behind, cap)
      near.forEach((s, i) => {
        this.q.setFromAxisAngle(this.up, s.yaw)
        this.m4.compose(this.v.set(s.x, terrainAt(s.x, s.z) - k.sink * pc.height * s.s, s.z), this.q, this.sc.setScalar(s.s))
        pc.mesh.setMatrixAt(i, this.m4)
      })
      pc.mesh.count = near.length; pc.mesh.visible = near.length > 0
      pc.mesh.instanceMatrix.needsUpdate = true
    }
  }

  /** Test hook: how many pieces are loaded, and how many copies are drawn. */
  stats(): { pieces: number; drawn: number } { return { pieces: this.pieces.length, drawn: this.pieces.reduce((n, p) => n + p.mesh.count, 0) } }
}
