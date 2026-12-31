import { BufferAttribute, BufferGeometry, InstancedMesh, PlaneGeometry, ShaderMaterial, SpotLight } from 'three'
import { partnerBeamDisc, usePartnerBeamDiscs } from '../phonePartnerBeamDiscs.ts'
import type { BodycamAPI } from '../registry.ts'

export function registerBodycamModule({ settings, state, register }: BodycamAPI) {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (!usePartnerBeamDiscs(settings.quality, coarse)) return

  let restore: (() => void) | undefined

  function attach() {
    if (restore) return
    // The character loads asynchronously. Check just the published lights
    // until its torch arrives, even if that takes many frames.
    const beam = state.lights.find(light => light.name === 'Partner flashlight')
    if (!(beam instanceof SpotLight)) return
    const haze = beam.children.find(child => child.name === 'Partner flashlight haze')
    if (!(haze instanceof InstancedMesh)) return
    const { geometry: plane, material } = haze
    if (!(plane instanceof PlaneGeometry) || plane.parameters.width !== 1 || plane.parameters.height !== 1 ||
        !(material instanceof ShaderMaterial) || !material.vertexShader.includes('disc = position.xy * 2.0') ||
        !material.fragmentShader.includes('dot(disc, disc) >= 1.0')) return

    // Keep the same frustum decisions at the edge of a sweep. Three normally
    // derives this cached instance bound from the plane on the first draw.
    if (!haze.boundingSphere) haze.computeBoundingSphere()
    const { position, index } = partnerBeamDisc()
    const disc = new BufferGeometry()
    disc.setAttribute('position', new BufferAttribute(position, 3))
    disc.setIndex(new BufferAttribute(index, 1))

    const release = () => {
      haze.removeEventListener('removed', release)
      if (haze.geometry === disc) haze.geometry = plane
      restore = undefined
      disc.dispose()
    }
    // If the partner stops independently it removes the mesh, then disposes
    // its current geometry. Return the borrowed plane before that happens.
    restore = release
    haze.addEventListener('removed', release)
    haze.geometry = disc
  }

  register({
    order: 16, // partner runs at 15, so normal teardown restores its plane first
    onInit: attach,
    onBeforeRender: attach,
    dispose() { restore?.() },
  })
}
