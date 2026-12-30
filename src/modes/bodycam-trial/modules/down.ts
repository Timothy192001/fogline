import * as THREE from 'three'
import { DOWN, FLOOR, WEARER, chestSag, collapse, createFallHands, dark, landing, makeWearer, maul, refuge } from '../down.ts'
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
  const start = new THREE.Vector3(), startRotation = new THREE.Quaternion()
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
    const spot = landing(p, position)
    lie(spot.x, spot.z, spot.yaw)
    player.down = true
  }

  /** Dragged clear while nothing can be seen, with a fresh magazine. */
  function rescue() {
    const spot = refuge(state.zombies.filter(z => z.alive && z.root.visible).map(z => z.root.position))
    player.position.x = spot.x
    player.position.z = spot.z
    player.yaw = spot.yaw
    player.pitch = 0
    weapon.ammo = weapon.capacity
    weapon.reloadRemaining = 0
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
      const falling = maul(wearer, hands.length, dt)
      if (falling) fall(hands)
      else if (wearer.fallen !== null) {
        const from = wearer.fallen, to = wearer.fallen = from + dt
        const passed = (at: number) => from < at && to >= at
        if (passed(DOWN.ground)) window.dispatchEvent(new CustomEvent('bodycam:grounded'))
        if (passed(DOWN.call)) radio('Officer down! Officer down!')
        if (passed(DOWN.drag)) radio('Hang on. I’ve got you.')
        if (passed(DOWN.move)) rescue()
        // Anything the player did with the mouse in the dark is where they wake up looking.
        if (passed(DOWN.wake)) {
          lie(player.position.x, player.position.z, player.yaw)
          radio('On your feet. Move!')
        }
        if (to >= DOWN.up) stand()
      }

      const t = wearer.fallen
      state.dark = t !== null && dark(t, reducedMotion)
      blank.hidden = !state.dark
      const sag = chestSag(wearer, state.time, reducedMotion)
      if (t === null && !sag) return
      if (sag) {
        camera.position.y -= sag.drop
        camera.quaternion.multiply(extra.setFromEuler(tilt.set(sag.pitch, sag.yaw, sag.roll)))
      }
      if (falling) {
        // The chest module rebuilds a standing pose every frame. Hold a
        // fixed starting pose so later aim changes cannot reverse the roll.
        start.copy(camera.position)
        startRotation.copy(camera.quaternion)
      } else if (t !== null) {
        // Rise toward the live camera at the rescue spot.
        if (t < DOWN.wake) {
          camera.position.copy(start)
          camera.quaternion.copy(startRotation)
        }
        const { drop, turn, tug, empty } = collapse(t, reducedMotion)
        fallHands.empty = empty
        const height = camera.position.y
        camera.position.lerp(lying, turn)
        camera.position.y = height + (lying.y - height) * drop + 0.02 * tug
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
