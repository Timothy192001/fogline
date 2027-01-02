import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildFloorSlats, gratePosition, tileSize, wornTimber } from '../statueFloorSlats.ts'
import { followFigure } from '../statueWaitingChair.ts'

function mount(hall: THREE.Object3D, figure: THREE.Object3D) {
  const at = gratePosition(figure.position)
  if (!at || !hall.getObjectByName('Asylum floor')?.visible) return

  const data = buildFloorSlats()
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'color', 'uv'] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], name === 'uv' ? 2 : 3))
  }
  geometry.setIndex(data.index)
  const map = new THREE.DataTexture(wornTimber(), tileSize, tileSize)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true

  // Matte even at grazing angles. Draw over the wet slab, keeping its
  // depth for the contact pass that projects boots directly onto y=0.
  const material = new THREE.MeshLambertMaterial({
    map, vertexColors: true, bumpMap: map, bumpScale: 0.003, depthWrite: false,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const grate = new THREE.Mesh(geometry, material)
  grate.name = 'Statue floor slats'
  grate.position.set(at.x, 0, at.z)
  grate.updateMatrix()
  grate.matrixAutoUpdate = false
  grate.renderOrder = 1
  grate.receiveShadow = true
  grate.userData.bodycamNoCollide = true
  grate.raycast = () => {}
  hall.add(grate)
  return () => {
    grate.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followFigure<THREE.Object3D>(mount)
  register({
    order: 2,
    onUpdate() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
