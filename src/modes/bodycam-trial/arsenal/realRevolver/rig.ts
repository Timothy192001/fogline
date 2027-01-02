import * as THREE from 'three'
import { createKit, createLook } from '../../weaponModel.ts'
import { smooth, SUPPORT } from '../../weaponAnim.ts'
import { gapSmoke, extraction } from './effects.ts'
import { bluing } from './finish.ts'
import { glove } from './gloves.ts'
import { buildModel } from './model.ts'
import { RevolverMotion, seat, swingAngle, type ViewState } from './motion.ts'

export function createRevolver({ reducedMotion = false } = {}) {
  const root = new THREE.Group()
  root.name = 'Six-shot revolver'
  root.visible = false
  const look = createLook(), kit = createKit(look)
  const model = buildModel(bluing(kit), kit.polymer)
  const { gun, crane, drum, loader, rod, fresh, spent } = model
  const right = glove(kit, -1), left = glove(kit, 1)
  right.root.position.set(0.029, -0.007, 0.067)
  right.root.rotation.set(-0.32, 0.12, -1.5)
  gun.add(right.root, left.root)
  const remaining = new THREE.InstancedMesh(fresh.geometry, fresh.material, 6)
  remaining.name = 'Unfired rounds'
  remaining.frustumCulled = false
  root.add(gun, right.sleeve, left.sleeve, spent, remaining)
  const smoke = gapSmoke(root, reducedMotion)
  const drop = extraction(spent, remaining, gun, crane, drum)
  const motion = new RevolverMotion()
  const support = new THREE.Vector3(SUPPORT[0], SUPPORT[1], SUPPORT[2])
  const hand = new THREE.Vector3(), reach = new THREE.Vector3(), tool = new THREE.Vector3()
  const rotation = new THREE.Quaternion(), angles = new THREE.Euler()
  const axis = new THREE.Vector3(0, 0, 1)
  const rest = new THREE.Quaternion().setFromEuler(angles.set(SUPPORT[3], SUPPORT[4], SUPPORT[5]))
  let disposed = false

  function update(dt: number, state: ViewState, _action?: unknown) {
    if (disposed) return
    motion.update(dt, state, reducedMotion)
    const { parts, gun: p, progress: u } = motion
    gun.position.set(p.x, p.y, p.z)
    gun.rotation.set(p.pitch, p.yaw, p.roll)
    gun.updateMatrix()
    model.hammer.rotation.x = parts.hammer * 0.84
    model.trigger.rotation.x = -parts.trigger * 0.36
    crane.rotation.z = parts.open * swingAngle
    crane.updateMatrix()
    // Counter-rotate against the yoke so a full loader stays indexed.
    drum.rotation.z = parts.index - crane.rotation.z
    drum.updateMatrix()
    rod.position.z = 0.021 + parts.rod * 0.03
    drop(parts, u < 0.50, state.weapon.ammo ?? 0)
    smoke.update(gun, parts.smoke)
    look.glow.value = parts.smoke > 0 ? 3 * Math.max(0, 1 - 7 * parts.smoke) : 0
    look.glowPos.value.set(0, 0.042, -0.17).applyMatrix4(gun.matrix)

    // Approach from below the frame, line up with the bores, then push
    // straight in. The knob twists, leaving the rounds against the star.
    const away = 1 - parts.loader + parts.withdraw
    const travel = 0.067 * (1 - parts.insert + smooth(0.736, 0.795, u))
    const clear = 1 - parts.loader + smooth(0.78, 0.85, u)
    tool.set(0.053 * clear, -0.335 * clear, 0.021 + travel - 0.074 * away)
    loader.visible = u >= 0.50 && u < 0.85
    // Position relative to the bore pattern, even after a partial reload.
    loader.position.copy(tool).applyAxisAngle(axis, -parts.index)
    loader.rotation.z = parts.turn * Math.PI / 6
    fresh.visible = u >= 0.50 && parts.open > 0
    if (u < seat) fresh.position.copy(loader.position)
    else fresh.position.set(0, 0, 0.021)

    // The loader and hand share a path in gun space independent of the
    // ratchet angle. First reach forward to tap the rod, then drop to belt.
    const tap = smooth(0.18, 0.277, u) - smooth(0.35, 0.425, u)
    const fetch = smooth(0.35, 0.455, u)
    const returnGrip = smooth(0.82, 0.92, u)
    hand.copy(drum.position).applyMatrix4(crane.matrix)
    reach.set(-0.063 + 0.026 * tap, -0.036 + 0.025 * tap, 0.046 - 0.082 * tap + 0.03 * parts.rod)
    tool.add(hand)
    hand.add(reach)
    reach.set(-0.05, -0.034, 0.081).add(tool)
    hand.lerp(reach, fetch).lerp(reach.set(-0.095, -0.045, 0.037), returnGrip)
    left.root.position.copy(support).lerp(hand, parts.grip)
    rotation.setFromEuler(angles.set(
      -0.12 - 0.37 * tap + 0.69 * fetch, -0.14 - tap * 0.3 - 0.42 * fetch, 1.55 + 0.35 * parts.turn,
    ))
    left.root.quaternion.copy(rest).slerp(rotation, parts.grip)
    left.pose(gun, parts.grip)
    right.pose(gun, parts.trigger)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    root.visible = false
    root.removeFromParent()
    root.traverse(o => {
      if (o instanceof THREE.Mesh && o !== remaining) o.geometry.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
    smoke.dispose()
    for (const m of Object.values(kit)) if (m instanceof THREE.Material) m.dispose()
    for (const texture of kit.textures) texture.dispose()
  }

  return {
    root, update,
    onShot(state: ViewState) { motion.shot(state.weapon.shots) },
    onReload(_state: ViewState) { motion.reload() },
    dispose,
  }
}
