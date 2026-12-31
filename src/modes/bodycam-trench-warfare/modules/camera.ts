import { registerBodycamModule as chestCamera } from '../../bodycam-trial/modules/camera.ts'
import { pose } from '../../../shared/arsenal/handling.ts'
import { TrenchMount } from '../mount.ts'
import type { TrenchAPI } from '../registry.ts'
import { SHELL_REPORT_EVENT, type Shellfire } from './trench.ts'

export function registerTrenchModule(api: TrenchAPI) {
  const mount = new TrenchMount()
  const raw = pose()
  const { camera } = api
  function onShell(event: Event) {
    const { bearing, distance, strength } = (event as CustomEvent<Shellfire>).detail
    mount.blast(bearing, distance, strength)
  }

  // Keep the shared lens, turn springs, harness and stride phase. Route
  // accepted shots separately so the stabiliser cannot soften a rifle kick.
  chestCamera({ ...api, register(trial) {
    api.register({
      ...trial,
      onInit() {
        trial.onInit()
        window.addEventListener(SHELL_REPORT_EVENT, onShell)
      },
      onShot({ weapon }) { mount.fire(weapon.shots) },
      onUpdate(dt, state) {
        trial.onUpdate(dt, state)
        const { player: p } = state
        raw.x = camera.position.x - p.position.x
        raw.y = camera.position.y - p.position.y - p.height
        raw.z = camera.position.z - p.position.z
        raw.pitch = camera.rotation.x - p.pitch
        raw.yaw = camera.rotation.y - p.yaw
        raw.roll = camera.rotation.z
        const offset = mount.step(raw, p.yaw, p.pitch, state.time, dt, api.reducedMotion)
        camera.position.set(p.position.x + offset.x, p.position.y + p.height + offset.y, p.position.z + offset.z)
        camera.rotation.set(Math.max(-1.54, Math.min(1.54, p.pitch + offset.pitch)), p.yaw + offset.yaw, offset.roll, 'YXZ')
        camera.updateMatrixWorld()
      },
      dispose() {
        window.removeEventListener(SHELL_REPORT_EVENT, onShell)
        trial.dispose()
      },
    })
  } })
}
