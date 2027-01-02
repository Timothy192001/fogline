import * as THREE from 'three'
import { generator } from '../asylum.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import {
  FIRST, HAIR, OUTFITS, PALLORS, cuff, dressVertex, dressVertexHead, faceBody, faceHead, faceTone, nextLook,
  outfitBody, outfitHead, type Look, type Outfit,
} from '../wardrobe.ts'

type Entry = BodycamState['zombies'][number]
interface Wearer {
  look: Look
  alive: boolean
  /** Put down at least once. It walks in the first time in its own clothes. */
  died: boolean
  shirt: THREE.Vector4
  trousers: THREE.Vector3
  pallor: THREE.Vector3
  hair: THREE.Vector3
  strands: { material: THREE.MeshStandardMaterial; color: THREE.Color }[]
  /** Offsets into the rot, shared with modules/deadSkin.ts. */
  decay: Set<THREE.Vector2>
}

const after = (source: string, chunk: string, code: string) =>
  source.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`)

/** Wraps what the material already does. Added after the rot, so whatever it
 * puts behind the same chunk of shader runs ahead of the rot, and what it puts
 * behind a later chunk runs after. */
function dye(material: THREE.Material, uniforms: Record<string, THREE.IUniform>, face: boolean) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    if (!face) shader.vertexShader = after(after(shader.vertexShader, 'common', dressVertexHead), 'begin_vertex', dressVertex)
    const source = after(shader.fragmentShader, 'common', face ? faceHead : outfitHead)
    shader.fragmentShader = face ? after(after(source, 'map_fragment', faceBody), 'color_fragment', faceTone)
      : after(source, 'color_fragment', outfitBody)
  }
  material.customProgramCacheKey = () => `${key}|bodycam-dressed-${face ? 'face' : 'outfit'}`
  material.needsUpdate = true
}

function measure({ root, alive }: Entry): Wearer {
  const wearer: Wearer = {
    look: FIRST, alive, died: false, shirt: new THREE.Vector4(0, 0, 0, 0), trousers: new THREE.Vector3(),
    pallor: new THREE.Vector3(1, 1, 1), hair: new THREE.Vector3(1, 1, 1), strands: [], decay: new Set(),
  }
  const pallor = { value: wearer.pallor }
  root.traverse(o => {
    const mesh = o as THREE.SkinnedMesh
    const material = mesh.material as THREE.MeshStandardMaterial | undefined
    if (!mesh.isSkinnedMesh || !material?.isMeshStandardMaterial || !material.map) return
    if (material.userData.decay) wearer.decay.add(material.userData.decay.value)
    if (material.name === 'mh_outfit') {
      dye(material, {
        dyeShirt: { value: wearer.shirt }, dyeTrousers: { value: wearer.trousers },
        cuffAt: { value: cuff(root.name) }, pallor,
      }, false)
    } else if (material.name === 'mh_skin') dye(material, { hairDye: { value: wearer.hair }, pallor }, true)
    else if (material.name === 'rb_lashes') wearer.strands.push({ material, color: material.color.clone() })
  })
  return wearer
}

function dress(wearer: Wearer, root: THREE.Object3D, look: Look) {
  wearer.look = look
  if (look.outfit) {
    const { shirt, trousers }: Outfit = OUTFITS[look.outfit]
    wearer.shirt.set(...shirt, 1)
    wearer.trousers.set(...trousers)
  } else wearer.shirt.w = 0
  wearer.pallor.set(...PALLORS[look.pallor])
  wearer.hair.set(...HAIR[look.hair])
  const [r, g, b] = HAIR[look.hair]
  for (const { material, color } of wearer.strands) material.color.setRGB(color.r * r, color.g * g, color.b * b)
  if (look.decay) for (const offset of wearer.decay) offset.set(...look.decay)
  root.scale.setScalar(look.height)
}

export function registerBodycamModule({ register }: BodycamAPI): void {
  const wearers = new Map<Entry, Wearer>()
  const random = generator(5087)
  register({
    // Once the rot is on, and before a new one is first drawn. They only come
    // back where the player cannot see them change.
    order: 13,
    onUpdate(_dt, { zombies }) {
      for (const entry of zombies) {
        const { root, alive } = entry
        let wearer = wearers.get(entry)
        if (!wearer) wearers.set(entry, wearer = measure(entry))
        if (alive && !wearer.alive && wearer.died) {
          const others = [...wearers].filter(([other]) => other !== entry).map(([, { look }]) => look)
          dress(wearer, root, nextLook(wearer.look, others, random))
        }
        if (!alive && wearer.alive) wearer.died = true
        wearer.alive = alive
      }
    },
    // The zombies own their materials, and dispose of them.
    dispose() {
      for (const [{ root }, wearer] of wearers) dress(wearer, root, FIRST)
      wearers.clear()
    },
  })
}
