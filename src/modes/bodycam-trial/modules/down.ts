import * as THREE from 'three'
import type { RiseContact } from '../riseFoley.ts'
import { DOWN, FLOOR, RISE, WEARER, collapse, createFallHands, dark, landing, makeWearer, maul, refuge } from '../down.ts'
import type { BodycamAPI } from '../registry.ts'

const radio = (text: string) => window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text } }))

/** Zombies that keep hold of the wearer bring them down, and the camera with
 * them. The recording cuts out, then resumes where the partner dragged them. */
export function registerBodycamModule(api: BodycamAPI): void {
  const { camera, reducedMotion, state } = api
  const { player, weapon } = state
  const wearer = makeWearer()
  const lying = new THREE.Vector3(), floor = new THREE.Quaternion()
  const tilt = new THREE.Euler(0, 0, 0, 'YXZ'), extra = new THREE.Quaternion()
  const fallHands = createFallHands(camera)
  const calm = reducedMotion ? 0.16 : 1
  const blank = document.createElement('div')
  blank.setAttribute('aria-hidden', 'true')
  blank.style.cssText = 'position:absolute;inset:0;background:#000;pointer-events:none'
  blank.hidden = true

  function lie(x: number, z: number, yaw: number) {
    lying.set(x, player.position.y + FLOOR.lens, z)
    floor.setFromEuler(tilt.set(FLOOR.pitch, yaw, reducedMotion ? 0.25 : FLOOR.roll))
  }

  function touching() {
    const p = player.position
    return state.zombies.filter(({ alive, root }) => alive && root.visible &&
      Math.hypot(root.position.x - p.x, root.position.z - p.z) < WEARER.touch)
  }

  function fall(hands: ReturnType<typeof touching>) {
    const p = player.position
    const range = (o: THREE.Object3D) => Math.hypot(o.position.x - p.x, o.position.z - p.z)
    const { position } = hands.map(z => z.root).sort((a, b) => range(a) - range(b))[0]
    const spot = api.field
      ? { x: p.x, z: p.z, yaw: Math.atan2(p.x - position.x, p.z - position.z) }
      : landing(p, position)
    lie(spot.x, spot.z, spot.yaw)
    player.down = true
  }

  /** Dragged clear while nothing can be seen, with a fresh magazine. */
  function rescue() {
    const threats = state.zombies.filter(z => z.alive && z.root.visible).map(z => z.root.position)
    const spot = api.field?.rescue(player.position, threats) ?? refuge(threats)
    player.position.x = spot.x
    player.position.z = spot.z
    player.yaw = spot.yaw
    player.pitch = 0
    weapon.ammo = weapon.capacity
    weapon.reloadRemaining = 0
  }

  // Keep the contacts on the tiles at the rescue spot, even if the
  // player turns while getting up. The support hand braces on the left.
  let riseYaw = 0
  function plant(sound: RiseContact['sound'], side: number) {
    const at = player.position.clone()
    at.x += side * Math.cos(riseYaw)
    at.z -= side * Math.sin(riseYaw)
    at.y += 0.02
    window.dispatchEvent(new CustomEvent<RiseContact>('bodycam:rise', { detail: { at, sound } }))
  }

  function stand() {
    Object.assign(wearer, makeWearer())
    player.down = false
    fallHands.empty = 0
  }

  api.register({
    order: -90, // straight after the chest camera, ahead of everything that follows the lens
    onInit() { api.ui.prepend(blank) }, // under the captions, which carry on in the dark
    onUpdate(dt) {
      const hands = wearer.fallen === null ? touching() : []
      if (maul(wearer, hands.length, dt)) fall(hands)
      else if (wearer.fallen !== null) {
        const from = wearer.fallen, to = wearer.fallen = from + dt
        const passed = (at: number) => from < at && to >= at
        if (passed(DOWN.ground)) window.dispatchEvent(new CustomEvent('bodycam:grounded'))
        if (passed(DOWN.call)) radio('Officer down! Officer down!')
        if (passed(DOWN.drag)) radio('Hang on. I’ve got you.')
        if (passed(DOWN.move)) rescue()
        // Anything the player did with the mouse in the dark is where they wake up looking.
        if (passed(DOWN.wake)) {
          riseYaw = player.yaw
          lie(player.position.x, player.position.z, riseYaw)
          radio('On your feet. Move!')
        }
        if (passed(RISE.palm)) plant('palmBrace', -0.32)
        if (passed(RISE.boot)) plant('bootPlant', 0.18)
        if (to >= DOWN.up) stand()
      }

      const t = wearer.fallen
      state.dark = t !== null && dark(t, reducedMotion)
      blank.hidden = !state.dark
      if (t === null) {
        if (!wearer.hurt) return
        // Legs going: the camera sinks and starts to swim.
        const sag = wearer.hurt * calm
        camera.position.y -= 0.13 * sag
        camera.quaternion.multiply(extra.setFromEuler(tilt.set(
          -0.05 * sag, 0.03 * sag * Math.sin(1.3 * state.time), 0.09 * sag * Math.sin(2.1 * state.time))))
      } else {
        const { drop, turn, tug, empty } = collapse(t, reducedMotion)
        fallHands.empty = empty
        const standing = camera.position.y
        camera.position.lerp(lying, turn)
        camera.position.y = standing + (lying.y - standing) * drop + 0.02 * tug
        camera.quaternion.slerp(floor, turn)
          .multiply(extra.setFromEuler(tilt.set(0.035 * tug, -0.05 * tug, 0.06 * tug)))
      }
      camera.updateMatrixWorld()
    },
    dispose() {
      blank.remove()
      state.dark = false
      stand()
    },
  })
  api.register(fallHands)
}
