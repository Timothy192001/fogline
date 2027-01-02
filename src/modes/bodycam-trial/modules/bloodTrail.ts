import * as THREE from 'three'
import { generator, type Vec } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { TRAIL, Wound, entryWound, trailBudget, type Drop } from '../bloodTrail.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { goreAmount } from '../spatter.ts'
import type { Capsule } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()

type Target = BodycamState['zombies'][number]
interface Bleeding { wound: Wound; bone: THREE.Object3D; at: THREE.Vector3 }

function build(quality: string) {
  const { drops, fading } = trailBudget(quality)
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  /** When it landed, its seed, and its number in the order they fell. */
  const drop = new THREE.InstancedBufferAttribute(new Float32Array(drops * 3), 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('drop', drop)
  const now = { value: 0 }, fallen = { value: 0 }
  const material = new THREE.MeshStandardMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  material.customProgramCacheKey = () => 'bodycam-blood-trail'
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { now, fallen })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 drop;
        uniform float now, fallen;
        varying vec2 vSpot;
        varying vec3 vDrop; // age, seed, how much is left of it`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSpot = position.xz;
        vDrop = vec3(now - drop.x, drop.y, 1.0 - smoothstep(${(drops - fading).toFixed(1)}, ${drops.toFixed(1)}, fallen - drop.z));`)
    // The same blood as on the walls: thin at the rim, nearly black where it
    // stands, wet at first and dull once dry.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', `#include <common>
        varying vec2 vSpot;
        varying vec3 vDrop;`)
      .replace('#include <map_fragment>', /* glsl */ `
        float a = atan(vSpot.y, vSpot.x), turn = 6.2832 * vDrop.y;
        // A scalloped rim, then a few specks thrown clear of it.
        float rim = 0.62 + 0.05 * sin(5.0 * a + turn) + 0.04 * sin(9.0 * a - 3.0 * turn) + 0.025 * sin(17.0 * a + 5.0 * turn);
        float r = length(vSpot) / rim;
        float depth = sqrt(max(0.0, 1.0 - r * r));
        for (int i = 0; i < 4; i++) {
          float f = turn * 7.0 + float(i) * 2.4;
          vec2 speck = (0.76 + 0.12 * sin(3.1 * f)) * vec2(cos(f), sin(f));
          float s = distance(vSpot, speck) / (0.05 + 0.04 * fract(1.7 * f));
          depth = max(depth, 0.6 * sqrt(max(0.0, 1.0 - s * s)));
        }
        float dry = smoothstep(12.0, 75.0, vDrop.x);
        diffuseColor.rgb = mix(vec3(0.092, 0.0055, 0.004), vec3(0.021, 0.0012, 0.001), smoothstep(0.12, 0.8, depth));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.95, 0.9), dry);
        diffuseColor.a = smoothstep(0.03, 0.4, depth) * 0.96 * vDrop.z;
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.16, 0.62, dry);')
  }
  // Drawn from the start, if only as nothing, so no shot waits for a shader.
  const mesh = new THREE.InstancedMesh(geometry, material, drops)
  mesh.name = 'Blood trail'
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceMatrix.array.fill(0)
  mesh.receiveShadow = true
  mesh.frustumCulled = false // it is strung out down the hall
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  return { mesh, geometry, material, drop, now, fallen }
}

export function registerBodycamModule({ scene, camera, settings, state, register }: BodycamAPI): void {
  const random = generator(5081)
  const skeletons = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D>>()
  const bleeding = new Map<Target, Bleeding[]>()
  const slot = new THREE.Object3D()
  let kit: ReturnType<typeof build> | undefined
  let falling: (Drop & { due: number; floor: number })[] = []

  function bonesOf(root: THREE.Object3D) {
    let bones = skeletons.get(root)
    if (!bones) {
      const found = bones = new Map<string, THREE.Object3D>()
      root.traverse(o => { if ((o as THREE.Bone).isBone) found.set(o.name, o) })
      skeletons.set(root, bones)
    }
    return bones
  }

  /** The same capsules the pistol is tested against, each with its bone. */
  function parts({ root }: Target) {
    const bones = bonesOf(root)
    root.updateWorldMatrix(true, true)
    return BODY.flatMap(([from, to, radius, part]) => {
      const bone = bones.get(from), end = bones.get(to)
      if (!bone || !end) return []
      bone.getWorldPosition(v)
      end.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
      const capsule: Capsule = { a: v.toArray(), b: w.toArray(), radius, part }
      return [{ bone, capsule }]
    })
  }

  function land(drop: Drop & { floor: number }) {
    const { mesh, drop: look, now, fallen } = kit!
    const i = fallen.value % mesh.count
    slot.position.set(drop.x, drop.floor + 0.002, drop.z)
    slot.rotation.y = drop.heading
    // The rim stops short of the square, which leaves room for the specks.
    slot.scale.set(drop.width / 1.24, 1, drop.length / 1.24)
    slot.updateMatrix()
    mesh.setMatrixAt(i, slot.matrix)
    look.setXYZ(i, now.value, drop.seed, fallen.value++)
    mesh.instanceMatrix.needsUpdate = look.needsUpdate = true
  }

  register({
    order: 6, // before the zombies answer the shot, while this one's target still stands
    onInit() {
      kit = build(settings.quality)
      scene.add(kit.mesh)
    },
    onShot() {
      if (!goreAmount(settings.gore)) return
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray() as unknown as Vec
      const way = camera.getWorldDirection(v).toArray() as unknown as Vec
      let best: { target: Target; bone: THREE.Object3D; capsule: Capsule; distance: number } | undefined
      for (const target of state.zombies) {
        if (!target.alive) continue
        const body = parts(target), hit = entryWound(from, way, body.map(p => p.capsule))
        if (hit && (!best || hit.distance < best.distance)) best = { target, ...body[hit.index], distance: hit.distance }
      }
      if (!best) return
      const { target, bone, capsule, distance } = best
      const at = bone.worldToLocal(new THREE.Vector3(...from).addScaledVector(v.set(...way), distance))
      const wounds = bleeding.get(target) ?? []
      wounds.push({ wound: new Wound(capsule.part, random), bone, at })
      bleeding.set(target, wounds.slice(-TRAIL.wounds))
    },
    onUpdate(dt) {
      if (!kit) return
      kit.now.value = state.time
      const gore = goreAmount(settings.gore)
      for (const [target, wounds] of bleeding) {
        // The dead lie in what they have. The next one to use this body is whole.
        if (!target.alive) {
          bleeding.delete(target)
          continue
        }
        const floor = target.root.position.y
        target.root.updateWorldMatrix(true, true)
        for (const { wound, bone, at } of wounds) {
          const from = bone.localToWorld(v.copy(at)).toArray() as unknown as Vec
          for (const drop of wound.bleed(dt, from, floor, gore)) falling.push({ ...drop, floor, due: state.time + drop.delay })
        }
      }
      if (!falling.length) return
      falling = falling.filter(drop => {
        if (drop.due > state.time) return true
        land(drop)
        return false
      })
    },
    dispose() {
      falling = []
      bleeding.clear()
      if (!kit) return
      kit.mesh.removeFromParent()
      kit.mesh.dispose()
      kit.geometry.dispose()
      kit.material.dispose()
      kit = undefined
    },
  })
}
