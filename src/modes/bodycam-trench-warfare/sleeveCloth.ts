// The rifleman's own sleeves. The shared viewmodel sleeve is cut for the
// Trial's dark jacket, with close, deep ripples; under bright daylight those
// read as a stack of rings, like a hose. Here the same tube is laid with
// broader, shallower gathers, so the forearm reads as loose wool serge.
import * as THREE from 'three'
import { layoutSleeve, sleeveGrain, sleeveIndex, SLEEVE_VERTICES, type SleeveCloth } from '../bodycam-trial/armSleeve.ts'
import type { Kit, Sleeve } from '../bodycam-trial/weaponModel.ts'

/** Broader spacing (about a third of the ripple rate) and a little over half the depth. */
export const TRENCH_SERGE: SleeveCloth = { ripple: 0.34, depth: 0.55 }

export function buildTrenchSleeve(kit: Kit): Sleeve {
  const geometry = new THREE.BufferGeometry()
  const moving = (size: number) =>
    new THREE.BufferAttribute(new Float32Array(SLEEVE_VERTICES * size), size).setUsage(THREE.DynamicDrawUsage)
  const position = moving(3), normal = moving(3), fold = moving(1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('fold', fold)
  geometry.setAttribute('grain', new THREE.BufferAttribute(sleeveGrain(), 3))
  geometry.setIndex(new THREE.BufferAttribute(sleeveIndex(), 1))
  const mesh = new THREE.Mesh(geometry, kit.sleeve)
  mesh.name = 'sleeve'
  mesh.frustumCulled = false
  return {
    mesh,
    lay(wrist, elbow) {
      layoutSleeve(wrist, elbow, position.array as Float32Array, normal.array as Float32Array, fold.array as Float32Array, TRENCH_SERGE)
      position.needsUpdate = normal.needsUpdate = fold.needsUpdate = true
    },
  }
}
