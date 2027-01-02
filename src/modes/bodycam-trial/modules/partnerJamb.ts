import type { InstancedMesh, ShaderMaterial, SpotLight } from 'three'
import type { BodycamAPI } from '../registry.ts'
import { jambShaders } from '../partnerJamb.ts'

function bind(mesh: InstancedMesh) {
  const material = mesh.material as ShaderMaterial
  if (!material?.isShaderMaterial || typeof material.uniforms.shadowed?.value !== 'boolean') return
  const { vertexShader, fragmentShader } = material
  const patched = jambShaders(vertexShader, fragmentShader)
  if (!patched) return

  // makePartnerHaze owns a dedicated material and updates its uniform slots
  // at draw time. Keep them live, including the first shadow map allocated
  // between the registry's before-render hook and the actual draw.
  material.vertexShader = patched.vertexShader
  material.fragmentShader = patched.fragmentShader
  material.needsUpdate = true
  return {
    mesh, material,
    restore() {
      if (material.vertexShader === patched.vertexShader) material.vertexShader = vertexShader
      if (material.fragmentShader === patched.fragmentShader) material.fragmentShader = fragmentShader
      material.needsUpdate = true
    },
  }
}

export function registerBodycamModule({ scene, renderer, state, register }: BodycamAPI) {
  let active: ReturnType<typeof bind>

  // Both siblings load asynchronously. Search the small light list and
  // immediate children only, even when the character never loads.
  function unshadowedHaze() {
    const beam = state.lights.find(light => light.name === 'Partner flashlight') as SpotLight | undefined
    if (!beam?.isSpotLight || beam.parent?.parent !== scene) return
    if (renderer.shadowMap.enabled && beam.castShadow && beam.shadow.map) return
    if (!scene.children.some(child => child.name === 'Asylum corridor')) return
    const mesh = beam.children.find(child => child.name === 'Partner flashlight haze') as InstancedMesh | undefined
    return mesh?.isInstancedMesh ? mesh : undefined
  }

  register({
    order: 16, // after the partner, before reflection and main draws
    onBeforeRender() {
      const mesh = unshadowedHaze()
      if (active && active.mesh === mesh && active.material === mesh.material) return
      active?.restore()
      active = mesh && bind(mesh)
    },
    dispose() {
      active?.restore()
      active = undefined
    },
  })
}
