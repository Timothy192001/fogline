import type { BodycamAPI } from '../registry.ts'
import { bounds, entrance, floorAt, isClear, nearby } from '../arsenal/asylumCourtyard/layout.ts'
import { createCourtyard } from '../arsenal/asylumCourtyard/scene.ts'

export function registerBodycamModule(api: BodycamAPI) {
  const { scene, settings } = api
  let model: ReturnType<typeof createCourtyard> | undefined
  let areas: Record<string, unknown> | undefined
  let owned: unknown
  let created = false
  api.register({
    order: -210,
    onInit() {
      const data = scene.userData
      if (data.foglineAreas?.courtyard !== undefined) return
      model = createCourtyard({ low: settings.quality === 'low' })
      created = data.foglineAreas == null
      const registry = data.foglineAreas ??= {}
      areas = registry
      owned = { id: 'courtyard', root: model.root, bounds, entrances: [entrance], floorAt, isClear }
      registry.courtyard = owned
      scene.add(model.root)
    },
    onBeforeRender({ camera }) {
      if (model) model.root.visible = nearby(camera.position.x, camera.position.z)
    },
    dispose() {
      if (areas && areas.courtyard === owned) delete areas.courtyard
      if (created && areas === scene.userData.foglineAreas && areas && !Object.keys(areas).length) {
        delete scene.userData.foglineAreas
      }
      model?.dispose()
      model = areas = owned = undefined
    },
  })
}
