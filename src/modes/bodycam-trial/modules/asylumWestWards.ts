import type { BodycamAPI } from '../registry.ts'
import { createWestWards } from '../arsenal/asylumWestWards/area.ts'
import { id } from '../arsenal/asylumWestWards/plan.ts'

export function registerBodycamModule(api: BodycamAPI) {
  const data = api.scene.userData
  let wing: ReturnType<typeof createWestWards> | undefined
  let areas: Record<string, unknown> | undefined
  let created = false
  api.register({
    order: -210,
    onInit() {
      if (data.foglineAreas?.[id] !== undefined) return
      const low = api.settings.quality === 'low'
      wing = createWestWards({
        low,
        phone: low || matchMedia('(pointer: coarse)').matches,
        reducedMotion: api.reducedMotion,
      })
      created = data.foglineAreas == null
      areas = data.foglineAreas ??= {}
      areas![id] = wing.area
      api.scene.add(wing.area.root)
    },
    onBeforeRender({ camera, time }) {
      const { x, y, z } = camera.position
      wing?.update(x, y, z, time)
    },
    dispose() {
      if (!wing) return
      if (areas && areas[id] === wing.area) {
        delete areas[id]
        if (created && data.foglineAreas === areas && !Object.keys(areas).length) delete data.foglineAreas
      }
      wing.dispose()
      wing = undefined
    },
  })
}
