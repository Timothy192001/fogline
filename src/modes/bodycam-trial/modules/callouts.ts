import { Vector3 } from 'three'
import { makeSpotter, makeVoice } from '../callouts.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

export function registerBodycamModule({ camera, state, register }: BodycamAPI): void {
  const spot = makeSpotter<BodycamState['zombies'][number]>(), voice = makeVoice()
  const ahead = new Vector3()
  register({
    order: 20, // after the zombies have moved, before the HUD
    onUpdate(dt) {
      if (state.player.down) return // nobody tells a body to reload
      const { player: { position }, weapon, zombies, time } = state
      camera.getWorldDirection(ahead)
      const flat = Math.hypot(ahead.x, ahead.z) || 1
      const { cues, calm } = spot({
        time, ammo: weapon.ammo, reloading: weapon.reloadRemaining > 0,
        player: { x: position.x, z: position.z, fx: ahead.x / flat, fz: ahead.z / flat },
        // The partner calls for help themselves.
        contacts: zombies.filter(z => z !== state.partner?.held).map(id => ({ id, alive: id.alive, x: id.root.position.x, z: id.root.position.z })),
      }, dt)
      cues.forEach(voice.say)
      const text = voice.step(dt, calm)
      if (text) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, live: true } }))
    },
  })
}
