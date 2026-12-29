import { Matrix4, Euler, type Object3D } from 'three'
import { CHEST_CAMERA } from '../cameraMotion.ts'
import { handImpulse, handOffset } from '../handInertia.ts'
import type { BodycamAPI } from '../registry.ts'
import { PISTOL_ROOT, SINGLE_PISTOL_ORDER, VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './singlePistol.ts'

export function registerBodycamModule({ camera, state, reducedMotion, register }: BodycamAPI) {
  if (reducedMotion) return

  const hits: ReturnType<typeof handImpulse>[] = []
  const rotation = new Euler(0, 0, 0, 'YXZ'), swing = new Matrix4()
  const posed: Object3D[] = []

  function struck(event: Event) {
    if (state.player.down || state.weapon.reloadRemaining > 0) return
    const hit = (event as CustomEvent).detail
    if (hits.length === 3) hits.shift() // same limit as the chest camera
    hits.push(handImpulse(state.time, state.player, hit))
  }

  // Rotate about the chest for this draw alone. Keep the animator's local
  // pose intact for shots, ejection, reloads and the next frame.
  function pose(node: Object3D) {
    if (!node.matrixAutoUpdate || !node.visible) return
    posed.push(node)
    node.updateMatrix()
    node.matrixAutoUpdate = false
    node.matrix.premultiply(swing)
  }

  function restore() {
    for (const node of posed) {
      node.matrixAutoUpdate = true
      node.updateMatrixWorld(true)
    }
    posed.length = 0
  }

  function clear() {
    restore()
    hits.length = 0
  }

  register({
    order: SINGLE_PISTOL_ORDER + 2, // after the grip choice and fall pose
    onInit() { window.addEventListener('bodycam:struck', struck) },
    onShot: clear,
    onReload: clear,
    onUpdate() {
      restore() // a failed draw can skip onAfterRender
      if (state.player.down) hits.length = 0
      while (hits.length && state.time - hits[0].time >= CHEST_CAMERA.blowRecovery) hits.shift()
    },
    onBeforeRender() {
      if (!hits.length) return
      const { pitch, yaw, roll } = handOffset(hits, state.time)
      swing.makeRotationFromEuler(rotation.set(pitch, yaw, roll))
      for (const rig of camera.children) {
        if (!rig.visible) continue
        if (rig.name === PISTOL_ROOT) pose(rig)
        if (rig.name !== VIEWMODEL_ROOT) continue
        // Both gloves ride the grip. Sleeves are siblings in camera space,
        // alongside the loose magazine and brass which must keep falling.
        for (const part of rig.children) {
          if (part.name === VIEWMODEL_GRIP || part.name === 'sleeve') pose(part)
        }
      }
    },
    onAfterRender: restore,
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      clear()
    },
  })
}
