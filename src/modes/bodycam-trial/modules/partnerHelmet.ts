import * as THREE from 'three'
import { fits, helmetSolid } from '../partnerHelmet.ts'
import type { BodycamAPI } from '../registry.ts'

function build() {
  const { positions, colors, indices } = helmetSolid()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Partner helmet'
  mesh.receiveShadow = true
  mesh.userData.bodycamNoCollide = true // sight lines and bullets treat the partner as before
  return mesh
}

export function registerBodycamModule({ scene, register }: BodycamAPI): void {
  let wearer: THREE.Object3D | undefined
  let helmet: ReturnType<typeof build> | undefined

  function takeOff() {
    helmet?.removeFromParent()
    helmet?.geometry.dispose()
    helmet?.material.dispose()
    helmet = undefined
  }

  register({
    order: 16, // the partner joins at 15, once their model has loaded
    onUpdate() {
      const partner = scene.children.find(child => child.name === 'Flashlight partner')
      if (partner === wearer) return
      takeOff()
      wearer = partner
      const head = partner?.getObjectByName('Head')
      if (!partner || !head || !fits(head.position.length())) return
      helmet = build()
      // The simpler bodies cast no shadow, and a lone helmet's would float.
      partner.traverseVisible(o => { if (o instanceof THREE.SkinnedMesh && o.castShadow) helmet!.castShadow = true })
      head.add(helmet)
    },
    dispose() {
      takeOff()
      wearer = undefined
    },
  })
}
