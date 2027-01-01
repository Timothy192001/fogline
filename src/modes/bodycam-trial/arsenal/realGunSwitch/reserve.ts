import * as THREE from 'three'
import { flashCurve, framedDepth, glowCurve, smooth, type WeaponState } from '../../weaponAnim.ts'
import { flashTextures } from '../../weaponModel.ts'
import { buildReserve, type Reserve } from './models.ts'

interface Motion {
  time: number
  player: { speed: number; stride: number }
  weapon: WeaponState
}

export function createReserve(id: Reserve, options: { camera: { aspect: number; fov: number }; reducedMotion: boolean }) {
  const rig = buildReserve(id)
  const { root, muzzle, kit, moving, left } = rig
  const pump = id === 'shotgun', cylinder = id === 'revolver'
  const motion = options.reducedMotion ? 0.18 : 1
  const flashes = flashTextures()
  const flash = new THREE.SpriteMaterial({ map: flashes[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const flare = new THREE.Sprite(flash)
  flare.scale.setScalar(pump ? 0.23 : 0.14)
  muzzle.add(flare)
  let firedAt = -10, pending = false, shots = 0, missing = 0
  return {
    root,
    onShot(state: Motion) {
      firedAt = state.time
      pending = true
      flash.map = flashes[++shots % flashes.length]
      flash.rotation = shots * 2.4
    },
    onReload(state: Motion) { missing = state.weapon.capacity - state.weapon.ammo },
    update(_dt: number, state: Motion) {
      const { aspect, fov } = options.camera
      const { weapon, player, time } = state
      const age = pending ? 0 : time - firedAt
      pending = false
      const kick = motion * (pump ? 1.45 : cylinder ? 1.15 : 0.68) * Math.exp(-age * 13)
      const u = 1 - weapon.reloadRemaining / weapon.reloadTime
      const reload = smooth(0, 0.21, u) * (1 - smooth(0.78, 1, u))
      const run = smooth(2, 3.6, player.speed)
      const walk = motion * Math.min(player.speed / 1.85, 1)
      const depth = framedDepth(fov, cylinder ? 0.34 : 0.384)
      const portrait = Math.min(1, aspect)
      const bob = Math.sin(player.stride * 5) * walk * 0.008 + Math.sin(time * 2.5) * 0.002 * motion
      root.position.set((cylinder ? 0.032 : 0.085) * portrait + Math.sin(player.stride * 2.5) * walk * 0.012,
        (cylinder ? -0.112 : -0.134) + bob + kick * 0.014 - run * 0.04, -depth + kick * 0.025)
      root.rotation.set(0.017 + kick * 0.16 - run * 0.28 + reload * 0.15,
        (cylinder ? 0.075 : 0.18) * portrait - reload * 0.37 * portrait, 0.14 - reload * 0.75 + kick * 0.08)
      const port = smooth(0.16, 0.34, u) * (1 - smooth(0.63, 0.84, u))
      if (cylinder) {
        moving.position.set(-0.054 * port, 0.03, 0)
        moving.rotation.z = (shots - Math.exp(-age * 35)) * Math.PI / 3
        left.position.set(-0.04 - port * 0.035, -0.024 - port * 0.08, 0.04 + port * 0.04)
      } else {
        const rack = pump ? (smooth(0.13, 0.35, age) - smooth(0.38, 0.59, age)) * 0.084 : 0
        const feed = pump ? reload * Math.sin(Math.PI * u * missing) ** 2 : 0
        moving.position.set(0, pump ? 0 : -0.235 * port, rack)
        left.position.set(-0.042, -0.009 - reload * 0.074 - 0.09 * feed - (pump ? 0 : 0.2 * port),
          (pump ? -0.193 : -0.154) + rack + reload * (pump ? 0.2 : 0.107))
      }
      rig.dress()
      flash.opacity = flashCurve(age) * motion
      flare.visible = flash.opacity > 0.01
      kit.look.glow.value = glowCurve(age) * 8 * motion
      kit.look.glowPos.value.copy(muzzle.position).applyQuaternion(root.quaternion).add(root.position)
    },
    dispose() {
      flash.dispose()
      for (const texture of flashes) texture.dispose()
      rig.dispose()
    },
  }
}
