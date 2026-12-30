import type { BodycamAPI } from '../registry.ts'
import { bounds, entrance, floorAt, isClear, nearby } from '../arsenal/asylumBasement/layout.ts'
import { createBasement } from '../arsenal/asylumBasement/model.ts'

export function registerBodycamModule(api: BodycamAPI) {
  const { scene, reducedMotion } = api
  let model: ReturnType<typeof createBasement> | undefined
  let created = false
  let areas: Record<string, unknown> | undefined
  let area: unknown

  api.register({
    order: -210, // publish before movement initialises, leave movement to the asylum
    onInit() {
      const data = scene.userData
      created = data.foglineAreas == null
      const registry = data.foglineAreas ??= {}
      if ('basement' in registry) return
      model = createBasement({ reducedMotion })
      areas = registry
      area = { id: 'basement', root: model.root, bounds, entrances: [entrance], floorAt, isClear }
      registry.basement = area
      scene.add(model.root)
    },
    onBeforeRender({ player, time }) {
      if (!model) return
      const { x, y, z } = player.position
      model.root.visible = nearby(x, y, z)
      if (model.root.visible) model.update(time)
    },
    dispose() {
      if (areas && areas.basement === area) delete areas.basement
      if (created && areas && scene.userData.foglineAreas === areas && !Object.keys(areas).length) {
        delete scene.userData.foglineAreas
      }
      model?.dispose()
      model = undefined
      areas = undefined
    },
  })
}
