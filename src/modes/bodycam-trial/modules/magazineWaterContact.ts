import * as THREE from 'three'
import { CONTACT, FloorWater, LandingTracker, splash, type Ground, type Landing } from '../magazineWaterContact.ts'
import { PUDDLES } from '../puddles.ts'

// Structural subset of the trial registry, so this file builds without it.
interface WaterState {
  player: { position: THREE.Vector3 }
}

interface WaterHost {
  scene: THREE.Scene
  register(hooks: {
    order: number
    onUpdate(dt: number, state: WaterState): void
    dispose(): void
  }): void
}

/** What modules/puddles.ts hands the floor material (asylumMaterials.ts). */
interface Mirror {
  mirror: THREE.IUniform
  mirrorLevel: THREE.IUniform
  rings: THREE.IUniform
}

/** Rows of the water map added per frame: about forty frames in all, and a
 * fraction of a millisecond in each. */
const ROWS_PER_FRAME = 64
/** How far above and below the landing point the floor is looked for. */
const PROBE = 0.08

export function registerBodycamModule(api: WaterHost): void {
  const { scene } = api
  const tracker = new LandingTracker()
  const water = new FloorWater()
  const ray = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3()
  const hits: THREE.Intersection[] = []
  let spent: THREE.InstancedMesh | undefined
  let floor: THREE.Mesh | undefined
  let wait = 0

  /** The pool comes with the pistol and the floor with the asylum's textures.
   * Either may also be taken away again. Look for them a few times a second. */
  function find(dt: number) {
    if (spent && !spent.parent) {
      spent = undefined
      tracker.reset()
    }
    if (floor && !floor.parent?.parent) floor = undefined
    if (spent && floor) return
    wait -= dt
    if (wait > 0) return
    wait = 0.25
    if (!spent) {
      const found = scene.getObjectByName('Spent magazines')
      if (found instanceof THREE.InstancedMesh) spent = found
    }
    if (!floor) {
      const found = scene.getObjectByName('Asylum floor')
      if (found instanceof THREE.Mesh) floor = found
    }
  }

  /** The ring buffer the floor is drawing ripples from, if it is drawing any. */
  function mirrorRings(): Float32Array | undefined {
    const material = floor?.material
    if (!material || Array.isArray(material)) return
    const uniforms = material.userData.mirror as Mirror | undefined
    if (!uniforms?.mirror.value || !(uniforms.mirrorLevel.value > 0)) return
    const rings = uniforms.rings.value
    return rings instanceof Float32Array && rings.length === PUDDLES.rings * 4 ? rings : undefined
  }

  /** Is the first thing under the corner the tiled slab itself? Loose paper,
   * boards, bed feet and the like keep a magazine out of the water. */
  function onTile(x: number, z: number, level: number) {
    const set = floor?.parent
    if (!floor || !set) return false
    from.set(x, level + PROBE, z)
    ray.set(from, down)
    ray.near = 0
    ray.far = 2 * PROBE
    hits.length = 0
    ray.intersectObject(set, true, hits)
    const first = hits.find(hit => hit.object.visible)
    return first?.object === floor && (first.face?.normal.y ?? 0) > 0.7
  }

  function land(landing: Landing, level: number, rings: Float32Array) {
    const ground: Ground = {
      reflecting: true,
      wetness: water.at(landing.x, landing.z),
      tile: false,
    }
    // The cheap test first: most of the floor is dry.
    if (!(ground.wetness >= CONTACT.wet)) return
    ground.tile = onTile(landing.x, landing.z, level)
    splash(landing, ground, rings)
  }

  api.register({
    // After the drop has stepped the magazines (25) and the puddles have aged
    // their rings and added this frame's footfalls (95).
    order: 96,
    onUpdate(dt, { player }) {
      if (!water.ready) water.build(ROWS_PER_FRAME)
      find(dt)
      if (!spent) return
      const landings = tracker.observe(spent.instanceMatrix.array, spent.count, dt, player.position.y)
      if (!landings.length) return
      const rings = mirrorRings()
      if (!rings) return
      for (const landing of landings) land(landing, player.position.y, rings)
    },
    dispose() {
      tracker.reset()
      hits.length = 0
      spent = floor = undefined
    },
  })
}
