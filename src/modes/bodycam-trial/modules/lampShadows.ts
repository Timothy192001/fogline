import * as THREE from 'three'
import { LAMP_SHADOWS, ShadowQueue, lampsCast } from '../lampShadows.ts'

// Structural subset of the trial registry, so this file builds without it.
interface Host {
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  state: { zombies: { root: THREE.Object3D }[] }
  register(hooks: {
    order: number
    onInit(): void
    onUpdate(dt: number): void
    onBeforeRender(): void
    dispose(): void
  }): void
}

/** The hall's three lamps, whichever version of it is standing. */
const HALLS = ['Asylum corridor', 'Trial corridor']
const COUNT = 3

/** The wall lamps' light stops at whatever is in front of it: the timber ribs,
 * the statue, a zombie walking past. */
export function registerBodycamModule({ scene, renderer, settings, state, register }: Host): void {
  if (!lampsCast(settings.quality, matchMedia('(pointer: coarse)').matches)) return
  const queue = new ShadowQueue()
  const cast = new Set<THREE.PointLight>()
  let hall: THREE.Object3D | undefined
  let lamps: THREE.PointLight[] = []
  let elapsed = 0

  function adopt(root: THREE.Object3D) {
    hall = root
    lamps = root.children.filter((o): o is THREE.PointLight => o instanceof THREE.PointLight).slice(0, COUNT)
    for (const lamp of lamps) {
      const { shadow } = lamp
      shadow.autoUpdate = false
      shadow.mapSize.setScalar(LAMP_SHADOWS.side)
      shadow.radius = LAMP_SHADOWS.soften
      shadow.bias = LAMP_SHADOWS.bias
      shadow.normalBias = LAMP_SHADOWS.normalBias
      shadow.camera.near = LAMP_SHADOWS.near
      // All at once, this first time. A lamp with nothing drawn lights nothing.
      shadow.needsUpdate = true
      lamp.castShadow = true
      cast.add(lamp)
    }
    queue.reset()
  }

  /** The finished hall is compiled against the plain one's lamps, so those
   * cast too, and the two sets can change places without a hitch. */
  function find() {
    for (const name of HALLS) {
      const root = scene.children.find(o => o.name === name)
      if (root?.visible) {
        if (root !== hall) adopt(root)
        return
      }
    }
  }

  function somebody(lamp: THREE.PointLight, partner: THREE.Object3D | undefined) {
    const { x, z } = lamp.position
    const lit = (o: THREE.Object3D) => o.visible && Math.hypot(o.position.x - x, o.position.z - z) < lamp.distance
    return state.zombies.some(({ root }) => lit(root)) || (!!partner && lit(partner))
  }

  register({
    order: 45, // after the lighting module, which turns shadows on
    onInit: find,
    onUpdate(dt) { elapsed += dt },
    onBeforeRender() {
      if (!renderer.shadowMap.enabled) return
      find()
      const partner = scene.children.find(o => o.name === 'Flashlight partner')
      const next = queue.next(elapsed, lamps.map(lamp => lamp.intensity > 0 ? somebody(lamp, partner) : null))
      elapsed = 0
      if (next >= 0) lamps[next].shadow.needsUpdate = true
    },
    dispose() {
      for (const lamp of cast) {
        lamp.castShadow = false
        lamp.shadow.dispose()
        lamp.shadow.map = null
      }
      cast.clear()
      lamps = []
      hall = undefined
    },
  })
}
