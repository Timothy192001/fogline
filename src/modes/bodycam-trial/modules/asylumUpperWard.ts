import { Group } from 'three'
import type { BodycamAPI } from '../registry.ts'
import {
  bounds, entrances, floorAt, galleryY, hasReturnLanding, isClear, south, type LandingMap,
} from '../arsenal/asylumUpperWard/layout.ts'
import { makeWardView } from '../arsenal/asylumUpperWard/view.ts'

export function registerBodycamModule({ scene, settings, reducedMotion, register }: BodycamAPI) {
  const id = 'upper-ward'
  const root = new Group()
  root.name = 'Upper ward'
  root.position.set(0, galleryY, south)
  root.visible = false
  // The door is a separate batch built on approach, after the connector's
  // initial pass over the scene. Its collision must agree even before then.
  const gate = new Group()
  gate.name = 'Return stair door'
  root.add(gate)
  let navigation: LandingMap | undefined
  const area = {
    id, root, bounds, entrances, floorAt,
    isClear(x: number, y: number, z: number, radius = 0.34) {
      return isClear(x, y, z, radius, gate.visible)
    },
  }
  let view: ReturnType<typeof makeWardView> | undefined
  let areas: Record<string, unknown> | undefined
  let previous: unknown
  let created = false
  register({
    order: -190,
    onInit() {
      created = scene.userData.foglineAreas == null
      const registry: Record<string, unknown> = scene.userData.foglineAreas ??= {}
      areas = registry
      previous = registry[id]
      registry[id] = area
      scene.add(root)
    },
    onUpdate(_dt, { player, time }) {
      const map = scene.userData.foglineNavigation?.map
      if (map !== navigation) {
        navigation = map
        gate.visible = !hasReturnLanding(navigation)
      }
      const { x, y, z } = player.position
      root.visible = y > 1.4 && z <= south + 10 && z >= bounds.minZ - 6 &&
        x >= bounds.minX - 6 && x <= bounds.maxX + 10
      if (!root.visible) return
      // Delay the batches until the approach. The corridor's async scans
      // are then available and the unconnected map pays no GPU cost.
      if (!view) {
        view = makeWardView({ low: settings.quality === 'low', hall: scene.getObjectByName('Asylum corridor') })
        root.add(view.room)
        gate.add(view.gate)
        root.updateMatrixWorld(true)
      }
      if (!reducedMotion) view.drift(time)
    },
    dispose() {
      root.removeFromParent()
      view?.dispose()
      view = undefined
      gate.clear()
      if (areas?.[id] === area) {
        if (previous === undefined) delete areas[id]
        else areas[id] = previous
      }
      if (created && areas && scene.userData.foglineAreas === areas && !Object.keys(areas).length) {
        delete scene.userData.foglineAreas
      }
    },
  })
}
