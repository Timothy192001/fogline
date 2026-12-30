import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Scene } from 'three'
import { phoneSmokeEnabled, smokeOctagon } from '../phoneSmoke.ts'

interface SmokeHost {
  scene: Scene
  register(hooks: { order: number; onInit(): void; dispose(): void }): void
}

function trimSmoke(scene: Scene) {
  const smoke = scene.getObjectByName('Gun smoke')
  if (!(smoke instanceof Mesh) || !(smoke.geometry instanceof InstancedBufferGeometry)) return
  const quad = smoke.geometry
  const { position, ball, look } = quad.attributes
  if (position?.count !== 4 || position.itemSize !== 3 || quad.index?.count !== 6 ||
      !(ball instanceof InstancedBufferAttribute) || ball.itemSize !== 4 ||
      !(look instanceof InstancedBufferAttribute) || look.itemSize !== 3 || look.count !== ball.count) return

  const { positions, indices } = smokeOctagon()
  const outline = new InstancedBufferGeometry()
  outline.setAttribute('position', new BufferAttribute(positions, 3))
  outline.setIndex(indices)
  // drawSmoke writes to these exact objects, including their upload versions.
  outline.setAttribute('ball', ball)
  outline.setAttribute('look', look)
  outline.instanceCount = quad.instanceCount
  smoke.geometry = outline

  return () => {
    if (smoke.geometry === outline) smoke.geometry = quad
    outline.dispose()
  }
}

export function registerBodycamModule(api: SmokeHost): void {
  let restore: (() => void) | undefined
  api.register({
    // Discharge creates the mesh at 25. Reverse teardown gives it the quad
    // back before it disposes smoke.mesh.geometry.
    order: 26,
    onInit() {
      if (phoneSmokeEnabled(globalThis.matchMedia)) restore = trimSmoke(api.scene)
    },
    dispose() {
      restore?.()
      restore = undefined
    },
  })
}
