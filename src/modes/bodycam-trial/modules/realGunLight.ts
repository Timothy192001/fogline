import type { BodycamAPI } from '../registry.ts'
import { SINGLE_PISTOL_ORDER } from './singlePistol.ts'

export function registerBodycamModule(api: BodycamAPI) {
  let binding: ReturnType<typeof import('../arsenal/pistol.ts').bindPistol>
  let disposed = false, elapsed = 0
  api.register({
    order: SINGLE_PISTOL_ORDER + 1,
    onInit() {
      void import('../arsenal/pistol.ts').then(({ bindPistol }) => {
        if (!disposed) binding = bindPistol(api)
      }).catch(error => {
        if (!disposed) console.warn('Gun reflections unavailable', error)
      })
    },
    onUpdate(dt) { elapsed += dt },
    onBeforeRender() {
      binding?.update(elapsed)
      elapsed = 0
    },
    dispose() {
      disposed = true
      binding?.dispose()
      binding = undefined
    },
  })
}
