import * as T from 'three'
import { flicker, type Sheet } from '../../asylum.ts'
import { bounds, entrance, floorAt, id, inView, isClear, origin } from './plan.ts'
import { westMaterials } from './materials.ts'
import { westModel } from './model.ts'

export function createWestWards(options: { low: boolean, phone: boolean, reducedMotion: boolean }) {
  const root = new T.Group()
  root.name = 'West wards'
  root.position.set(origin.x, 0, origin.z)
  root.visible = false
  const area = { id, root, bounds, entrances: [entrance], floorAt, isClear }
  const model = westModel()
  const finish = westMaterials(options)
  const geometry: T.BufferGeometry[] = []

  function batch(name: string, data: Sheet, material: T.Material, cast = true) {
    const g = new T.BufferGeometry()
    geometry.push(g)
    for (const key of ['position', 'color', 'uv', 'normal'] as const) {
      if (data[key].length) g.setAttribute(key, new T.Float32BufferAttribute(data[key], key === 'uv' ? 2 : 3))
    }
    g.setIndex(data.index)
    if (!data.normal.length && material !== finish.shades) g.computeVertexNormals()
    g.computeBoundingSphere()
    const mesh = new T.Mesh(g, material)
    mesh.name = 'West wards ' + name
    mesh.castShadow = cast
    mesh.receiveShadow = material !== finish.shades
    mesh.matrixAutoUpdate = false
    root.add(mesh)
  }
  function dispose() {
    root.removeFromParent()
    root.clear()
    for (const g of geometry) g.dispose()
    finish.dispose()
  }
  try {
    for (const [name, data] of model.sheets) {
      batch(name, data, finish.surfaces[name], name !== 'floor' && name !== 'ceiling')
    }
    batch('cloth', model.cloth, finish.cloth)
    batch('enamel', model.enamel, finish.enamel)
    batch('signs', model.signs, finish.signs, false)
    batch('lamps', model.shades, finish.shades, false)
  } catch (error) {
    dispose()
    throw error
  }

  return {
    area,
    update(x: number, y: number, z: number, time: number) {
      root.visible = inView(x, y, z, options.phone)
      if (root.visible && !options.reducedMotion) finish.level(flicker(time))
    },
    dispose,
  }
}
