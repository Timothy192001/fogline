import type { BodycamAPI, BodycamContext } from '../registry.ts'
import { spec } from '../arsenal/realShotgun/motion.ts'
import { createShotgun } from '../arsenal/realShotgun/rig.ts'

const id = 'shotgun'

export function registerBodycamModule(api: BodycamAPI) {
  const instances = new Set<ReturnType<typeof createShotgun>>()
  const entry = {
    id, name: 'Compact pump', spec,
    create(ctx: BodycamContext) {
      const rig = createShotgun(ctx)
      instances.add(rig)
      const dispose = rig.dispose
      rig.dispose = () => {
        instances.delete(rig)
        dispose()
      }
      return rig
    },
  }
  const data = api.scene.userData
  let owned = false
  function receive(e: Event) {
    const detail = (e as CustomEvent).detail
    if (detail?.id !== id) return
    for (const rig of instances) {
      // The switch notification precedes the first visible frame.
      if (detail.event === 'switch') rig.onEquip()
      if (!rig.root.visible) continue
      if (detail.event === 'shot') rig.onShot(api.state)
      if (detail.event === 'reload') rig.onReload(api.state)
    }
  }
  api.register({
    order: -110,
    onInit() {
      owned = !data.foglineArsenal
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
      if (owned && !Object.keys(arsenal.guns).length) delete data.foglineArsenal
    },
  })
}
