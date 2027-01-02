import * as THREE from 'three'
import type { Vec } from '../bounce.ts'
import {
  LampLoan, ReturnFilter, STATUE_RETURN, blendLamp, readLamp, traceStatue,
  type Actor, type Beam, type Layout, type StatueFrame, type StoneReturn,
} from '../statueLightReturn.ts'

// Structural subset of the trial registry, so this file builds without it.
interface ReturnState {
  zombies: { root: THREE.Object3D; alive: boolean }[]
  lights: THREE.Light[]
  dark: boolean
}

interface ReturnHost {
  scene: THREE.Scene
  register(hooks: {
    order: number
    onUpdate(dt: number): void
    onBeforeRender(state: ReturnState): void
    onAfterRender(): void
    dispose(): void
  }): void
}

const STATUE = 'Weathered stone figure' // modules/stoneFigure.ts
const LAMP = 'Flashlight bounce' // modules/bounce.ts, order 60
const BEAM = 'Body flashlight' // modules/lighting.ts
const PARTNER = 'Flashlight partner'
const LAYOUTS: Readonly<Record<string, Layout>> = { 'Asylum corridor': 'corridor', Asylum: 'gallery' }
/** Seconds between scene searches while the statue or the lamp is missing. */
const SEARCH = 0.5

/** In the scene and drawn: every ancestor visible, right up to the scene. */
function shown(object: THREE.Object3D, scene: THREE.Scene) {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    if (!node.visible) return false
    if (node === scene) return true
  }
  return false
}

function worldPoint(object: THREE.Object3D, scene: THREE.Scene, into: THREE.Vector3): Vec {
  if (object.parent === scene) into.copy(object.position)
  else {
    object.updateWorldMatrix(true, false)
    into.setFromMatrixPosition(object.matrixWorld)
  }
  return [into.x, into.y, into.z]
}

/** Whether the hall's own batches stand between the lens and the lit stone,
 * at a few checks a second. Door jambs and ribs are the only candidates, and
 * they matter only at grazing angles, so a slightly stale answer is fine. */
function hallProbe() {
  const caster = new THREE.Raycaster()
  const hits: THREE.Intersection[] = []
  const meshes: THREE.Object3D[] = []
  const last = { from: [0, 0, 0] as Vec, to: [0, 0, 0] as Vec, age: Infinity, hidden: false }
  const moved = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.25

  return {
    age(dt: number) { last.age += dt },
    hidden(hall: THREE.Object3D, statue: THREE.Object3D, from: Vec, to: Vec) {
      if (last.age < STATUE_RETURN.probe && !moved(from, last.from) && !moved(to, last.to)) return last.hidden
      last.age = 0
      last.from = from
      last.to = to
      const { origin, direction } = caster.ray
      origin.set(...from)
      direction.set(...to).sub(origin)
      const length = direction.length()
      direction.divideScalar(length || 1)
      caster.near = STATUE_RETURN.near
      caster.far = Math.max(caster.near, length - 0.12)
      meshes.length = hits.length = 0
      for (const child of hall.children) {
        if (child !== statue && child.visible && (child as THREE.Mesh).isMesh) meshes.push(child)
      }
      hall.updateWorldMatrix(true, true)
      caster.intersectObjects(meshes, false, hits)
      last.hidden = hits.length > 0
      return last.hidden
    },
  }
}

export function registerBodycamModule({ scene, register }: ReturnHost): void {
  const filter = new ReturnFilter()
  const loan = new LampLoan()
  const probe = hallProbe()
  const scratch = new THREE.Vector3()
  const beamTint = new THREE.Color(1, 1, 1)
  let statue: THREE.Mesh | undefined
  let lamp: THREE.SpotLight | undefined
  let search = 0, elapsed = 0

  /** Cached lookups, revalidated every frame and searched for at intervals. */
  function find(dt: number) {
    if (statue && !shown(statue, scene)) statue = undefined
    if (lamp && lamp.parent !== scene) lamp = undefined
    search -= dt
    if ((statue && lamp) || search > 0) return
    search = SEARCH
    const figure = scene.getObjectByName(STATUE)
    if (!statue && figure instanceof THREE.Mesh && shown(figure, scene)) statue = figure
    const bounce = scene.children.find(child => child.name === LAMP)
    if (!lamp && bounce instanceof THREE.SpotLight) lamp = bounce
  }

  function readBeam(lights: THREE.Light[]): Beam | null {
    const beam = lights.find(light => light.name === BEAM)
    if (!(beam instanceof THREE.SpotLight) || !beam.visible || !(beam.intensity > 0) || !beam.parent) return null
    const origin = worldPoint(beam, scene, scratch)
    const aim = worldPoint(beam.target, scene, scratch)
    beamTint.copy(beam.color)
    return { origin, way: [aim[0] - origin[0], aim[1] - origin[1], aim[2] - origin[2]] }
  }

  function readStatue(): StatueFrame | null {
    const layout = statue?.parent ? LAYOUTS[statue.parent.name] : undefined
    if (!statue || !layout) return null
    statue.updateWorldMatrix(true, false)
    return { matrix: statue.matrixWorld.elements, layout }
  }

  function readActors(zombies: ReturnState['zombies']): Actor[] {
    const actors: Actor[] = []
    // Bodies on the floor are left out, as in the bounce: the beam passes over them.
    for (const { root, alive } of zombies) {
      if (alive && shown(root, scene)) {
        const [x, y, z] = worldPoint(root, scene, scratch)
        actors.push({ x, y, z })
      }
    }
    const partner = scene.children.find(child => child.name === PARTNER)
    if (partner?.visible) {
      const [x, y, z] = worldPoint(partner, scene, scratch)
      actors.push({ x, y, z })
    }
    return actors
  }

  register({
    order: STATUE_RETURN.order,
    onUpdate(dt) {
      elapsed += dt
      probe.age(dt)
      find(dt)
    },
    onBeforeRender({ zombies, lights, dark }) {
      // A draw that threw skipped our restore, and the bounce has since
      // written this frame's lamp. Its values stand; ours are gone.
      if (loan.active) loan.forget()
      const dt = elapsed
      elapsed = 0
      if (!lamp || lamp.parent !== scene || dark) {
        filter.reset()
        return
      }

      const beam = readBeam(lights)
      // No beam, no return: it goes out with the flashlight, not after it.
      if (!beam) {
        filter.reset()
        return
      }
      const frame = readStatue()
      let goal: StoneReturn = traceStatue(beam, frame, frame ? readActors(zombies) : [])
      if (goal.pose && goal.centroid && statue?.parent &&
          probe.hidden(statue.parent, statue, beam.origin, goal.centroid)) {
        goal = traceStatue(null, null)
      }
      const blend = filter.step(dt, goal)
      if (!(blend > 1e-3) || !filter.pose) return

      // The stone hands back the beam's own colour, tinted by the limestone.
      const [r, g, b] = filter.pose.color
      const stone = { ...filter.pose, color: [r * beamTint.r, g * beamTint.g, b * beamTint.b] as Vec }
      loan.lend(lamp, blendLamp(readLamp(lamp), stone, blend))
    },
    onAfterRender() {
      loan.restore()
    },
    dispose() {
      loan.restore()
      filter.reset()
      statue = lamp = undefined
    },
  })
}
