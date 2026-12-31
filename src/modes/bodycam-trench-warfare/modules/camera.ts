import { registerBodycamModule as chestCamera } from '../../bodycam-trial/modules/camera.ts'
import type { TrenchAPI } from '../registry.ts'

// Keep the Trial's stride phase and inertia with a steadier mount.
// Attenuate ordinary turning only outside of shot and blast envelopes.
export function registerTrenchModule(api: TrenchAPI) {
  const player = api.state.player
  const velocity = player.velocity.clone()
  const mount = { ...player, velocity }
  const state = { ...api.state, player: mount }
  let shock = 0
  const blast = () => { shock = 0.62 }
  chestCamera({
    ...api, state,
    register(hooks) {
      api.register({
        ...hooks,
        onInit() {
          hooks.onInit()
          window.addEventListener('bodycam:struck', blast)
        },
        dispose() {
          window.removeEventListener('bodycam:struck', blast)
          hooks.dispose()
        },
        onShot(s) {
          hooks.onShot(s)
          shock = 0.32
        },
        onUpdate(dt) {
          velocity.copy(player.velocity).multiplyScalar(0.26)
          Object.assign(mount, player, { velocity, speed: player.speed * 0.11 })
          hooks.onUpdate(dt, state)
          shock = Math.max(0, shock - dt)
          api.camera.rotation.z *= 0.32 + 0.68 * Math.min(1, shock * 5)
          api.camera.updateMatrixWorld()
        },
      })
    },
  })
}
