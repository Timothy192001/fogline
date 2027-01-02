import { PAD_SHARE, pickPad } from '../../../engine/gamepad.ts'
import { confine } from '../asylum.ts'
import { CONTROLLER, makePadReader, padLook, padStep, type PadFrame } from '../controller.ts'
import type { BodycamAPI } from '../registry.ts'

/** Left stick walks, and runs at full tilt or when clicked. Right stick looks.
 * RT fires, LT braces the pistol, X reloads and Menu leaves, as elsewhere. */
export function registerBodycamModule(api: BodycamAPI): void {
  const { canvas, camera, settings, state: { player } } = api
  const read = makePadReader()
  const last = { x: 0, z: 0 }
  let pad: PadFrame | undefined
  let braced = false

  // The viewmodel punches the arms out while the right mouse button is down.
  function brace(on: boolean) {
    if (on === braced) return
    braced = on
    if (on) canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }))
    else window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }))
  }

  api.register({
    order: -300, // the host has moved the feet, and the hall has yet to stop them
    onUpdate(dt) {
      if (!pad || dt <= 0) return
      const turn = padLook(...pad.look, dt, settings, pad.brace)
      player.yaw += turn.yaw
      player.pitch = Math.max(-CONTROLLER.steepest, Math.min(CONTROLLER.steepest, player.pitch + turn.pitch))
      if ((pad.walk.side || pad.walk.forward) && !player.down) {
        const { position, velocity } = player
        const next = padStep(last, pad.walk, player.yaw, dt)
        // Replace the step the keyboard has just taken, which was to a stop.
        position.x += (next.x - velocity.x) * dt
        position.z += (next.z - velocity.z) * dt
        velocity.x = next.x
        velocity.z = next.z
        confine(position, velocity)
        const speed = Math.hypot(velocity.x, velocity.z)
        player.stride += (speed - player.speed) * dt
        player.speed = speed
      }
      camera.position.set(player.position.x, player.position.y + player.height, player.position.z)
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
    },
  })

  // Read the pad once the frame is on screen. Like a key pressed between two
  // frames, a shot then leaves along the picture the player was looking at.
  api.register({
    order: 1100,
    onAfterRender() {
      last.x = player.velocity.x
      last.z = player.velocity.z
      const found = pickPad(navigator.getGamepads?.() ?? [], PAD_SHARE.last)
      if (found) PAD_SHARE.last = found.index
      pad = read(found, PAD_SHARE.menu)
      brace(pad.brace)
      if (pad.fire) window.bodycamTrial?.shot()
      if (pad.reload) window.bodycamTrial?.reload()
      if (pad.quit) api.quit()
    },
    dispose: () => brace(false),
  })
}
