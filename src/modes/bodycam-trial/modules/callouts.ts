import { Vector3 } from 'three'
import { makeRadio } from '../callouts.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

export function registerBodycamModule({ camera, state, register }: BodycamAPI): void {
  const radio = makeRadio<BodycamState['zombies'][number]>()
  const ahead = new Vector3()
  register({
    order: 20, // after the zombies have moved, before the HUD
    onUpdate(dt) {
      if (state.player.down) {
        radio(null, dt)
        return
      }
      const { player: { position }, weapon, zombies, time } = state
      camera.getWorldDirection(ahead)
      const flat = Math.hypot(ahead.x, ahead.z) || 1
      const text = radio({
        time, ammo: weapon.ammo, reloading: weapon.reloadRemaining > 0,
        player: { x: position.x, z: position.z, fx: ahead.x / flat, fz: ahead.z / flat },
        contacts: zombies.map(id => ({ id, alive: id.alive, x: id.root.position.x, z: id.root.position.z })),
      }, dt)
      if (text) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, live: true } }))
    },
  })
}
