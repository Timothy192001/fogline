import * as THREE from 'three'
import { LOW_READY, advanceCarry, lowered, makeCarry, threatened } from '../lowReady.ts'
import type { BodycamAPI } from '../registry.ts'
import { VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './singlePistol.ts'

/** Lowers the visible pistol while the hall is quiet. The weapon module lays
 * the grip out afresh on every update, so this only has to add to it. */
export function registerBodycamModule({ camera, canvas, ui, state, reducedMotion, register }: BodycamAPI): void {
  const { player, weapon, zombies } = state
  const carry = makeCarry()
  const off = new AbortController(), { signal } = off
  const ahead = new THREE.Vector3(), elbows = new THREE.Vector3(...LOW_READY.elbows)
  const shift = new THREE.Vector3(), swing = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ')
  let fired = false, struck = false, held = false

  function threat() {
    camera.getWorldDirection(ahead)
    const flat = Math.hypot(ahead.x, ahead.z) || 1
    return threatened({ x: player.position.x, z: player.position.z, fx: ahead.x / flat, fz: ahead.z / flat },
      zombies.filter(z => z.alive && z.root.visible).map(z => z.root.position))
  }

  /** Swing the hands about the elbows. Loose brass and the falling magazine
   * share the rig and are left to fall. */
  function pose(amount: number) {
    const rig = camera.children.find(o => o.name === VIEWMODEL_ROOT)
    if (!rig) return
    const k = reducedMotion ? 0.6 * amount : amount
    swing.setFromEuler(euler.set(-LOW_READY.drop * k, LOW_READY.across * k, 0))
    shift.copy(elbows).applyQuaternion(swing).negate().add(elbows)
    for (const part of rig.children) {
      if (part.name === VIEWMODEL_GRIP) {
        part.position.applyQuaternion(swing).add(shift)
        part.quaternion.premultiply(swing)
      } else if (part.name === 'sleeve') {
        // The cloth is laid out in camera space. The mesh itself never moves.
        part.position.copy(shift)
        part.quaternion.copy(swing)
      }
    }
  }

  register({
    order: 31, // straight after modules/weapon.ts, before anything that reads the grip
    onInit() {
      window.addEventListener('bodycam:struck', () => { struck = true }, { signal })
      // The same two holds that push the arms out in modules/weapon.ts.
      canvas.addEventListener('mousedown', e => { if (e.button === 2) held = true }, { signal })
      ui.addEventListener('pointerdown', e => {
        if ((e.target as Element).closest?.('[aria-label="Fire"]')) held = true
      }, { signal, capture: true })
      const release = () => { held = false }
      for (const type of ['mouseup', 'pointerup', 'pointercancel', 'blur']) window.addEventListener(type, release, { signal, capture: true })
    },
    onShot() { fired = true },
    onUpdate(dt) {
      const busy = held || struck || player.down || weapon.reloadRemaining > 0
      advanceCarry(carry, { threat: threat(), busy, fired, speed: player.speed }, dt)
      fired = struck = false
      pose(lowered(carry))
    },
    dispose() {
      off.abort()
      pose(0)
    },
  })
}
