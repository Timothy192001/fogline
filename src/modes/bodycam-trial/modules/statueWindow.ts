import * as THREE from 'three'
import { followFigure, size, windowFinish, windowMesh } from '../statueWindow.ts'
import type { BodycamAPI } from '../registry.ts'

export function registerBodycamModule({ scene, register }: Pick<BodycamAPI, 'scene' | 'register'>) {
  let tile: THREE.DataTexture | undefined
  const sync = followFigure<THREE.Object3D>((hall, bay, z) => {
    if (!tile) {
      tile = new THREE.DataTexture(windowFinish(), size, size)
      tile.colorSpace = THREE.SRGBColorSpace
      tile.magFilter = THREE.LinearFilter
      tile.minFilter = THREE.LinearMipmapLinearFilter
      tile.generateMipmaps = true
      tile.anisotropy = 4
      tile.needsUpdate = true
    }
    const data = windowMesh(bay)
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'color', 'uv'] as const) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], name === 'uv' ? 2 : 3))
    }
    geometry.setIndex(data.index)
    geometry.computeVertexNormals()
    // Opaque soot behind the glazing. Only incident light reveals the
    // leading, with the carving casting directly onto it.
    const material = new THREE.MeshLambertMaterial({ map: tile, vertexColors: true })
    const panel = new THREE.Mesh(geometry, material)
    panel.name = 'Leaded window'
    panel.receiveShadow = true
    panel.position.set(bay.wall, 0, z)
    panel.rotation.y = -Math.PI / 2
    panel.updateMatrix()
    panel.matrixAutoUpdate = false
    hall.add(panel)
    return () => {
      panel.removeFromParent()
      geometry.dispose()
      material.dispose()
    }
  })
  register({
    order: 1, // after stoneFigure
    onUpdate() { sync(scene.children) },
    dispose() {
      sync([])
      tile?.dispose()
      tile = undefined
    },
  })
}
