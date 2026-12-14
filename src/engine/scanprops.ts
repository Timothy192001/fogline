// Photo-scanned props (Poly Haven, CC0; slimmed by tools/forge/scans/scans.mjs into public/eras/modern/scans/) for
// any of the games: each scan's meshes merged per material and stood on the origin (centred, its foot at y 0), then
// drawn as one instanced mesh per material at the poses given. Loads in the background; nothing shows until then.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface ScanSet {
  /** the scan's Poly Haven id (a .glb in public/eras/modern/scans/) */
  id: string
  /** where each copy goes (position, turn, scale) */
  poses: THREE.Matrix4[]
  /** casts shadows */
  cast?: boolean
  /** multiplies the scan's own colour (grime, frost, a cold night) */
  tint?: THREE.ColorRepresentation
}

const base = (): string => (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'

/** Load the sets and add them to `root`. `track` takes every geometry and material made (to free on leave);
 *  `alive` says whether the scene is still there when a scan arrives. Resolves with the meshes added. */
export async function placeScans(root: THREE.Object3D, sets: ScanSet[], track: <T>(o: T) => T, alive: () => boolean, name = 'scan'): Promise<THREE.InstancedMesh[]> {
  const L = new GLTFLoader(), out: THREE.InstancedMesh[] = []
  await Promise.all(sets.filter((s) => s.poses.length).map(async (s) => {
    let g: { scene: THREE.Group }
    try { g = await L.loadAsync(`${base()}eras/modern/scans/${s.id}.glb`) } catch (e) { console.warn('scan', s.id, e); return }
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
    g.scene.updateMatrixWorld(true)
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
      const l = byMat.get(m.material as THREE.Material) ?? []
      l.push(geo.index ? geo.toNonIndexed() : geo)
      byMat.set(m.material as THREE.Material, l)
    })
    const free = (): void => g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
    if (!alive()) {
      for (const l of byMat.values()) for (const x of l) x.dispose()
      for (const m of byMat.keys()) { for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); m.dispose() }
      free(); return
    }
    const box = new THREE.Box3()
    for (const l of byMat.values()) for (const x of l) { x.computeBoundingBox(); box.union(x.boundingBox!) }
    const c = box.getCenter(new THREE.Vector3())
    for (const [mat, l] of byMat) {
      const geo = track(mergeGeometries(l, false)!)
      for (const x of l) x.dispose()
      geo.translate(-c.x, -box.min.y, -c.z)
      const mm = track(mat as THREE.MeshStandardMaterial) // the scan's own material (its textures freed with it)
      if (s.tint !== undefined) mm.color.multiply(new THREE.Color(s.tint))
      const im = new THREE.InstancedMesh(geo, mm, s.poses.length)
      s.poses.forEach((p, i) => im.setMatrixAt(i, p))
      im.computeBoundingSphere()
      im.castShadow = !!s.cast; im.receiveShadow = true
      im.name = `${name}-${s.id}`
      root.add(im); out.push(im)
    }
    free()
  }))
  return out
}

/** A pose: at (x, y, z), turned `yaw` about up, tipped a little (`tilt` rad about x and z), scaled `s`. */
export function scanPose(x: number, y: number, z: number, yaw: number, s: number, tiltX = 0, tiltZ = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, tiltZ, 'YXZ')), new THREE.Vector3(s, s, s))
}
