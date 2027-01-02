import * as THREE from 'three'
import { advanceFear, alarm, flinchFear, shake, tremor } from '../handTremor.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { PISTOL_ROOT, SINGLE_PISTOL_ORDER, VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './singlePistol.ts'

/** The hands shake when something is coming for the wearer, and go on shaking
 * after it drops. Only the drawn pose moves: shots, brass and reloads never see it. */
export function registerBodycamModule({ camera, state, reducedMotion, register }: BodycamAPI) {
  if (reducedMotion) return

  const last = new Map<BodycamState['zombies'][number], { x: number; z: number }>()
  const turn = new THREE.Euler(0, 0, 0, 'YXZ'), swing = new THREE.Matrix4()
  const posed: { node: THREE.Object3D; mine: boolean; matrix: THREE.Matrix4 }[] = []
  let fear = 0, shotAt = -Infinity

  const struck = () => { fear = flinchFear(fear) }

  function threat(dt: number) {
    const { position: p, yaw } = state.player
    let most = 0
    for (const zombie of state.zombies) {
      const { alive, root } = zombie
      if (!alive || !root.visible) {
        last.delete(zombie)
        continue
      }
      const { x, z } = root.position, from = last.get(zombie)
      const dx = p.x - x, dz = p.z - z, distance = Math.hypot(dx, dz) || 1e-4
      most = Math.max(most, alarm({
        distance,
        facing: (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / distance,
        approach: from && dt > 0 ? ((x - from.x) * dx + (z - from.z) * dz) / (distance * dt) : 0,
      }))
      last.set(zombie, { x, z })
    }
    return most
  }

  function pose(node: THREE.Object3D | undefined, pitch: number, yaw: number, roll: number, about: 'lens' | 'self') {
    if (!node) return
    // Another pass may already hold this node's matrix for the draw. Add to it.
    const mine = node.matrixAutoUpdate
    if (mine) node.updateMatrix()
    posed.push({ node, mine, matrix: node.matrix.clone() })
    node.matrixAutoUpdate = false
    swing.makeRotationFromEuler(turn.set(pitch, yaw, roll))
    if (about === 'lens') node.matrix.premultiply(swing)
    else node.matrix.multiply(swing)
    node.matrixWorldNeedsUpdate = true
  }

  function restore() {
    for (const { node, mine, matrix } of posed) {
      if (mine) node.matrixAutoUpdate = true
      // Left alone if its owner has already taken it back.
      else if (!node.matrixAutoUpdate) node.matrix.copy(matrix)
      node.matrixWorldNeedsUpdate = true
    }
    posed.length = 0
  }

  register({
    order: SINGLE_PISTOL_ORDER + 3, // after whatever else poses the chosen pistol
    onInit() { window.addEventListener('bodycam:struck', struck) },
    onShot() { shotAt = state.time },
    onUpdate(dt) {
      restore() // a failed draw skips onAfterRender
      fear = state.player.down ? 1 : advanceFear(fear, threat(dt), dt)
    },
    onBeforeRender({ player, time, weapon }) {
      if (player.down) return
      const amount = shake(fear, time - shotAt, weapon.reloadRemaining > 0)
      if (amount < 0.01) return
      const { arms, wrists } = tremor(time, amount)
      for (const rig of camera.children) {
        if (!rig.visible || (rig.name !== VIEWMODEL_ROOT && rig.name !== PISTOL_ROOT)) continue
        pose(rig, arms.pitch, arms.yaw, 0, 'lens')
        // The sleeves stay with the arms, and the gloves turn inside the cuffs.
        const grip = rig.name === VIEWMODEL_ROOT ? rig.children.find(o => o.name === VIEWMODEL_GRIP) : rig.children[0]
        pose(grip, wrists.pitch, wrists.yaw, wrists.roll, 'self')
      }
    },
    onAfterRender: restore,
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      restore()
      last.clear()
    },
  })
}
