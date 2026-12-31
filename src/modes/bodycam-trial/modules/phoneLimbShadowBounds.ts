import type { Mesh, ShaderMaterial } from 'three'
import type { BodycamAPI } from '../registry.ts'

export function useLimbBounds(quality: string, coarse: boolean) {
  return coarse && (quality === 'auto' || quality === 'low')
}

// Match only the floor placement block in contacts.ts. Keep the original
// bounds for projections shorter than a millimetre, including coincident
// endpoints. Never normalize a zero vector or shorten a cap in this case.
export const MIN_PROJECTION = 0.001
const stock = /* glsl */ `vec2 lo = min(a.xz, endPoint.xz) - REACH * radius;
        vec2 hi = max(a.xz, endPoint.xz) + REACH * radius;
        vec2 floorXZ = mix(lo, hi, position.xy);`

// The floor projection of the 3D capsule fits inside the 2D capsule with
// the same radius. Place each pair of corners at its endpoint, padded by
// the full fade distance both along and across the bone. The positive
// determinant keeps the floor-facing winding even for reversed endpoints.
const oriented = /* glsl */ `vec2 floorXZ;
        vec2 delta = endPoint.xz - a.xz;
        float span = length(delta);
        if (span < ${MIN_PROJECTION}) {
          ${stock.replace('vec2 floorXZ', 'floorXZ')}
        } else {
          vec2 along = delta / span;
          vec2 across = vec2(-along.y, along.x);
          vec2 offset = (position.xy * 2.0 - 1.0) * (REACH * radius);
          floorXZ = mix(a.xz, endPoint.xz, position.x) + along * offset.x + across * offset.y;
        }`

type ContactMaterial = Pick<ShaderMaterial, 'vertexShader' | 'needsUpdate'>

export function alignLimbBounds(material: ContactMaterial) {
  const original = material.vertexShader
  if (!original.includes(stock)) return
  const patched = original.replace(stock, oriented)
  material.vertexShader = patched
  material.needsUpdate = true

  return () => {
    if (material.vertexShader !== patched) return
    material.vertexShader = original
    material.needsUpdate = true
  }
}

export function registerBodycamModule(api: BodycamAPI) {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (!useLimbBounds(api.settings.quality, coarse)) return

  let restore: (() => void) | undefined
  api.register({
    // Contacts (35) adds the mesh synchronously. Run before its first
    // compile and restore before the owner disposes it in reverse order.
    order: 36,
    onInit() {
      const mesh = api.scene.getObjectByName('Floor contacts') as Mesh | undefined
      if (!mesh?.isMesh || Array.isArray(mesh.material)) return
      const material = mesh.material as ShaderMaterial
      if (material?.isShaderMaterial) restore = alignLimbBounds(material)
    },
    dispose() {
      restore?.()
      restore = undefined
    },
  })
}
