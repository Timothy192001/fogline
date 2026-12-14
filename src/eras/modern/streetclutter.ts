// "More details": what a town left behind when it emptied. Abandoned cars parked along the kerbs and in the car
// park (the saloon of carwreck.ts, still painted, faded and rusting, tyres on); and photo-scanned junk (Poly Haven,
// CC0) in the gutters and by the wrecks: bin bags, bins, boxes, drums, utility boxes.
// All instanced: one draw call per car part and per scan material. Cars and the bigger pieces are solid.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tracker } from '../../genre/track.ts'
import type { Box } from '../../engine/collide.ts'
import { CAR, carGeometry, carMaterials } from './carwreck.ts'

/** Tim: the clutter. Cars: x, z, along z (else x), facing back (+180°). Paint colours (faded). */
export const CLUTTER = {
  cars: [
    [-28.3, -52, true, false], [-28.3, 41, true, true], [-21.7, -6, true, true], [-21.7, 52, true, false],
    [28.3, -46, true, true], [21.7, 46, true, false], [28.3, 8, true, false],
    [-9, -28.3, false, false], [44, -21.7, false, true], [-52, 28.3, false, true], [11, 21.7, false, false], [-36, 21.7, false, true],
    // the car park: a row left where they stood
    [-60, -57, true, false], [-57.2, -57, true, true], [-51.6, -57, true, false], [-60, -38, true, true],
  ] as [number, number, boolean, boolean][],
  paint: [0x56636c, 0x8a8a84, 0x5a2a24, 0x2f3a2e, 0xa8a496, 0x24262a, 0x7a6a4a, 0x3a4a5e],
  /** how many junk groups along each road (Low tier: none) */
  junk: { per: 9, low: 0 },
}

type Pose = [number, number, number, number] // x, z, yaw, scale
const SCAN_IDS = ['trashbag', 'metal_trash_can', 'cardboard_box_01', 'utility_box_02', 'Barrel_02'] as const
type ScanId = (typeof SCAN_IDS)[number]
const SOLID: Partial<Record<ScanId, number>> = { metal_trash_can: 1.0, utility_box_02: 1.1, Barrel_02: 0.9 }

export class StreetClutter {
  /** where the cars and the bigger pieces stand (for walking into them) */
  readonly boxes: Box[] = []
  private readonly poses = new Map<ScanId, Pose[]>()

  constructor(t: Tracker, root: THREE.Object3D, tier: 'low' | 'medium' | 'high', avoid: readonly [number, number][]) {
    let s = 913
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    // the cars
    const C = CLUTTER.cars, geo = carGeometry('parked'), mat = carMaterials(t, 'parked')
    t.track(geo.shell); t.track(geo.rims)
    const shell = new THREE.InstancedMesh(geo.shell, mat.shell, C.length), wheels = new THREE.InstancedMesh(geo.rims, mat.rims, C.length)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color()
    C.forEach(([x, z, alongZ, back], i) => {
      const yaw = (alongZ ? Math.PI / 2 : 0) + (back ? Math.PI : 0) + (r() - 0.5) * 0.16
      const flat = r() < 0.3 ? (r() < 0.5 ? -1 : 1) * 0.035 : 0 // a flat tyre: it leans
      m4.compose(v.set(x, 0, z), q.setFromEuler(e.set(flat, yaw, 0, 'YXZ')), one)
      shell.setMatrixAt(i, m4); wheels.setMatrixAt(i, m4)
      shell.setColorAt(i, col.setHex(CLUTTER.paint[i % CLUTTER.paint.length]).multiplyScalar(0.8 + r() * 0.3))
      const hl = CAR.length / 2 + 0.1, hw = CAR.width / 2 + 0.05
      this.boxes.push(alongZ ? { minX: x - hw, maxX: x + hw, minZ: z - hl, maxZ: z + hl, top: 1.4 } : { minX: x - hl, maxX: x + hl, minZ: z - hw, maxZ: z + hw, top: 1.4 })
    })
    shell.castShadow = wheels.castShadow = shell.receiveShadow = true
    shell.name = 'parked-cars'; wheels.name = 'parked-wheels'
    root.add(shell, wheels)
    // the junk: groups in the gutters of the four roads (at ±25, 10 m wide), not on the crossings, the ends, by a
    // car or by a fire
    const clear = (x: number, z: number, d: number): boolean =>
      C.every(([cx, cz]) => Math.hypot(cx - x, cz - z) > 3.6 + d) && avoid.every(([ax, az]) => Math.hypot(ax - x, az - z) > 2.5 + d)
    const put = (id: ScanId, x: number, z: number, yaw: number, sc = 1): void => { const l = this.poses.get(id) ?? []; l.push([x, z, yaw, sc]); this.poses.set(id, l) }
    const n = Math.round(CLUTTER.junk.per * (tier === 'low' ? CLUTTER.junk.low : 1))
    for (const road of [-25, 25]) for (const alongZ of [true, false]) {
      for (let k = 0; k < n; k++) {
        const a = -66 + r() * 132
        if (Math.abs(a - 25) < 7 || Math.abs(a + 25) < 7) continue
        const side = r() < 0.5 ? -1 : 1, off = road + side * (4.35 - r() * 0.3)
        const x = alongZ ? off : a, z = alongZ ? a : off
        if (!clear(x, z, 0)) continue
        const kind = r(), yaw = (alongZ ? 0 : Math.PI / 2) + (side < 0 ? Math.PI : 0)
        const along = (d: number): [number, number] => (alongZ ? [x, z + d] : [x + d, z])
        if (kind < 0.3) { // a heap of bin bags
          for (let b = 0, nb = 2 + Math.floor(r() * 4); b < nb; b++) { const [bx, bz] = along((r() - 0.5) * 1.6); put('trashbag', bx + (r() - 0.5) * 0.5, bz + (r() - 0.5) * 0.5, r() * 6.28, 0.9 + r() * 0.35) }
        } else if (kind < 0.45) { // bins, a bag fallen by them
          put('metal_trash_can', x, z, yaw + (r() - 0.5) * 0.3)
          const [bx, bz] = along(1.3); put('trashbag', bx, bz, r() * 6.28)
        } else if (kind < 0.65) { // boxes, dumped
          for (let b = 0, nb = 2 + Math.floor(r() * 3); b < nb; b++) { const [bx, bz] = along((r() - 0.5) * 1.8); put('cardboard_box_01', bx + (r() - 0.5) * 0.6, bz + (r() - 0.5) * 0.6, r() * 6.28, 0.9 + r() * 0.4) }
        } else if (kind < 0.82) put('Barrel_02', x, z, r() * 6.28)
        else put('utility_box_02', x, z, yaw)
      }
    }
    for (const [id, ps] of this.poses) {
      const solid = SOLID[id]
      if (solid) for (const [x, z, , sc] of ps) { const h = 0.32 * sc; this.boxes.push({ minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h, top: solid }) }
    }
    this.load(t, root)
  }

  /** Each scan: its meshes merged per material, one instanced mesh per material. */
  private load(t: Tracker, root: THREE.Object3D): void {
    const L = new GLTFLoader(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
    for (const [id, ps] of this.poses) {
      L.loadAsync(`./eras/modern/scans/${id}.glb`).then((g) => {
        const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
        g.scene.updateMatrixWorld(true)
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
          for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
          const l = byMat.get(m.material as THREE.Material) ?? []; l.push(geo.index ? geo.toNonIndexed() : geo); byMat.set(m.material as THREE.Material, l)
        })
        const done = (): void => g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
        if (t.disposed) { for (const l of byMat.values()) for (const x of l) x.dispose(); done(); return }
        // stand it on the ground, centred
        const box = new THREE.Box3()
        for (const l of byMat.values()) for (const x of l) { x.computeBoundingBox(); box.union(x.boundingBox!) }
        const c = box.getCenter(new THREE.Vector3())
        for (const [mat, l] of byMat) {
          const geo = t.track(mergeGeometries(l, false)!); for (const x of l) x.dispose()
          geo.translate(-c.x, -box.min.y, -c.z)
          const mm = t.track((mat as THREE.MeshStandardMaterial).clone())
          mm.color.multiplyScalar(0.8) // grimed
          const im = new THREE.InstancedMesh(geo, mm, ps.length)
          ps.forEach(([x, z, yaw, s], i) => im.setMatrixAt(i, m4.compose(v.set(x, 0, z), q.setFromAxisAngle(up, yaw), sc.setScalar(s))))
          im.castShadow = id === 'metal_trash_can' || id === 'utility_box_02'; im.receiveShadow = true // the small things cast none (triangles)
          im.name = `clutter-${id}`
          root.add(im)
        }
        done()
      }).catch((e) => console.warn('clutter', id, e))
    }
  }
}
