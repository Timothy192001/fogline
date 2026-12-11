// Blighthold props (Step 25): meshopt-compressed GLBs packed by tools/blight/pack-glb.mjs with full/.lod/.far
// levels. Materials are swapped by name for shared ones (one material per surface type for the whole village:
// `prop_wood` -> the village's wood, `prop_iron` -> its iron), so props batch and wear the shipped texture sets.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { urlFor } from './assets.ts'
import { PropLod } from './lod.ts'
import type { Tracker } from './memory.ts'

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

export const PROP_LEVELS = ['', '.lod', '.far'] as const

/** Load a prop's three levels; materials named in `shared` are replaced (the GLB's own are freed). */
export async function loadPropLevels(t: Tracker, name: string, shared: Record<string, THREE.Material>): Promise<THREE.Object3D[]> {
  const scenes = await Promise.all(PROP_LEVELS.map((s) => loader.loadAsync(urlFor(`models/${name}${s}.glb`)).then((g) => g.scene)))
  for (const sc of scenes) {
    sc.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const own = m.material as THREE.Material
      const use = shared[own.name]
      if (use) { m.material = use; own.dispose() }
      else t.track(own)
      t.track(m.geometry)
      m.castShadow = m.receiveShadow = true
    })
  }
  return scenes
}

/**
 * Place copies of a prop; returns their LOD holders. Geometry is always shared. Materials are shared too, except
 * when cross-fading (High/Ultra): a dither fade needs its own uniform per level per copy, so each gets a plain
 * clone of the shared material, reported through `onMaterial` (add it to texture slots and the wet list; the
 * caller patches probes and shadows on the placed objects afterwards).
 */
export function placeProps(levels: THREE.Object3D[], spots: { x: number; y: number; z: number; rot?: number }[], dither: boolean,
  onMaterial: (copy: THREE.MeshStandardMaterial, shared: THREE.Material) => void = () => {}): PropLod[] {
  return spots.map((p) => {
    const copies = levels.map((l) => {
      const c = l.clone()
      if (dither) c.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const shared = m.material as THREE.MeshStandardMaterial
        const own = shared.clone()
        own.userData = {} // a fresh material: its own probe / shadow / dither patches
        const dry = shared.userData.dry as { color: THREE.Color; roughness: number } | undefined
        if (dry) { own.color.copy(dry.color); own.roughness = dry.roughness }
        m.material = own
        onMaterial(own, shared)
      })
      return c
    })
    const lod = new PropLod(copies, dither)
    lod.object.position.set(p.x, p.y, p.z)
    lod.object.rotation.y = p.rot ?? 0
    return lod
  })
}
