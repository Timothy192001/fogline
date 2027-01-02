import * as THREE from 'three'
import { smokeTexture } from '../../weaponModel.ts'
import { chamber } from './model.ts'
import { step, type Cycle } from './motion.ts'

/** No muzzle light or general flash here. Just the two short lateral jets. */
export function gapSmoke(root: THREE.Group, reduced: boolean) {
  const map = smokeTexture()
  const mat = new THREE.SpriteMaterial({ map, color: 0xabb0b5, transparent: true, depthWrite: false, fog: false })
  const left = new THREE.Sprite(mat), right = new THREE.Sprite(mat)
  root.add(left, right)
  return {
    update(gun: THREE.Object3D, t: number) {
      left.visible = right.visible = t > 0 && t < 1
      if (!left.visible) return
      mat.opacity = (reduced ? 0.2 : 0.56) * (1 - t) ** 2
      const x = 0.016 + 0.119 * Math.sqrt(t)
      left.position.set(-x, 0.042 + 0.06 * t, -0.074).applyMatrix4(gun.matrix)
      right.position.set(x, 0.042 + 0.042 * t, -0.074).applyMatrix4(gun.matrix)
      left.scale.setScalar(0.035 + 0.122 * Math.sqrt(t))
      right.scale.copy(left.scale)
    },
    dispose() { map.dispose(); mat.dispose() },
  }
}

/** At release, leave the gun's local axes for camera space. The six cases
 * then separate under gravity while the wrist tips forward for the loader. */
export function extraction(spent: THREE.InstancedMesh, remaining: THREE.InstancedMesh,
  gun: THREE.Group, crane: THREE.Object3D, drum: THREE.Object3D) {
  const origin = new THREE.Matrix4(), matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion(), spin = new THREE.Quaternion(), euler = new THREE.Euler()
  const v = new THREE.Vector3(), scale = new THREE.Vector3(1, 1, 1)
  let released = false
  return (parts: Cycle, old: boolean, ammo: number) => {
    remaining.count = Math.min(6, Math.max(0, ammo))
    spent.count = 6 - remaining.count
    spent.visible = old && parts.open > 0 && spent.count > 0
    remaining.visible = old && parts.open > 0 && remaining.count > 0
    if (!spent.visible && !remaining.visible) { released = false; return }
    const t = parts.fall
    if (!released || t < 0) {
      origin.multiplyMatrices(gun.matrix, crane.matrix).multiply(drum.matrix)
      rotation.setFromRotationMatrix(origin)
      released = t >= 0
    }
    const k = Math.max(0, t)
    for (let i = 0; i < 6; i++) {
      // The last fired chamber sits at twelve o'clock.
      chamber(i - Math.round(parts.index / step), v)
      v.z = 0.021 + (t < 0 ? 0.03 * parts.rod : 0.03 + 0.058 * (1 - Math.exp(-12 * k)))
      v.applyMatrix4(origin)
      // Start together against the star. Vary the impulse and tumble as
      // the rims part, keeping the trajectory stable across frame rates.
      const a = i * step
      const scatter = Math.sin(4.3 * i + 1)
      v.x += k * ((0.22 + 0.08 * scatter) * Math.cos(a) - 0.14)
      v.y += k * (0.19 * Math.sin(a) + 0.09 * scatter - 4.9 * k)
      spin.setFromEuler(euler.set((i - 2.6) * 9 * k, (10 + scatter * 9) * k, i * 4 * k)).premultiply(rotation)
      matrix.compose(v, spin, scale)
      if (i < spent.count) spent.setMatrixAt(i, matrix)
      else remaining.setMatrixAt(i - spent.count, matrix)
    }
    spent.instanceMatrix.needsUpdate = remaining.instanceMatrix.needsUpdate = true
  }
}
