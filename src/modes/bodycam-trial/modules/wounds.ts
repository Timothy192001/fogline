import * as THREE from 'three'
import { generator } from '../asylum.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import {
  Wounds, trace, wound, woundBody, woundHead, woundNormal, woundVertex, woundVertexHead,
  type Hide, type Ray, type Track, type Vec,
} from '../wounds.ts'
import { firstHit, type Capsule, type Hit } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

type Entry = BodycamState['zombies'][number]
interface Patient {
  wounds: Wounds
  count: { value: number }
  meshes: THREE.SkinnedMesh[]
  bones: Map<string, THREE.Object3D>
  alive: boolean
}

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3(), skin = new THREE.Matrix4()

/** The zombies' own hitboxes. They decide who is hit, and the mesh only where
 * it shows, so every round that does damage leaves a mark and no other does. */
function capsules({ bones }: Patient): Capsule[] {
  return BODY.flatMap(([from, to, radius, part]) => {
    const a = bones.get(from), b = bones.get(to)
    if (!a || !b) return []
    a.getWorldPosition(v)
    b.getWorldPosition(w)
    if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
    return [{ a: v.toArray(), b: w.toArray(), radius, part }]
  })
}

/** The bind pose as plain arrays. The model file packs its own. */
function flay(mesh: THREE.SkinnedMesh): Hide {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const count = position.count
  const points = new Float32Array(count * 3), bone = new Uint16Array(count)
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).toArray(points, i * 3)
    let most = -1
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k)
      if (weight > most) {
        most = weight
        bone[i] = skinIndex.getComponent(i, k)
      }
    }
  }
  const index = mesh.geometry.index?.array ?? Uint32Array.from({ length: count }, (_, i) => i)
  return { points, index, bone }
}

/** The shot from where each bone stands, as if the body were in its bind pose. */
function aim({ skeleton }: THREE.SkinnedMesh, from: THREE.Vector3, way: THREE.Vector3): (Ray | null)[] {
  return skeleton.bones.map((bone, i) => {
    skin.multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i])
    if (Math.abs(skin.determinant()) < 1e-9) return null
    skin.invert()
    v.copy(from).applyMatrix4(skin)
    return { from: v.toArray(), way: w.copy(way).transformDirection(skin).toArray() }
  })
}

function down({ skeleton }: THREE.SkinnedMesh, bone: number): Vec {
  skin.multiplyMatrices(skeleton.bones[bone].matrixWorld, skeleton.boneInverses[bone]).invert()
  return v.set(0, -1, 0).transformDirection(skin).toArray()
}

/** Wraps whatever the material already does. Uses later anchors than a repaint
 * of the skin would, so the blood stays on top whichever is added first. */
function open(material: THREE.Material, uniforms: Record<string, THREE.IUniform>) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    const after = (source: string, anchor: string, code: string) =>
      source.replace(`#include <${anchor}>`, `#include <${anchor}>\n${code}`)
    shader.vertexShader = after(after(shader.vertexShader, 'common', woundVertexHead), 'begin_vertex', woundVertex)
    let source = after(shader.fragmentShader, 'common', woundHead)
    source = after(source, 'color_fragment', woundBody)
    source = after(source, 'metalnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, 0.2, woundWet);')
    shader.fragmentShader = after(source, 'clearcoat_normal_fragment_begin', woundNormal)
  }
  material.customProgramCacheKey = () => `${key}|bodycam-wounds`
  material.needsUpdate = true
}

export function registerBodycamModule({ camera, settings, state, register }: BodycamAPI): void {
  const gore = settings.gore === 'off' ? 0 : settings.gore === 'reduced' ? 0.4 : 1
  if (!gore) return
  const random = generator(9049)
  const ward = new Map<Entry, Patient>()
  const hides = new Map<THREE.BufferGeometry, Hide>()

  function hide(mesh: THREE.SkinnedMesh): Hide {
    let found = hides.get(mesh.geometry)
    if (!found) hides.set(mesh.geometry, found = flay(mesh))
    return found
  }

  function admit({ root, alive }: Entry): Patient {
    const wounds = new Wounds(), count = { value: 0 }, meshes: THREE.SkinnedMesh[] = []
    const bones: Patient['bones'] = new Map()
    const uniforms = {
      woundCount: count, woundAt: { value: wounds.at }, woundRun: { value: wounds.run }, woundOut: { value: wounds.out },
    }
    root.traverse(o => {
      if ((o as THREE.Bone).isBone) bones.set(o.name, o)
      const mesh = o as THREE.SkinnedMesh
      const material = mesh.material as THREE.MeshStandardMaterial | undefined
      if (!mesh.isSkinnedMesh || !material?.isMeshStandardMaterial) return
      open(material, uniforms)
      meshes.push(mesh)
      if (mesh.visible) hide(mesh) // now, not on the first shot
    })
    return { wounds, count, meshes, bones, alive }
  }

  register({
    order: 5, // before the zombies answer the shot, while its target still stands
    onShot() {
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(new THREE.Vector3()), way = camera.getWorldDirection(new THREE.Vector3())
      const start = from.toArray(), line = way.toArray()
      let struck: Patient | undefined, shot: Hit | undefined
      for (const entry of state.zombies) {
        const patient = ward.get(entry)
        if (!patient || !entry.alive) continue
        entry.root.updateWorldMatrix(true, true)
        const hit = firstHit(start, line, capsules(patient))
        if (!hit || (shot && hit.distance >= shot.distance)) continue
        shot = hit
        struck = patient
      }
      if (!struck || !shot) return
      const { wounds, count, meshes } = struck
      let best: { mesh: THREE.SkinnedMesh; track: Track } | undefined
      for (const mesh of meshes) {
        if (!mesh.visible) continue
        const track = trace(hide(mesh), aim(mesh, from, way))
        if (!track) continue
        const closer = !best || track.miss - best.track.miss || track.entry.distance - best.track.entry.distance
        if (closer === true || closer < 0) best = { mesh, track }
      }
      if (!best) return
      const { mesh, track } = best
      const mark = ({ entry, exit }: Track) => {
        wounds.add(wound(entry, down(mesh, entry.bone), false, gore, random))
        if (exit && gore === 1) wounds.add(wound(exit, down(mesh, exit.bone), true, gore, random))
      }
      mark(track)
      // Through an arm or a leg and on into the body behind it. At the shoulder the
      // far side can belong to another bone, which leaves no way out to go on from.
      const { entry, exit } = track
      if (shot.depth > shot.distance && shot.depth > entry.distance + 0.05) {
        const on = trace(hide(mesh), aim(mesh, from, way), (exit?.distance ?? entry.distance + 0.06) + 0.01)
        if (on && Math.abs(on.entry.distance - shot.depth) < 0.2) mark(on)
      }
      count.value = wounds.list.length
    },
  })
  register({
    order: 11, // after the zombies move, and before a new one is first drawn
    onUpdate(dt) {
      for (const entry of state.zombies) {
        let patient = ward.get(entry)
        if (!patient) ward.set(entry, patient = admit(entry))
        if (entry.alive && !patient.alive) {
          patient.wounds.clear()
          patient.count.value = 0
        }
        patient.alive = entry.alive
        patient.wounds.update(dt, entry.alive)
      }
    },
    // The zombies own their materials, and dispose of them.
    dispose() {
      ward.clear()
      hides.clear()
    },
  })
}
