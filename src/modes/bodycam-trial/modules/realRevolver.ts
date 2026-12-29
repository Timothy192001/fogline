import type { BodycamAPI, BodycamContext } from '../registry.ts'
import { spec } from '../arsenal/realRevolver/motion.ts'
import { createRevolver } from '../arsenal/realRevolver/rig.ts'

const id = 'revolver'

export function registerBodycamModule(api: BodycamAPI) {
  const instances = new Set<ReturnType<typeof createRevolver>>()
  const data = api.scene.userData
  const entry = {
    id, name: 'Six-shot revolver', spec,
    create(ctx: BodycamContext) {
      const rig = createRevolver({ reducedMotion: ctx.reducedMotion })
      const dispose = rig.dispose
      rig.dispose = () => {
        instances.delete(rig)
        dispose()
      }
      instances.add(rig)
      rig.update(0, ctx.state)
      ctx.camera.add(rig.root)
      return rig
    },
  }
  function receive(e: Event) {
    const detail = (e as CustomEvent<{ id: string; event: string }>).detail
    if (detail?.id !== id) return
    for (const rig of instances) {
      if (!rig.root.visible) continue
      if (detail.event === 'shot' || detail.event === 'fire') rig.onShot(api.state)
      if (detail.event === 'reload') rig.onReload(api.state)
    }
  }
  let created = false
  api.register({
    onInit() {
      created = !data.foglineArsenal
      const arsenal = data.foglineArsenal ??= { guns: {}, active: 'pistol' }
      arsenal.guns[id] = entry
      window.addEventListener('fogline-arsenal', receive)
    },
    dispose() {
      window.removeEventListener('fogline-arsenal', receive)
      for (const rig of instances) rig.dispose()
      const arsenal = data.foglineArsenal
      if (arsenal?.guns[id] !== entry) return
      delete arsenal.guns[id]
      if (created && !Object.keys(arsenal.guns).length) delete data.foglineArsenal
    },
  })
}
