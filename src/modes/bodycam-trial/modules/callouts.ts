import { SpotLight, Vector3, type Object3D } from 'three'
import { inFlashlight, makeSpotter, makeVoice } from '../callouts.ts'
import { makeRigLookup } from '../hud.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

type Zombie = BodycamState['zombies'][number]

export function registerBodycamModule({ camera, state, register, daybreak }: BodycamAPI): void {
  const spot = makeSpotter<Zombie>(), voice = makeVoice()
  const ahead = new Vector3(), point = new Vector3()
  const lookup = makeRigLookup<Object3D>()

  function inLight({ root }: Zombie) {
    if (state.dark || !root.visible) return false
    const beam = state.lights.find(light => light.visible &&
      (light.name === 'Body flashlight' || light.name === 'Fallback flashlight'))
    if (!(beam instanceof SpotLight) || beam.intensity <= 0) return false
    // Use the tracker's anchors so a hunched runner can duck below the light.
    const rig = lookup(root)
    if (rig) {
      return inFlashlight(beam, point.setFromMatrixPosition(rig.chest.matrixWorld)) ||
        inFlashlight(beam, point.set(0, 0.045, 0).applyMatrix4(rig.head.matrixWorld))
    }
    return inFlashlight(beam, point.set(0, 1.34, 0).applyMatrix4(root.matrixWorld)) ||
      inFlashlight(beam, point.set(0, 1.67, 0).applyMatrix4(root.matrixWorld))
  }

  function update(dt: number) {
    if (state.player.down) return // nobody tells a body to reload
    const { player: { position }, weapon, zombies, time } = state
    camera.getWorldDirection(ahead)
    const flat = Math.hypot(ahead.x, ahead.z) || 1
    const { cues, calm } = spot({
      time, ammo: weapon.ammo, reloading: weapon.reloadRemaining > 0,
      player: { x: position.x, z: position.z, fx: ahead.x / flat, fz: ahead.z / flat },
      contacts: zombies.map(id => ({ id, alive: id.alive, x: id.root.position.x, z: id.root.position.z })),
      inLight: daybreak ? undefined : inLight,
    }, dt)
    cues.forEach(voice.say)
    const text = voice.step(dt, calm)
    if (text) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, live: true } }))
  }

  // Daylight encounters still use facing alone. In the asylum, wait for the
  // final lamp aim and animated joints, then transmit before the HUD draws.
  let elapsed = 0
  register(daybreak ? { order: 20, onUpdate: update } : {
    order: 20,
    onUpdate(dt) { elapsed = dt },
    onAfterRender() { update(elapsed) },
  })
}
