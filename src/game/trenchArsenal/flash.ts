// The shared muzzle flash (its star, bloom and flame sprites, its timing) drawn in the view model's
// own pass, on the gun at its muzzle. The world copy of the flash would be hidden by the parapet:
// the view model is drawn over the world, so its barrel pokes over the sandbags, but its muzzle in
// world space is often inside them. The smoke still goes into the world (index.ts).
import * as THREE from 'three'
import { flashCurve } from '../../shared/arsenal/handling.ts'
import { flameTexture, flashTextures, haloTexture } from '../../shared/arsenal/sprites.ts'

/** Halo around the star, as a multiple of its size (the shared bodycam lens uses 4.2: an eye at
 *  the shoulder sees less bloom than a chest camera). */
export const BLOOM = 3

export function createMuzzleFlash(random: () => number, reducedMotion = false) {
  const stars = flashTextures(), halo = haloTexture(), flame = flameTexture()
  const plane = new THREE.PlaneGeometry(1, 1)
  // a tongue along -z from the muzzle, two of them crossed
  const tongue = new THREE.PlaneGeometry(0.45, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2)
  const additive = (map: THREE.Texture, color: number, gain: number) => new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(gain), map, transparent: true,
    blending: THREE.AdditiveBlending, fog: false, depthWrite: false, side: THREE.DoubleSide,
  })
  const star = new THREE.Mesh(plane, additive(stars[0], 0xffffff, 2.2))
  const bloom = new THREE.Mesh(plane, additive(halo, 0xffd8a0, 1))
  const jet = new THREE.Mesh(tongue, additive(flame, 0xffe2b0, 1.6))
  const cross = new THREE.Mesh(tongue, jet.material)
  cross.rotation.z = Math.PI / 2
  const group = new THREE.Group()
  group.name = 'Shared muzzle flash'
  group.visible = false
  group.add(bloom, jet, cross, star)
  group.traverse((o) => { o.frustumCulled = false; o.renderOrder = 2 })
  let age = Infinity

  return {
    group,
    /** For the warm-up: compiled before the first shot needs them. */
    materials: [star.material, bloom.material, jet.material] as THREE.Material[],
    /** Fire at `muzzle` on `gun` (gun space: the barrel along -z, so the star faces the eye). */
    fire(gun: THREE.Object3D, muzzle: THREE.Vector3, size: number): void {
      if (group.parent !== gun) gun.add(group)
      group.position.copy(muzzle)
      const s = size * (0.8 + random() * 0.45)
      star.material.map = stars[Math.floor(random() * stars.length)]
      star.rotation.z = random() * 2 * Math.PI
      star.scale.setScalar(s)
      bloom.scale.setScalar(s * BLOOM)
      jet.scale.set(s * 0.55, 1, s * (0.5 + 0.45 * random()))
      cross.scale.copy(jet.scale)
      cross.rotation.z = Math.PI / 2 + (random() - 0.5) * 0.5
      age = 0
    },
    /** Sample first, then age: even a slow frame shows the peak once. */
    update(dt: number): void {
      if (!Number.isFinite(age)) return
      const o = (reducedMotion ? 0.42 : 1) * flashCurve(age)
      group.visible = o > 0.01
      star.material.opacity = o
      bloom.material.opacity = 0.4 * o
      jet.material.opacity = 0.9 * o
      age = group.visible ? age + Math.max(0, dt) : Infinity
    },
    get showing(): boolean { return group.visible },
    dispose(): void {
      group.removeFromParent()
      for (const t of [...stars, halo, flame]) t.dispose()
      for (const m of [star.material, bloom.material, jet.material]) m.dispose()
      plane.dispose()
      tongue.dispose()
    },
  }
}
