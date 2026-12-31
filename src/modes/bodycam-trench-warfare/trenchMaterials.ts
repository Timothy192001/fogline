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
  const textures = new Map<string, THREE.Texture>()
  const lite = quality === 'low'
  function load(file: string, srgb: boolean, repeat: [number, number]) {
    const key = [file, srgb, ...repeat].join('/')
    const cached = textures.get(key)
    if (cached) return cached
    const t = loader.load(`${base()}textures/${file}.jpg`, undefined, undefined, () => { /* keep the base colour */ })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
    t.anisotropy = lite ? 2 : 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    textures.set(key, t)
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

  // Keep the daylight albedo in the photographs. Darken the saturated
  // mud between boards, with a tighter reflection than the exposed bank.
  const mud = dress(std({ color: 0xece7df, roughness: 0.9 }), 'hd_fmud', [1, 1], { orm: true, normal: 1.2 })
  if (lite) {
    // Phones skip the full set but keep the clods' relief in raking light.
    mud.normalMap = load('hd_fmud_nor', false, [1, 1])
    mud.normalScale.setScalar(0.85)
  }
  const wetMud = dress(std({ color: 0xb8b5ab, roughness: 0.74, vertexColors: true }), 'hd_fmud', [1, 1], { orm: true, normal: 0.95 })
  const bank = dress(std({ color: 0xdfdbce, roughness: 0.95 }), 'hd_fmud', [1, 1], { orm: true, normal: 0.85 })
  const planks = dress(std({ color: 0xf2eee4, roughness: 0.85 }), 'hd_rev', [1, 1], { orm: true })
  const duckboard = dress(std({ color: 0xd6cfc3, roughness: 0.7 }), 'ph_planks', [1, 1])
  // Weathered boards: long grain streaks and hairline splits along each plank,
  // with mud worked into the grain. Same average brightness, more wood.
  duckboard.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_MAP
      {
        vec2 wp = vMapUv;
        float wander = sin(wp.y * 5.3 + 1.7) * 0.6 + sin(wp.y * 13.1) * 0.25;
        float grain = sin((wp.x * 46.0 + wander) * 6.2831) * 0.55 + sin((wp.x * 113.0 - wander * 0.7) * 6.2831) * 0.3;
        float split = smoothstep(0.965, 1.0, sin((wp.x * 17.0 + wander * 0.4) * 6.2831)) * smoothstep(0.2, 0.7, sin(wp.y * 21.0 + wp.x * 3.0) * 0.5 + 0.5);
        float tone = 1.0 + grain * 0.11 - split * 0.28;
        diffuseColor.rgb *= tone * vec3(1.035, 1.0, 0.945);
      }
      #endif`)
  }
  duckboard.customProgramCacheKey = () => 'btw-weathered-boards'
  const post = dress(std({ color: 0xae9e89, roughness: 0.92 }), 'ph_bark', [1, 2])
  const sack = dress(std({ color: 0xbdb9ac, roughness: 0.97, vertexColors: true }), 'hd_sack', [1, 1], { orm: true, normal: 1.3 })
  const iron = dress(std({ color: 0xbcb6af, roughness: 0.72, metalness: 0.35 }), 'ph_rust', [2, 1], { flat: true })
  const crate = dress(std({ color: 0xc8b8a4, roughness: 0.8 }), 'ph_planks', [0.5, 0.5])
  const puddle = std({
    color: 0x27221b, opacity: 0.86, roughness: 0.14, metalness: 0, transparent: true, depthWrite: false,
    alphaMap: puddleMask(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  // Reflected overcast becomes more prominent toward grazing angles.
  // Approximate the sky through the narrow opening without a mirror pass.
  puddle.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float grazing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
      reflectedLight.indirectSpecular += vec3(0.7, 0.81, 0.9) * (0.024 + 0.38 * pow(grazing, 5.0));`)
  }
  textures.set('water', puddle.alphaMap!)
  // Rolled wool on the dugout shelves: the sack weave, dyed and dirtied.
  const blanket = dress(std({ color: 0x8c8068, roughness: 1 }), 'hd_sack', [1, 1], { orm: true })
  const glass = std({ color: 0xffcf8a, emissive: 0xffa24a, emissiveIntensity: 2.4, roughness: 0.3 })
  const tin = std({ color: 0x3c3a36, roughness: 0.55, metalness: 0.6 })
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x020202 })
  const wire = new THREE.LineBasicMaterial({ color: 0x0b0b0c })
  planks.name = 'Timber revetment'
  bank.name = 'Trench earth'
  iron.name = 'Corrugated iron'
  wetMud.name = 'Wet mud'
  crate.name = 'Ammunition crate'
  blanket.name = 'Bedroll'
  puddle.name = 'Standing water'
  tin.name = 'Field metalwork'
  post.name = 'Pit props'
  const all: THREE.Material[] = [mud, wetMud, bank, planks, duckboard, post, sack, iron, crate, puddle, blanket, glass, tin, voidMat, wire]
  return {
    mud, wetMud, bank, planks, duckboard, post, sack, iron, crate, puddle, void: voidMat, blanket, wire, glass, tin,
    dispose() {
      for (const m of all) m.dispose()
      for (const t of textures.values()) t.dispose()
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
