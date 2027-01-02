import * as THREE from 'three'
import { createMotion, travel } from './motion.ts'
import { createModel } from './model.ts'
import { createHands } from './hands.ts'
import { createFinishes } from './materials.ts'
import { createEffects } from './effects.ts'

interface State {
  player: { speed: number; stride: number; yaw: number; pitch: number }
  weapon: { ammo: number }
}
interface Options {
  camera: { aspect: number; fov: number }
  reducedMotion?: boolean
}

export function createShotgun({ camera, reducedMotion = false }: Options) {
  const root = new THREE.Group()
  root.name = 'Compact pump shotgun'
  root.visible = false
  const kit = createFinishes()
  const model = createModel(kit)
  const { gun, left, right, pump, round, spent } = model
  root.add(gun, spent)
  const hands = createHands(kit, root, right, left)
  const effects = createEffects(kit, model)
  const motion = createMotion(reducedMotion)
  const swing = reducedMotion ? 0.18 : 1
  const support = left.position.clone()
  const grip = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, -0.9, 2.84, 'YXZ'))
  const feed = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.13, 0.24, -1.5, 'YXZ'))
  const wrist = new THREE.Vector3()
  let time = 0, lag = 0, dip = 0, yaw = NaN, pitch = 0
  let disposed = false

  function update(dt: number, state: State, _action?: unknown) {
    if (disposed) return
    const p = state.player
    const f = motion.advance(dt)
    time += dt
    if (Number.isFinite(yaw)) {
      const decay = Math.exp(-11 * dt)
      lag = THREE.MathUtils.clamp((lag + yaw - p.yaw) * decay, -0.075, 0.075)
      dip = THREE.MathUtils.clamp((dip + pitch - p.pitch) * decay, -0.055, 0.055)
    }
    yaw = p.yaw
    pitch = p.pitch
    const stride = p.stride * Math.PI / 0.9
    const walk = Math.min(1, p.speed / 2) * swing
    const sway = 0.012 * walk * Math.sin(stride)
    const breath = swing * 0.003 * Math.sin(2.1 * time)
    const narrow = THREE.MathUtils.clamp((1 - camera.aspect) * 2, 0, 1)
    const depth = THREE.MathUtils.clamp(1.09 / Math.tan(camera.fov * Math.PI / 360), 0.9, 1.45)
    const rack = f.pump / travel
    const load = f.roll
    // Leave space for the trigger wrist below the stock in a wide lens.
    // Keep the loading port in the same place as the fore-end swings out.
    const holdY = -0.126 - 0.019 * narrow
    const holdZ = -(0.279 + 0.013 * narrow) * depth
    const holdPitch = 0.016 - 0.022 * narrow
    // Keep root neutral for the switcher's draw/lower transform.
    gun.position.set(
      0.083 - 0.033 * narrow + sway + 0.016 * load + 0.015 * f.recoil,
      THREE.MathUtils.lerp(holdY, -0.12, load) + breath + 0.007 * walk * Math.cos(2 * stride) + 0.019 * f.recoil,
      THREE.MathUtils.lerp(holdZ, -(0.29 + 0.036 * narrow) * depth, load) + 0.051 * f.recoil + 0.013 * rack)
    gun.rotation.set(
      THREE.MathUtils.lerp(holdPitch, 0.119, load) + 0.185 * f.recoil - swing * 0.056 * rack + swing * dip,
      0.214 - 0.075 * narrow + 0.032 * f.recoil + swing * lag + load * (1.035 - 0.425 * narrow),
      0.235 + sway * 2 + 0.079 * f.recoil + swing * rack * 0.155 - load * (reducedMotion ? 1.77 : 2.34),
      'YXZ')
    gun.updateMatrix()
    pump.position.z = f.pump

    // Fetch from below the frame, lift onto the carrier, press forward,
    // then withdraw the thumb before collecting the next shell.
    round.visible = f.shell
    round.position.set(0.155 * (1 - f.reach), -0.147 + 0.08 * f.reach + 0.033 * f.lift + 0.008 * Math.min(1, f.push * 3),
      -0.05 - 0.052 * f.reach - 0.088 * f.push)
    round.rotation.set(-0.16 * (1 - f.lift), 0.47 * (1 - f.reach), 0)
    wrist.copy(round.position)
    wrist.x += 0.058
    wrist.y -= 0.012
    wrist.z += 0.081 + 0.057 * f.push
    left.position.copy(support)
    left.position.z += f.pump
    left.position.lerp(wrist, f.release)
    left.quaternion.copy(grip).slerp(feed, f.release)
    hands(gun)
    effects.update(f.flash, f.ejectAge)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    const geometry = new Set<THREE.BufferGeometry>()
    root.traverse(o => { if (o instanceof THREE.Mesh) geometry.add(o.geometry) })
    geometry.forEach(g => g.dispose())
    effects.dispose()
    for (const m of Object.values(kit)) if (m instanceof THREE.Material) m.dispose()
    for (const t of kit.textures) t.dispose()
  }
  return {
    root, update, dispose,
    onEquip() {
      // The switcher stops ticking stowed rigs, even midway through a stroke.
      motion.reset()
      yaw = NaN
      lag = dip = 0
    },
    onShot(_state: State) { motion.shot() },
    onReload(state: State) { motion.reload(state.weapon.ammo) },
  }
}
