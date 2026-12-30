import type { BodycamAPI, BodycamContext } from '../registry.ts'
import { spec } from '../arsenal/realCarbine/motion.ts'
import { createCarbine } from '../arsenal/realCarbine/rig.ts'

const id = 'carbine'

export function registerBodycamModule(api: BodycamAPI) {
  const instances = new Set<ReturnType<typeof createCarbine>>()
  const data = api.scene.userData
  let created = false
  let arsenal: { guns: Record<string, unknown>; active: string }
  let previous: unknown

  function create(ctx: BodycamContext) {
    const rig = createCarbine({
      camera: ctx.camera,
      reducedMotion: ctx.reducedMotion,
    })
    ctx.camera.add(rig.root)
    function receive(e: Event) {
      const detail = (e as CustomEvent).detail
      if (detail?.id !== id || !rig.root.visible) return
      if (detail.event === 'shot') rig.onShot(ctx.state)
      if (detail.event === 'reload') rig.onReload(ctx.state)
    }
    window.addEventListener('fogline-arsenal', receive)
    const instance = {
      ...rig,
      dispose() {
        window.removeEventListener('fogline-arsenal', receive)
        instances.delete(instance)
        rig.dispose()
      },
    }
    instances.add(instance)
    return instance
  }

  const entry = { id, name: 'Compact carbine', spec, create }
  api.register({
    onInit() {
      created = !data.foglineArsenal
      arsenal = data.foglineArsenal ??= { guns: {}, active: 'pistol' }
      previous = arsenal.guns[id]
      arsenal.guns[id] = entry
    },
    dispose() {
      for (const instance of instances) instance.dispose()
      if (arsenal?.guns[id] !== entry) return
      if (previous === undefined) delete arsenal.guns[id]
      else arsenal.guns[id] = previous
      if (created && data.foglineArsenal === arsenal && !Object.keys(arsenal.guns).length &&
        Object.keys(arsenal).length === 2) delete data.foglineArsenal
    },
  })
}
