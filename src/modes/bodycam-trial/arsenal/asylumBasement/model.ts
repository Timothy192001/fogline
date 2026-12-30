import * as T from 'three'
import { origin } from './layout.ts'
import { Batch } from './batch.ts'
import { structure } from './structure.ts'
import { equipment } from './equipment.ts'
import { materials } from './materials.ts'
import { effects } from './effects.ts'

export function createBasement(options: { reducedMotion: boolean }) {
  const root = new T.Group()
  root.name = 'Asylum basement'
  root.position.set(origin.x, origin.y, origin.z)
  root.visible = false
  const batch = new Batch()
  structure(batch)
  equipment(batch)
  const surfaces = materials()
  const geometry: T.BufferGeometry[] = []
  const fx = effects(options)
  for (const [kind, sheet] of batch.sheets()) {
    const shape = new T.BufferGeometry()
    geometry.push(shape)
    for (const key of ['position', 'normal', 'uv', 'color'] as const) {
      shape.setAttribute(key, new T.Float32BufferAttribute(sheet[key], key === 'uv' ? 2 : 3))
    }
    shape.setIndex(sheet.index)
    const mesh = new T.Mesh(shape, surfaces.palette[kind])
    mesh.name = 'Basement ' + kind
    mesh.receiveShadow = kind !== 'lit'
    mesh.castShadow = kind === 'wall' || kind === 'iron' || kind === 'wood'
    root.add(mesh)
  }
  root.add(fx.group)
  return {
    root,
    update(time: number) { surfaces.drip.value = fx.update(time) },
    dispose() {
      root.removeFromParent()
      for (const g of geometry) g.dispose()
      fx.dispose()
      surfaces.dispose()
    },
  }
}
