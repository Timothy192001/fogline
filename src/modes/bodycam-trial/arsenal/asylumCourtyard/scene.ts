import * as T from 'three'
import type { Sheet } from '../../asylum.ts'
import { trees, south } from './layout.ts'
import { courtyardMaterials } from './materials.ts'
import { courtyardModel, fenceCentres } from './model.ts'
import { nightSky } from './sky.ts'

function geometry(sheet: Sheet) {
  const shape = new T.BufferGeometry()
  for (const name of ['position', 'normal', 'uv', 'color'] as const) {
    shape.setAttribute(name, new T.Float32BufferAttribute(sheet[name], name === 'uv' ? 2 : 3))
  }
  shape.setIndex(sheet.index)
  return shape
}

export function createCourtyard({ low }: { low: boolean }) {
  const root = new T.Group()
  root.name = 'Asylum courtyard'
  root.position.z = south
  root.visible = false
  const model = courtyardModel()
  const palette = courtyardMaterials(low)
  const sky = nightSky(palette.weather)
  root.add(sky)
  function add(name: string, sheet: Sheet, material: T.Material, casts = true) {
    const mesh = new T.Mesh(geometry(sheet), material)
    mesh.name = 'Courtyard ' + name
    mesh.castShadow = casts
    mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  for (const [surface, sheet] of model.masonry) add(surface, sheet, palette.materials[surface])
  add('drive', model.paving, palette.drive, false)
  add('lamps', model.lamps, palette.glow, false).userData.bodycamNoCollide = true
  add('enamel', model.enamel, palette.paint, false)

  const crowns = new T.InstancedMesh(geometry(model.tree), palette.materials.wood, trees.length)
  const fence = new T.InstancedMesh(geometry(model.fence), palette.materials.iron, fenceCentres.length)
  crowns.name = 'Courtyard elms'
  fence.name = 'Courtyard railings'
  const matrix = new T.Matrix4()
  trees.forEach(([x, z, scale, yaw], i) => {
    matrix.makeRotationY(yaw).scale(new T.Vector3(scale, scale, scale)).setPosition(x, 0.04, z)
    crowns.setMatrixAt(i, matrix)
  })
  fenceCentres.forEach((x, i) => fence.setMatrixAt(i, matrix.makeTranslation(x, 0, -21.56)))
  for (const mesh of [crowns, fence]) {
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  root.updateMatrixWorld(true)
  return {
    root, dispose() {
      root.removeFromParent()
      for (const mesh of root.children) if (mesh instanceof T.Mesh) mesh.geometry.dispose()
      crowns.dispose()
      fence.dispose()
      sky.material.dispose()
      palette.dispose()
      root.clear()
    },
  }
}
