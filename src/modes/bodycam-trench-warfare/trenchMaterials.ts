// Surfaces for the trench segment, dressed with the WW1 game's own photo
// texture sets in public/textures (CC0, see LICENSE.txt there): field mud,
// plank revetment, sacking, duckboard planks, bark and rusted iron. The base
// colours alone already read correctly while the photos stream in.
import * as THREE from 'three'

const base = () => import.meta.env?.BASE_URL ?? './'

export interface TrenchMaterials {
  mud: THREE.MeshStandardMaterial
  wetMud: THREE.MeshStandardMaterial
  bank: THREE.MeshStandardMaterial
  planks: THREE.MeshStandardMaterial
  duckboard: THREE.MeshStandardMaterial
  post: THREE.MeshStandardMaterial
  sack: THREE.MeshStandardMaterial
  iron: THREE.MeshStandardMaterial
  crate: THREE.MeshStandardMaterial
  puddle: THREE.MeshStandardMaterial
  void: THREE.MeshBasicMaterial
  blanket: THREE.MeshStandardMaterial
  wire: THREE.LineBasicMaterial
  glass: THREE.MeshStandardMaterial
  tin: THREE.MeshStandardMaterial
  dispose(): void
}

export function createTrenchMaterials(quality: string): TrenchMaterials {
  const loader = new THREE.TextureLoader()
  const textures: THREE.Texture[] = []
  const lite = quality === 'low'
  function load(file: string, srgb: boolean, repeat: [number, number]) {
    const t = loader.load(`${base()}textures/${file}.jpg`, undefined, undefined, () => { /* keep the base colour */ })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
    t.anisotropy = lite ? 2 : 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    textures.push(t)
    return t
  }
  /** A photo set on a material: colour, normal and (when the set has one) packed AO/roughness.
   * `flat`: the set has a colour map only. */
  function dress(m: THREE.MeshStandardMaterial, set: string, repeat: [number, number], o: { orm?: boolean; normal?: number; flat?: boolean } = {}) {
    m.map = load(`${set}_col`, true, repeat)
    if (!lite && !o.flat) {
      m.normalMap = load(`${set}_nor`, false, repeat)
      m.normalScale.setScalar(o.normal ?? 1)
      if (o.orm) {
        const orm = load(`${set}_orm`, false, repeat)
        m.roughnessMap = orm
        m.aoMap = orm
        m.aoMapIntensity = 0.8
      }
    }
    return m
  }
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p)

  // Keep the field mud wet at boot level. The exposed bank dries out
  // above the boards, so only use the packed occlusion there.
  const mud = dress(std({ color: 0x7c6d5c, roughness: 0.9 }), 'hd_fmud', [1, 1], { orm: true, normal: 1.2 })
  const wetMud = dress(std({ color: 0x786d5d, roughness: 0.76 }), 'hd_fmud', [1, 1], { orm: true, normal: 1.05 })
  const bank = dress(std({ color: 0x918472, roughness: 0.83 }), 'hd_fmud', [1, 1], { orm: true, normal: 0.86 })
  bank.roughnessMap = null
  const planks = dress(std({ color: 0xaaa293, roughness: 0.82 }), 'hd_rev', [1, 1], { orm: true, normal: 1.35 })
  const duckboard = dress(std({ color: 0x9b907f, roughness: 0.7 }), 'ph_planks', [1, 1])
  const post = dress(std({ color: 0x615345, roughness: 0.92 }), 'ph_bark', [1, 2])
  const sack = dress(std({ color: 0x8b856f, roughness: 0.97 }), 'hd_sack', [1, 1], { orm: true, normal: 1.3 })
  const iron = dress(std({ color: 0x5a5048, roughness: 0.72, metalness: 0.35 }), 'ph_rust', [2, 1], { flat: true })
  const crate = dress(std({ color: 0x7a6650, roughness: 0.8 }), 'ph_planks', [0.5, 0.5])
  const puddle = std({
    color: 0x0f0d0a, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false,
    alphaMap: puddleMask(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  textures.push(puddle.alphaMap!)
  const blanket = std({ color: 0x2e261d, roughness: 1, side: THREE.DoubleSide })
  const glass = std({ color: 0xffcf8a, emissive: 0xffa24a, emissiveIntensity: 2.4, roughness: 0.3 })
  const tin = std({ color: 0x3c3a36, roughness: 0.55, metalness: 0.6 })
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x020202 })
  const wire = new THREE.LineBasicMaterial({ color: 0x0b0b0c })
  const all: THREE.Material[] = [mud, wetMud, bank, planks, duckboard, post, sack, iron, crate, puddle, blanket, glass, tin, voidMat, wire]
  return {
    mud, wetMud, bank, planks, duckboard, post, sack, iron, crate, puddle, void: voidMat, blanket, wire, glass, tin,
    dispose() {
      for (const m of all) m.dispose()
      for (const t of textures) t.dispose()
    },
  }
}

/** Soft-edged blob for standing water, lumpy so no two puddles look stamped. */
function puddleMask(): THREE.DataTexture {
  const side = 64
  const data = new Uint8Array(side * side * 4)
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / side * 2 - 1, v = (y + 0.5) / side * 2 - 1
      const a = Math.atan2(v, u)
      const edge = 0.78 + 0.1 * Math.sin(3 * a + 1.2) + 0.06 * Math.sin(7 * a + 0.4)
      const r = Math.hypot(u, v) / edge
      const k = Math.max(0, Math.min(1, (1 - r) / 0.25))
      const value = Math.round(255 * k * k * (3 - 2 * k))
      data.set([value, value, value, 255], (y * side + x) * 4)
    }
  }
  const t = new THREE.DataTexture(data, side, side)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
