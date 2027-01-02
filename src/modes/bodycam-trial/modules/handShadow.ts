import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { HAND_SHADOW, carry, heldOut } from '../handShadow.ts'
import type { BodycamAPI } from '../registry.ts'
import { VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './singlePistol.ts'

/** The pieces of the hold that move on their own. Fingers go with their hand. */
const PARTS = new Set(['Pistol', 'Slide', 'Seated magazine', 'Right glove', 'Left glove'])

/** Drawn into the chest light's shadow map and nowhere else. */
interface Caster { part: THREE.Object3D; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> }

/** One shape per moving part, however many the drawn one is made of. */
function shapes(grip: THREE.Object3D): Map<THREE.Object3D, THREE.BufferGeometry> {
  const pieces = new Map<THREE.Object3D, THREE.BufferGeometry[]>()
  grip.updateWorldMatrix(true, true)
  ;(function gather(object: THREE.Object3D, part: THREE.Object3D) {
    if (!object.visible) return
    if (PARTS.has(object.name)) part = object
    const { isMesh, geometry, material, matrixWorld } = object as THREE.Mesh
    // Glows and flames shade nothing, and rounds and rivets are lost in the hand.
    if (isMesh && !(material as THREE.Material).transparent) {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere()
      if (geometry.boundingSphere!.radius >= HAND_SHADOW.smallest) {
        const bare = new THREE.BufferGeometry().setAttribute('position', geometry.attributes.position.clone())
        bare.setIndex(geometry.index)
        bare.applyMatrix4(part.matrixWorld.clone().invert().multiply(matrixWorld))
        pieces.set(part, [...pieces.get(part) ?? [], bare.index ? bare.toNonIndexed() : bare])
      }
    }
    for (const child of object.children) gather(child, part)
  })(grip, grip)
  return new Map([...pieces].map(([part, list]) => [part, mergeGeometries(list)]))
}

/** Lets the pistol and hands block the chest light, so their shadow rides the
 * walls, the haze and whatever is coming down the hall. */
export function registerBodycamModule({ camera, scene, state, register }: Pick<BodycamAPI, 'camera' | 'scene' | 'state' | 'register'>): void {
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  const casters: Caster[] = []
  let lamp: THREE.Camera | undefined
  let step: ReturnType<typeof heldOut> = [0, 0, 0]

  function build(grip: THREE.Object3D) {
    for (const [part, geometry] of shapes(grip)) {
      const mesh = new THREE.Mesh(geometry, unseen)
      mesh.name = 'Hand shadow'
      mesh.castShadow = true
      mesh.frustumCulled = false // it shades from somewhere other than where it hangs
      // Empty for the picture and for every other lamp. The muzzle flash starts
      // inside the pistol, and the partner would light hands with no body.
      geometry.setDrawRange(0, 0)
      mesh.onBeforeShadow = (_renderer, _object, _camera, from) => {
        if (from !== lamp) return
        carry(mesh.modelViewMatrix.elements, from.matrixWorldInverse.elements, step)
        geometry.setDrawRange(0, Infinity)
      }
      mesh.onAfterShadow = () => geometry.setDrawRange(0, 0)
      part.add(mesh)
      casters.push({ part, mesh })
    }
  }

  register({
    order: 45, // after the lighting and the close beam have aimed the lamp
    onBeforeRender() {
      const beam = state.lights.find(l => l.name === 'Body flashlight' && l.parent === scene) as THREE.SpotLight | undefined
      lamp = beam?.shadow.camera
      if (!lamp) return
      if (!casters.length) {
        const grip = camera.children.find(o => o.name === VIEWMODEL_ROOT)?.getObjectByName(VIEWMODEL_GRIP)
        if (grip) build(grip)
      }
      step = heldOut(camera.fov, camera.matrixWorld.elements)
    },
    dispose() {
      for (const { part, mesh } of casters) {
        part.remove(mesh)
        mesh.geometry.dispose()
      }
      casters.length = 0
      unseen.dispose()
    },
  })
}
