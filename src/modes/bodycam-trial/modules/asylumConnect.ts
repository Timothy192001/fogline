import type { Object3D } from 'three'
import { FOOTPRINT } from '../asylum.ts'
import type { BodycamAPI } from '../registry.ts'
import { anchors, connect, type Area } from '../arsenal/asylumConnect/plan.ts'
import { navigation, type Navigation } from '../arsenal/asylumConnect/navigation.ts'
import { annex } from '../arsenal/asylumConnect/annex.ts'
import { attachAnnex, frameDoors, openDoors } from '../arsenal/asylumConnect/portals.ts'

type Registered = Area & { root: Object3D }
const ids = Object.keys(anchors)

export function registerBodycamModule({ scene, state, register }: BodycamAPI) {
  let hall: Object3D | undefined
  let nav: Navigation | undefined
  const active = new Map<string, Registered>()
  const undo: (() => void)[] = []
  const previous = scene.userData.foglineNavigation

  function detach() {
    while (undo.length) undo.pop()!()
    if (nav && scene.userData.foglineNavigation === nav) {
      if (previous === undefined) delete scene.userData.foglineNavigation
      else scene.userData.foglineNavigation = previous
    }
    active.clear()
    hall = nav = undefined
  }

  // Wait for the async corridor handover and all area init hooks. Rebuild
  // only if a supplier arrives late, is replaced or disposes its root.
  register({
    order: -201,
    onUpdate() {
      const next = hall?.parent === scene ? hall : scene.children.find(c => c.name === 'Asylum corridor')
      const areas: Record<string, Registered> | undefined = scene.userData.foglineAreas
      let dirty = hall !== next
      for (const id of ids) if (areas?.[id] !== active.get(id)) dirty = true
      if (!dirty) return
      detach()
      if (!next) return
      hall = next
      for (const id of ids) if (areas?.[id]) active.set(id, areas[id])
      const available: Record<string, Area> = { ...areas }
      for (const id of ids) if (!available[id]) {
        const { area, sheets } = annex(id)
        available[id] = area
        undo.push(attachAnnex(hall, sheets))
      }
      const { map, links, stair } = connect(available)
      for (const { id, x, y, z } of links) {
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-6) continue
        const root = active.get(id)!.root, start = root.position.clone()
        root.position.set(start.x + x, start.y + y, start.z + z)
        root.updateMatrixWorld(true)
        undo.push(() => { root.position.copy(start); root.updateMatrixWorld(true) })
      }
      const doors = links.map(link => link.door)
      if (stair) {
        const upper = active.get('upper-ward')
        if (upper) undo.push(openDoors(upper.root, [stair.top], false))
        doors.push(stair.top, stair.foot)
      }
      undo.push(openDoors(hall, doors))
      if (stair) undo.push(attachAnnex(hall, stair.build()))
      const frames = frameDoors(hall, doors)
      if (frames) undo.push(frames)
      scene.userData.foglineNavigation = nav = navigation(map)
    },
    dispose: detach,
  })

  // The original grab check at -90 uses planar distance alone. Exclude
  // contacts behind walls and on other storeys only during that check.
  const blocked: Object3D[] = []
  function restore() {
    for (const root of blocked) root.visible = true
    blocked.length = 0
  }
  register({
    order: -91,
    onUpdate() {
      if (!nav || state.player.down) return
      const p = state.player.position
      for (const { alive, root } of state.zombies) {
        const at = root.position
        if (alive && root.visible && Math.hypot(at.x - p.x, at.z - p.z) < 1.15 && !nav.clear(at, p)) {
          blocked.push(root)
          root.visible = false
        }
      }
    },
    dispose: restore,
  })
  register({
    order: -89,
    onUpdate() {
      restore()
      // The fall animation clamps its horizontal destination to the old
      // lane. Keep the lens with the body until the blacked-out rescue.
      const { position, down } = state.player
      if (!nav || !down || position.z >= FOOTPRINT.far) return
      const { camera } = state
      camera.position.x = position.x
      camera.position.z = position.z
      camera.updateMatrixWorld()
    },
    dispose: restore,
  })
}
