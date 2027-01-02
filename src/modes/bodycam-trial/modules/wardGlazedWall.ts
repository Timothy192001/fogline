import type { Mesh, MeshStandardMaterial } from 'three'
import type { BodycamAPI } from '../registry.ts'
import { glaze } from '../wardGlazedWall.ts'

function install(material: MeshStandardMaterial) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey
  const compile: typeof before = function (this: MeshStandardMaterial, shader, renderer) {
    before.call(this, shader, renderer)
    glaze(shader)
  }
  const cache = () => key.call(material) + ':ward-glazed-wall-v1'
  material.onBeforeCompile = compile
  material.customProgramCacheKey = cache
  material.needsUpdate = true // Asylum precompiles before joining the scene.
  return () => {
    if (material.onBeforeCompile === compile) material.onBeforeCompile = before
    if (material.customProgramCacheKey === cache) material.customProgramCacheKey = key
    material.needsUpdate = true
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let restore: (() => void) | undefined
  function sync() {
    restore?.()
    restore = undefined
    const hall = scene.children.find(o => o.name === 'Asylum corridor')
    const wall = hall?.getObjectByName('Asylum wall') as Mesh | undefined
    const material = wall?.material as MeshStandardMaterial | undefined
    if (wall?.isMesh && material?.isMeshStandardMaterial && material.name === 'wall') {
      restore = install(material)
    }
  }
  function changed({ child }: { child: { name: string } }) {
    if (child.name === 'Asylum corridor') sync()
  }
  register({
    onInit() {
      scene.addEventListener('childadded', changed)
      scene.addEventListener('childremoved', changed)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', changed)
      scene.removeEventListener('childremoved', changed)
      restore?.()
      restore = undefined
    },
  })
}
