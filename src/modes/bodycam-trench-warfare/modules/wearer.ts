// The wearer's own body, after the chest camera has its pose: the forward
// lean of the scramble over the parapet and the drop into their trench, the
// jolt and the laboured breath of each wound, and the fall when one is too
// many: the camera goes down with him and lies in the mud, tilted, looking at
// nothing. A wound darkens the picture's edges (the lens fogged with breath
// and mud), never a bar or a number.
import * as THREE from 'three'
import { SOUND_EVENT, WOUND_EVENT, type SoundRequest, type Wound } from '../mission.ts'
import { fieldHeight } from '../field.ts'
import type { TrenchAPI } from '../registry.ts'

export const WEARER = {
  /** Wounds mend this fast (per second) after this long without another. */
  mend: 0.035,
  rest: 5,
  /** Seconds for the body to go down, and where the lens lies (m above the ground). */
  fall: 1.05,
  lens: 0.24,
} as const

const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

/** The fall: 0 standing .. 1 lying, with a knee-first stop half way. */
export function fallCurve(t: number): number {
  const k = Math.min(1, Math.max(0, t / WEARER.fall))
  const knee = 0.45 * Math.min(1, k / 0.3)
  const rest = Math.max(0, (k - 0.38) / 0.62)
  return Math.min(1, knee + 0.55 * rest * rest * (3 - 2 * rest) + 0.04 * Math.sin(Math.PI * rest) * (1 - rest))
}

export function registerTrenchModule(api: TrenchAPI) {
  const { camera, state, ui, reducedMotion } = api
  const { player } = state
  let since = 99, fallen = -1, beat: number | null = null
  const start = { position: new THREE.Vector3(), yaw: 0, roll: 0 }
  const shade = document.createElement('div')
  shade.setAttribute('aria-hidden', 'true')
  shade.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;
    background:radial-gradient(ellipse at 50% 55%, transparent 38%, rgba(12,6,4,.55) 68%, rgba(4,2,1,.96) 100%)`

  function wound(e: Event) {
    const w = (e as CustomEvent<Wound>).detail
    // Down for good already. (Knocked flat for a moment by the line's fire still hurts.)
    if (!w || fallen >= 0) return
    player.hurt = Math.min(1, player.hurt + w.amount)
    since = 0
    const across = Math.sign(Math.sin(state.time * 7.1)) || 1
    window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: w.x, z: w.z, across } }))
    sound({ name: 'flesh', volume: 0.9, rate: 0.85 + Math.random() * 0.2 })
    sound({ name: 'breath', volume: 0.7, rate: 0.9, delay: 0.25 })
    if (player.hurt >= 1) {
      player.down = true
      player.aiming = false
      fallen = 0
      start.position.copy(camera.position)
      start.yaw = player.yaw
      start.roll = across
    }
  }

  api.register({
    order: -95, // after the chest camera's pose, before the lamp and the rifle follow it
    onInit() {
      ui.append(shade)
      window.addEventListener(WOUND_EVENT, wound)
    },
    onUpdate(dt) {
      since += dt
      if (fallen < 0 && since > WEARER.rest) player.hurt = Math.max(0, player.hurt - WEARER.mend * dt)
      // A heart that can be heard once he is badly hurt.
      beat = beat === null ? (player.hurt > 0.45 ? 0 : null) : beat - dt
      if (beat !== null && beat <= 0) {
        if (player.hurt > 0.45 || fallen >= 0) {
          sound({ name: 'heartbeat', volume: 0.35 + 0.4 * player.hurt })
          beat = fallen >= 0 ? 1.6 : 1.05 - 0.35 * player.hurt
        } else beat = null
      }
      const pulse = 0.08 * Math.sin(state.time * 6) * player.hurt
      shade.style.opacity = String(Math.min(1, player.hurt * 0.85 + pulse + (fallen >= 0 ? Math.min(0.6, fallen * 0.25) : 0)))

      if (fallen >= 0) {
        // Down for good: the lens goes with the chest into the mud.
        fallen += dt
        const k = fallCurve(fallen) * (reducedMotion ? 0.7 : 1)
        const ground = player.zone === 'field' || player.zone === 'climb' ? fieldHeight(start.position.x, start.position.z) : player.position.y
        const forward = new THREE.Vector3(-Math.sin(start.yaw), 0, -Math.cos(start.yaw))
        camera.position.copy(start.position).addScaledVector(forward, 0.35 * k)
        camera.position.y = start.position.y + (ground + WEARER.lens - start.position.y) * k
        camera.rotation.set(-0.2 + 0.45 * k, start.yaw + 0.25 * k * start.roll, start.roll * 1.35 * k, 'YXZ')
        camera.updateMatrixWorld()
        return
      }
      if (Math.abs(player.lean) > 1e-3) {
        // The scramble: head and shoulders forward over the bags.
        camera.rotateX(-player.lean * (reducedMotion ? 0.4 : 1))
        camera.updateMatrixWorld()
      }
    },
    dispose() {
      window.removeEventListener(WOUND_EVENT, wound)
      shade.remove()
    },
  })
}
