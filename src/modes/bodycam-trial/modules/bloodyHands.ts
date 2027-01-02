import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { BLOODY, Stains, backsplash, stainColour, stainGloss, stainHead, stainVertex, stainVertexHead } from '../bloodyHands.ts'
import { goreAmount } from '../spatter.ts'
import { firstHit, type Capsule } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()

/** The zombies' own hitboxes, so blood flies exactly when a round counts. */
function capsules(root: THREE.Object3D): Capsule[] {
  root.updateWorldMatrix(true, true)
  return BODY.flatMap(([from, to, radius, part]) => {
    const a = root.getObjectByName(from), b = root.getObjectByName(to)
    if (!a || !b) return []
    a.getWorldPosition(v)
    b.getWorldPosition(w)
    if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
    return [{ a: v.toArray(), b: w.toArray(), radius, part }]
  })
}

/** Wraps whatever the material already does. */
function soak(material: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    const after = (source: string, anchor: string, code: string) =>
      source.replace(`#include <${anchor}>`, `#include <${anchor}>\n${code}`)
    shader.vertexShader = after(after(shader.vertexShader, 'common', stainVertexHead), 'begin_vertex', stainVertex)
    // The knit and the twill drink it. Rubber, steel and polymer do not.
    const soaks = material.roughness > 0.8 ? '#define STAIN_SOAKS\n' : ''
    shader.fragmentShader = after(after(after(shader.fragmentShader, 'common', soaks + stainHead),
      'color_fragment', stainColour), 'metalnessmap_fragment', stainGloss)
  }
  material.customProgramCacheKey = () => `${key}|bodycam-bloody`
  material.needsUpdate = true
}

/** What the wearer never puts down. Magazines and brass come and go, clean. */
const WORN = new Set(['Left glove', 'Right glove', 'sleeve', 'Pistol'])

function dress(rig: THREE.Object3D, uniforms: Record<string, THREE.IUniform>) {
  const worn = new Set<THREE.Mesh>(), materials = new Set<THREE.MeshStandardMaterial>()
  function visit(o: THREE.Object3D, on: boolean) {
    if (o.name === 'Seated magazine') return
    on ||= WORN.has(o.name)
    const mesh = o as THREE.Mesh, material = mesh.material as THREE.MeshStandardMaterial | undefined
    if (on && mesh.isMesh && material?.isMeshStandardMaterial) {
      worn.add(mesh)
      materials.add(material)
    }
    for (const child of o.children) visit(child, on)
  }
  visit(rig, false)
  materials.forEach(material => soak(material, uniforms))
  // Each part gets its own spots. A magazine shares the frame's polymer, so
  // it needs the attribute too, at zero.
  let seed = 0
  rig.traverse(o => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !materials.has(mesh.material as THREE.MeshStandardMaterial)) return
    const { geometry } = mesh
    const values = new Float32Array(geometry.attributes.position.count).fill(worn.has(mesh) ? ++seed : 0)
    geometry.setAttribute('handSeed', new THREE.BufferAttribute(values, 1))
  })
}

export function registerBodycamModule({ camera, settings, state, register }: BodycamAPI): void {
  const gore = goreAmount(settings.gore)
  if (!gore) return
  const stains = new Stains()
  const uniforms = { stainShown: { value: 0 }, stainDried: { value: 0 } }

  register({
    order: 5, // before the zombies answer the shot, while its target still stands
    onShot() {
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray(), way = camera.getWorldDirection(v).toArray()
      let best: ReturnType<typeof firstHit> = null
      for (const { root, alive } of state.zombies) {
        // Its feet can be an arm's length further off than its face.
        if (!alive || Math.hypot(root.position.x - from[0], root.position.z - from[2]) > BLOODY.reach + 1) continue
        const hit = firstHit(from, way, capsules(root))
        if (hit && (!best || hit.distance < best.distance)) best = hit
      }
      if (best) stains.add(backsplash(best.part, best.distance, gore))
    },
  })
  register({
    order: 31, // the pistol and hands join the camera at 30
    onInit() {
      const rig = camera.getObjectByName('Bodycam viewmodel')
      if (rig) dress(rig, uniforms)
    },
    onUpdate(dt) {
      stains.update(dt)
      uniforms.stainShown.value = stains.shown
      uniforms.stainDried.value = stains.dried
    },
    // The weapon owns the materials and geometry, and disposes of them.
    dispose() { uniforms.stainShown.value = 0 },
  })
}
