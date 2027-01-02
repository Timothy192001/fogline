import * as THREE from 'three'
import { SUPPORT } from '../../weaponAnim.ts'
import { wristClearance } from './clearance.ts'

// The sleeve is laid out in rig space, the glove in grip space. Move
// both by the same vector for this draw, leaving the host pose intact.
export function fitRack(grip: THREE.Object3D, hand: THREE.Object3D, sleeve: THREE.Object3D) {
  const wrist = new THREE.Vector3(), cuff = new THREE.Vector3()
  const shift = new THREE.Vector3(), inverse = new THREE.Quaternion()
  let adjusted = false
  function restore() {
    if (!adjusted) return
    hand.position.copy(wrist)
    sleeve.position.copy(cuff)
    adjusted = false
  }
  return {
    apply(progress: number, empty: boolean, near: number) {
      restore()
      const depth = -shift.copy(hand.position).applyQuaternion(grip.quaternion).add(grip.position).z
      const distance = wristClearance(progress, empty, depth, near)
      if (!distance) return
      wrist.copy(hand.position)
      cuff.copy(sleeve.position)
      adjusted = true
      sleeve.position.add(shift.set(-distance, 0, -distance))
      hand.position.add(shift.applyQuaternion(inverse.copy(grip.quaternion).invert()))
    },
    restore,
  }
}

// The support thumb's parent carries its spread. buildHand.pose animates
// the children. Fade out this rest angle as the wrist leaves the grip so
// the magazine carry and overhand rack keep the original animation.
export function fitSupport(hand: THREE.Object3D) {
  const thumb = hand.children[0]?.children.find(c => c instanceof THREE.Group &&
    c.position.x === 0.03 && c.position.z === -0.024)
  if (!thumb) return
  const at = new THREE.Vector3(SUPPORT[0], SUPPORT[1], SUPPORT[2])
  const inv = new THREE.Quaternion().setFromEuler(new THREE.Euler(SUPPORT[3], SUPPORT[4], SUPPORT[5])).invert()
  const origin = thumb.position.clone(), initial = thumb.quaternion.clone()
  const base = origin.clone().add(new THREE.Vector3(-0.012, -0.006, 0).applyQuaternion(inv))
  const along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(-0.09, 0.08, -1).normalize().applyQuaternion(inv))
  // Stack the support fingers below the guard. Only their roots move,
  // leaving all joint curls under the animator's control.
  const offsets = [[-2, -26, 5], [0, -22, 8], [1, -17, 10], [4, -13, -4]]
  const fingers = hand.children[0].children
    .filter(c => c instanceof THREE.Group && c.position.y === -0.001)
    .slice(0, offsets.length)
    .map((joint, i) => ({
      joint, rest: joint.position.clone(),
      shift: new THREE.Vector3().fromArray(offsets[i]).multiplyScalar(0.001).applyQuaternion(inv),
    }))
  return {
    update() {
      const weight = 1 - THREE.MathUtils.smoothstep(hand.position.distanceTo(at), 0, 0.048)
      thumb.quaternion.slerpQuaternions(initial, along, weight)
      thumb.position.lerpVectors(origin, base, weight)
      for (const f of fingers) f.joint.position.copy(f.rest).addScaledVector(f.shift, weight)
    },
    dispose() {
      thumb.quaternion.copy(initial)
      thumb.position.copy(origin)
      for (const f of fingers) f.joint.position.copy(f.rest)
    },
  }
}

// The firing glove is baked with three curled fingers followed by the
// thumb. Re-seat those capsules and their pads once, keeping the animated
// index, palm, wrist and cuff. Points are joint centres in grip space (mm).
const contacts = [
  [[19, -32, -23], [-26, -32, -23], [-25, -28, 7], [-23, -26, 28]],
  [[20, -46, -16], [-24, -46, -16], [-24, -43, 12], [-22, -41, 32]],
  [[20, -61, -9], [-15, -61, -9], [-23, -58, 11], [-21, -56, 29]],
  [[15, 8, 48], [-19, 8, 38], [-26, 9, 9], [-26, 9, -16]],
]

export function fitFiringHand(hand: THREE.Object3D) {
  const [baked, index] = hand.children
  if (!baked || !index) return
  const [skin, pads] = baked.children
  const [finger, pad] = index.children
  if (!(skin instanceof THREE.Mesh && pads instanceof THREE.Mesh &&
      finger instanceof THREE.Mesh && pad instanceof THREE.Mesh)) return
  // Derive the batch strides from the articulated index. Decline unfamiliar
  // layouts rather than guessing at offsets in another glove.
  const stride = finger.geometry.index?.count, patch = pad.geometry.attributes.position.count
  if (!stride || skin.geometry.attributes.position.count !== 1992 + 12 * stride ||
      pads.geometry.attributes.position.count !== 14 * patch) return

  const hide = skin.geometry, rubber = pads.geometry
  skin.geometry = hide.clone()
  pads.geometry = rubber.clone()
  const a = skin.geometry.attributes.position
  hand.updateMatrix()
  const inv = hand.matrix.clone().invert()
  const point = (p: number[]) => new THREE.Vector3().fromArray(p).multiplyScalar(0.001).applyMatrix4(inv)
  const v = new THREE.Vector3()
  let padAt = 7 * patch
  for (let i = 0; i < contacts.length; i++) {
    const joints = contacts[i].map(point)
    for (let j = 0; j < 3; j++) {
      const start = a.count - (12 - 3 * i - j) * stride
      const tip = new THREE.Vector3().fromBufferAttribute(a, start)
      const base = new THREE.Vector3().fromBufferAttribute(a, start + stride - 1)
      const old = tip.clone().sub(base).normalize()
      const next = joints[j + 1].clone().sub(joints[j]).normalize()
      const q = new THREE.Quaternion().setFromUnitVectors(old, next)
      const radius = i === 3 ? 0.0122 - j * 0.0012 : [0.0102, 0.0098, 0.0088][i] * (1 - j * 0.07)
      base.addScaledVector(old, radius)
      function place(g: THREE.BufferGeometry, from: number, n: number) {
        const { position, normal } = g.attributes
        for (let k = from; k < from + n; k++) {
          v.fromBufferAttribute(position, k).sub(base).applyQuaternion(q).add(joints[j])
          position.setXYZ(k, v.x, v.y, v.z)
          v.fromBufferAttribute(normal, k).applyQuaternion(q)
          normal.setXYZ(k, v.x, v.y, v.z)
        }
      }
      place(skin.geometry, start, stride)
      if (i === 3 ? j === 1 : j < 2) {
        place(pads.geometry, padAt, patch)
        padAt += patch
      }
    }
  }
  return () => {
    skin.geometry.dispose()
    pads.geometry.dispose()
    skin.geometry = hide
    pads.geometry = rubber
  }
}
