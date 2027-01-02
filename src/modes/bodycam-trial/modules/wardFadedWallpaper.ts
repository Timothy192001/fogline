import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { BAY, SIDE, supportsPaper, wallpaperMaps } from '../wardFadedWallpaper.ts'

function hang(wall: THREE.Mesh, anisotropy: number) {
  function texture(pixels: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace) {
    const map = new THREE.DataTexture(pixels, SIDE, SIDE)
    map.colorSpace = space
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = anisotropy
    map.needsUpdate = true
    return map
  }

  const { color, normal } = wallpaperMaps()
  const map = texture(color, THREE.SRGBColorSpace)
  const normalMap = texture(normal, THREE.NoColorSpace)
  const material = new THREE.MeshStandardMaterial({
    map, normalMap, roughness: 0.93, alphaTest: 0.5,
    // Flush to plaster, behind the stronger bias of impact and stain decals.
    polygonOffset: true, polygonOffsetFactor: -0.25, polygonOffsetUnits: -1,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }

  const { x, near, far, bottom, top } = BAY
  const geometry = new THREE.PlaneGeometry(near - far, top - bottom)
  const paper = new THREE.Mesh(geometry, material)
  paper.name = 'Ward faded wallpaper'
  paper.rotation.y = Math.PI / 2 // +U towards -Z, +V up
  paper.position.set(x, (top + bottom) / 2, (near + far) / 2)
  paper.receiveShadow = true
  paper.userData.bodycamNoCollide = true
  paper.raycast = () => {} // shots still strike the original plaster panel
  wall.add(paper)
  return () => {
    paper.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
    normalMap.dispose()
  }
}

export function registerBodycamModule({ scene, register, renderer, settings }: BodycamAPI) {
  let current: THREE.Mesh | undefined
  let detach: (() => void) | undefined
  register({
    onBeforeRender() {
      // The hall compiles asynchronously. Follow the receiver, including a
      // late wall or a replacement inside the same hall, never the blockout.
      const hall = scene.children.find(child => child.name === 'Asylum corridor')
      const wall = hall?.children.find((child): child is THREE.Mesh =>
        child.name === 'Asylum wall' && child instanceof THREE.Mesh)
      if (wall === current) return
      detach?.()
      detach = undefined
      current = wall
      if (!wall) return
      const { index, attributes: { position } } = wall.geometry
      if (!index || !position || position.itemSize !== 3 || !supportsPaper(position.array, index.array)) return
      detach = hang(wall, Math.min(settings.quality === 'low' ? 4 : 8, renderer.capabilities.getMaxAnisotropy()))
    },
    dispose() {
      detach?.()
      detach = current = undefined
    },
  })
}
