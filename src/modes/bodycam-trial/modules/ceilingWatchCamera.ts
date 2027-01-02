import * as THREE from 'three'
import type { Sheet } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { enamel, watchSheets } from '../ceilingWatchCamera.ts'
import type { BodycamAPI } from '../registry.ts'
import { followWard } from '../wardWarningLamp.ts'

function part(sheet: Sheet, material: THREE.MeshStandardMaterial) {
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  geometry.setIndex(sheet.index)
  // Use the hall's close-range exposure rolloff as the beam sweeps up.
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

function mount(hall: THREE.Object3D) {
  const side = 128
  const paint = new THREE.DataTexture(enamel(side), side, side)
  paint.colorSpace = THREE.SRGBColorSpace
  paint.wrapS = paint.wrapT = THREE.RepeatWrapping
  paint.repeat.setScalar(1 / 0.16)
  paint.offset.setScalar(0.5)
  paint.magFilter = THREE.LinearFilter
  paint.minFilter = THREE.LinearMipmapLinearFilter
  paint.generateMipmaps = true
  paint.needsUpdate = true

  const { housing, lens } = watchSheets()
  const shell = part(housing, new THREE.MeshStandardMaterial({
    map: paint, vertexColors: true, roughness: 0.81, metalness: 0.14,
  }))
  shell.castShadow = true
  // Dust on the flat protective window broadens the return. A polished
  // pane reads like a lit indicator when seen straight down the axis.
  const glass = part(lens, new THREE.MeshStandardMaterial({
    color: 0x030609, roughness: 0.53, metalness: 0.96,
  }))
  const group = new THREE.Group()
  group.name = 'Ceiling watch camera'
  group.userData.bodycamNoCollide = true
  group.add(shell, glass)
  hall.add(group)
  return () => {
    group.removeFromParent()
    for (const mesh of [shell, glass]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    paint.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followWard(mount)
  register({
    onBeforeRender() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
