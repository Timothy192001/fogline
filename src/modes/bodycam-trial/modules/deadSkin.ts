import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import {
  advanceGape, clothBody, clothHead, jawVertexHead, jawWeight, lipHeight, makeGape, skinBody, skinHead, type Gape,
} from '../deadSkin.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

type Entry = BodycamState['zombies'][number]
interface Corpse { gape: Gape; open: { value: number }; x: number; z: number; speed: number }

/** Adds the jaw to a copy that shares every other buffer with the model. */
function hinged(source: THREE.BufferGeometry) {
  const position = source.getAttribute('position'), uv = source.getAttribute('uv')
  if (!position || !uv) return null
  const count = position.count
  const points = new Float32Array(count * 3), coords = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    points.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3)
    coords.set([uv.getX(i), uv.getY(i)], i * 2)
  }
  const lip = lipHeight(points, coords)
  if (lip === null) return null
  const jaw = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    jaw[i] = jawWeight(points[i * 3], points[i * 3 + 1], points[i * 3 + 2], coords[i * 2], coords[i * 2 + 1], lip)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(source.index)
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
  geometry.setAttribute('jaw', new THREE.BufferAttribute(jaw, 1))
  geometry.boundingBox = source.boundingBox
  geometry.boundingSphere = source.boundingSphere
  return { geometry, lip }
}

/** Expose for the lamp as the walls do, or a body in the beam burns out to
 * white and takes its face with it. Skipped if the zombies already do this. */
function meter(material: THREE.MeshStandardMaterial) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  if (key.includes('metered')) return
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.fragmentShader = meterBeam(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => `${key}|bodycam-metered`
  material.needsUpdate = true
}

function rot(material: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>, face: boolean) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind;\n${face ? jawVertexHead : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position;
        ${face ? 'transformed = HINGE + openJaw(transformed - HINGE);' : ''}`)
    if (face) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = openJaw(objectNormal);')
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${face ? skinHead : clothHead}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${face ? skinBody : clothBody}`)
      .replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(roughnessFactor, 0.62), 0.2, wet);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        #ifdef USE_NORMALMAP_TANGENTSPACE
          normal = normalize(normal + tbn * vec3(relief, 0.0));
        #endif
      `)
  }
  material.customProgramCacheKey = () => `${key}|bodycam-dead-${face ? 'skin' : 'cloth'}`
  material.userData.decay = uniforms.variant // modules/wardrobe.ts moves it for each new arrival
  material.needsUpdate = true
}

export function registerBodycamModule({ register }: BodycamAPI): void {
  const corpses = new Map<Entry, Corpse>()
  const geometries: THREE.BufferGeometry[] = []
  let noise: THREE.DataTexture | undefined

  function texture() {
    if (noise) return noise
    const side = 128
    noise = new THREE.DataTexture(decayNoise(side), side, side)
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping
    noise.magFilter = THREE.LinearFilter
    noise.minFilter = THREE.LinearMipmapLinearFilter
    noise.generateMipmaps = true
    noise.needsUpdate = true
    return noise
  }

  function meet({ root }: Entry): Corpse {
    const n = corpses.size, open = { value: 0.3 }
    const variant = { value: new THREE.Vector2(0.37 * n + 0.12, 0.61 * n + 0.45) }
    // The hair and head are culled by where they stand in the bind pose, and a
    // hunched one leans right out of that. Go by the body's roomier bounds.
    let bounds: THREE.Sphere | null = null
    root.traverse(o => {
      const { boundingSphere } = o as THREE.SkinnedMesh
      if (boundingSphere && boundingSphere.radius > (bounds?.radius ?? 0)) bounds = boundingSphere
    })
    root.traverse(o => {
      const mesh = o as THREE.SkinnedMesh
      const material = mesh.material as THREE.MeshStandardMaterial | undefined
      if (!mesh.isSkinnedMesh || !material?.isMeshStandardMaterial || !material.map) return
      if (bounds) mesh.boundingSphere = bounds
      meter(material)
      const shared = { rot: { value: texture() }, variant }
      if (material.name === 'mh_outfit') rot(material, shared, false)
      else if (material.name === 'mh_skin') {
        const head = hinged(mesh.geometry)
        if (!head) return
        mesh.geometry = head.geometry
        geometries.push(head.geometry)
        rot(material, { ...shared, gape: open, lip: { value: head.lip } }, true)
      } else if (material.name === 'rb_lashes') material.color.multiplyScalar(0.55) // matted hair
    })
    const { x, z } = root.position
    return { gape: makeGape(2.1 * n), open, x, z, speed: 0 }
  }

  register({
    order: 12, // once the zombies have moved, and before a new one is first drawn
    onUpdate(dt, { player, zombies }) {
      for (const entry of zombies) {
        let corpse = corpses.get(entry)
        if (!corpse) corpses.set(entry, corpse = meet(entry))
        if (dt <= 0) continue
        const { x, z } = entry.root.position
        const moved = Math.hypot(x - corpse.x, z - corpse.z)
        // More than a stride at once is one being put somewhere else.
        if (moved < 0.6) corpse.speed += (moved / dt - corpse.speed) * (1 - Math.exp(-12 * dt))
        corpse.x = x
        corpse.z = z
        corpse.open.value = advanceGape(corpse.gape, {
          alive: entry.alive, speed: corpse.speed, distance: Math.hypot(x - player.position.x, z - player.position.z),
        }, dt)
      }
    },
    dispose() {
      // The zombies own their materials. Only the added parts are ours.
      for (const geometry of geometries) geometry.dispose()
      noise?.dispose()
      geometries.length = 0
      corpses.clear()
    },
  })
}
