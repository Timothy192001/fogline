import * as THREE from 'three'
import { flashTextures, haloTexture, type Kit } from '../../weaponModel.ts'
import type { createModel } from './model.ts'

// One reusable hull and one short flash. At this cadence the previous hull
// has already left the picture. Scene illumination belongs to the host.
export function createEffects(kit: Kit, model: ReturnType<typeof createModel>) {
  const { gun, port, spent, muzzle } = model
  const stars = flashTextures(), halo = haloTexture()
  kit.textures.push(...stars, halo)
  const plane = new THREE.PlaneGeometry()
  function glow(map: THREE.Texture, color: number) {
    const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      color, map, transparent: true, blending: THREE.AdditiveBlending, fog: false, depthWrite: false,
    }))
    mesh.visible = false
    mesh.renderOrder = 10
    muzzle.add(mesh)
    return mesh
  }
  const flame = glow(stars[0], 0xffffff), bloom = glow(halo, 0xffbf79)
  const origin = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const spin = new THREE.Quaternion(), angles = new THREE.Euler()
  let index = 0
  function update(flash: number, t: number) {
    if (flash > 0 && !flame.visible) {
      index = (index + 1) % stars.length
      flame.material.map = stars[index]
      flame.rotation.z = index * 0.36 - 0.32
    }
    flame.visible = bloom.visible = flash > 0
    flame.material.opacity = 1.85 * flash
    flame.scale.set(0.33, 0.205, 1)
    bloom.material.opacity = 0.52 * flash
    bloom.scale.setScalar(0.58)
    kit.look.glow.value = flash * 12
    kit.look.glowPos.value.copy(muzzle.position).applyMatrix4(gun.matrix)

    if (t >= 0 && t < 0.51) {
      if (!spent.visible) {
        origin.copy(port.position).applyMatrix4(gun.matrix)
        rotation.copy(gun.quaternion)
        spent.visible = true
      }
      spent.position.set(1.26 * t, 1.37 * t - 4.905 * t * t, -0.58 * t).add(origin)
      spent.quaternion.copy(rotation).multiply(spin.setFromEuler(angles.set(11 * t, -22 * t, 6 * t)))
    } else spent.visible = false
  }
  return { update, dispose() { flame.material.dispose(); bloom.material.dispose() } }
}
