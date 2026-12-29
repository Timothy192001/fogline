import * as THREE from 'three'
import { makeFinish } from './finish.ts'
import { makeFrame, makeMagazine, makeRelease, makeTrigger } from './lower.ts'
import { bore, layout, mm } from './profile.ts'
import { makeSlide } from './upper.ts'

export interface PistolOptions {
  fallback?: boolean
  steel?: THREE.MeshStandardMaterial
  pulse?: { value: number }
  /** Optional caller-owned tile shared across rigs with separate lighting. */
  tile?: THREE.DataTexture
}

/** Standalone, in metres. Parents may take ownership of individual pivots.
 * Travel along +Z, trigger about X, button along X, mag along local -Y. */
export function makeServicePistol(options: PistolOptions = {}) {
  const spec = layout(options.fallback)
  const finish = makeFinish(options.steel, options.pulse, options.tile)
  const root = new THREE.Group()
  root.name = 'Service pistol'
  const part = (name: string, geometry: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geometry, finish.material)
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const frame = part('Service receiver', makeFrame(spec))
  const slide = part('Service upper', makeSlide(spec.port))
  const trigger = part('Trigger blade', makeTrigger())
  const release = part('Magazine latch', makeRelease())
  const magazine = part('Service magazine', makeMagazine(spec.feed))
  trigger.position.set(0, -0.002, -0.052)
  release.position.set(-0.0118, -0.009, -0.024)
  magazine.position.set(0, spec.seatY * mm, spec.seatZ * mm)
  magazine.rotation.x = -spec.rake
  const muzzle = new THREE.Object3D(), ejectPort = new THREE.Object3D()
  muzzle.position.set(0, bore * mm, spec.muzzle * mm)
  ejectPort.position.set(0.012, 0.048, spec.port * mm)
  root.add(muzzle)
  slide.add(ejectPort)
  return {
    root, frame, slide, trigger, release, magazine, muzzle, ejectPort,
    dispose() {
      root.removeFromParent()
      for (const piece of [frame, slide, trigger, release, magazine]) {
        piece.removeFromParent()
        piece.geometry.dispose()
      }
      finish.dispose()
    },
  }
}
