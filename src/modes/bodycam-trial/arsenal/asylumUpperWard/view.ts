import * as T from 'three'
import { decayNoise, type Sheet, type Surface } from '../../asylum.ts'
import { fallbackScans } from '../../asylumFallback.ts'
import { asylumMaterials } from '../../asylumMaterials.ts'
import { buildUpperWard } from './model.ts'
import { wardEffects } from './effects.ts'

// The hall owns its scans. Keep separate floor uniforms so the ground-floor
// mirror never feeds its own render target or appears upstairs.
function finishes(hall?: T.Object3D) {
  const owned: T.Texture[] = []
  function texture(bytes: Uint8Array<ArrayBuffer>, side: number, pitch = 1, color = false) {
    const t = new T.DataTexture(bytes, side, side)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.setScalar(1 / pitch)
    t.generateMipmaps = true
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    if (color) t.colorSpace = T.SRGBColorSpace
    t.needsUpdate = true
    owned.push(t)
    return t
  }
  const scan = (surface: string) => (hall?.getObjectByName('Asylum ' + surface) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> | undefined)?.material
  const wall = scan('wall'), wood = scan('wood')
  const maps = fallbackScans(64)
  const materials = asylumMaterials({
    plaster: wall?.map ?? texture(maps.plaster, 64, 2.4, true),
    plasterNormal: wall?.normalMap ?? texture(maps.plasterNormal, 64, 2.4),
    timber: wood?.map ?? texture(maps.timber, 64, 1.1, true),
    timberNormal: wood?.normalMap ?? texture(maps.timberNormal, 64, 1.1),
  }, texture(decayNoise(128), 128))
  const shade = new T.MeshBasicMaterial({ color: 0xffcf86, vertexColors: true, side: T.DoubleSide })
  const pilot = new T.MeshBasicMaterial({ color: 0xff4516, vertexColors: true })
  return {
    materials, shade, pilot,
    dispose() {
      for (const resource of [...owned, ...Object.values(materials), shade, pilot]) resource.dispose()
    },
  }
}

export function makeWardView({ low, hall }: { low: boolean, hall?: T.Object3D }) {
  const model = buildUpperWard()
  const effects = wardEffects(model.cards, low)
  const palette = finishes(hall)
  const gate = new T.Group()
  const room = new T.Group()
  room.name = 'Upper treatment rooms'
  const geometries: T.BufferGeometry[] = []
  function batch(target: T.Group, sheets: Map<Surface, Sheet>, emissive = false) {
    for (const [kind, data] of sheets) {
      const geometry = new T.BufferGeometry()
      geometries.push(geometry)
      for (const key of ['position', 'normal', 'uv', 'color'] as const) {
        geometry.setAttribute(key, new T.Float32BufferAttribute(data[key], key === 'uv' ? 2 : 3))
      }
      geometry.setIndex(data.index)
      const material = emissive ? kind === 'iron' ? palette.pilot : palette.shade : palette.materials[kind]
      const mesh = new T.Mesh(geometry, material)
      mesh.name = (emissive ? 'Ward lamp ' : 'Upper ward ') + kind
      mesh.receiveShadow = !emissive
      mesh.castShadow = !emissive && kind !== 'floor' && kind !== 'ceiling'
      mesh.userData.bodycamNoCollide = emissive
      target.add(mesh)
    }
  }
  batch(room, model.solid)
  batch(room, model.lamps, true)
  batch(gate, model.gate)
  room.add(...effects.objects)
  return {
    room, gate, drift: effects.drift,
    dispose() {
      room.removeFromParent()
      for (const geometry of geometries) geometry.dispose()
      palette.dispose()
      effects.dispose()
    },
  }
}
