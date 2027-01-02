import type { Material, Mesh } from 'three'
import type { BodycamAPI } from '../registry.ts'
import { inlayFragment } from '../entryParquet.ts'

function inlay(material: Material) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey
  const patched: Material['onBeforeCompile'] = function (shader, renderer) {
    compile.call(material, shader, renderer)
    shader.fragmentShader = inlayFragment(shader.fragmentShader)
  }
  const cacheKey = () => key.call(material) + '|entry-parquet-v1'
  material.onBeforeCompile = patched
  material.customProgramCacheKey = cacheKey
  material.needsUpdate = true
  return () => {
    if (material.onBeforeCompile === patched) material.onBeforeCompile = compile
    if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = key
    material.needsUpdate = true
  }
}

/** The hall is added as a complete group after its first compile. Keep
 * the same floor mesh and material so the puddle pass can still hide it. */
export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let current: Material | undefined
  let restore: (() => void) | undefined
  function sync() {
    const hall = scene.children.find(o => o.name === 'Asylum corridor')
    const floor = hall?.children.find(o => o.name === 'Asylum floor') as Mesh | undefined
    const material = floor?.material
    const next = material && !Array.isArray(material) && material.userData.mirror ? material : undefined
    if (next === current) return
    restore?.()
    current = next
    restore = next && inlay(next)
  }
  register({
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      restore?.()
      restore = current = undefined
    },
  })
}
