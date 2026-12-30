import * as THREE from 'three'
import { finishTile, type Finish, type Quality } from './finish.ts'

const base = {
  walnut: 0x875132, blued: 0x455160, brass: 0xd5a658,
  polymer: 0x262729, mud: 0x564330, grime: 0x473d2c,
}

function texture(side: number, bytes: Uint8Array<ArrayBuffer>) {
  const map = new THREE.DataTexture(bytes, side, side)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

/** One owner per finish. Share the material across parts. Three doesn't
 * dispose textures when disposing a material, so release both maps here. */
export function createMaterial(finish: Finish, quality: Quality = 'auto', seed?: number) {
  const tile = finishTile(finish, quality, seed)
  const map = texture(tile.side, tile.color)
  const relief = texture(tile.side, tile.surface)
  const metal = finish === 'blued' || finish === 'brass'
  const material = new THREE.MeshStandardMaterial({
    name: finish, color: base[finish], map,
    metalness: metal ? 1 : 0, metalnessMap: metal ? relief : null,
    roughness: 1, roughnessMap: relief, bumpMap: relief,
    bumpScale: metal ? 0.06 : finish === 'mud' ? 0.5 : 0.18,
    alphaTest: finish === 'grime' ? 0.48 : 0,
    polygonOffset: finish === 'grime', polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  material.addEventListener('dispose', () => { map.dispose(); relief.dispose() })
  return material
}

export const oiledWalnut = (quality?: Quality) => createMaterial('walnut', quality)
export const bluedSteel = (quality?: Quality) => createMaterial('blued', quality)
export const brass = (quality?: Quality) => createMaterial('brass', quality)
export const polymer = (quality?: Quality) => createMaterial('polymer', quality)
export const mud = (quality?: Quality) => createMaterial('mud', quality)
export const grime = (quality?: Quality) => createMaterial('grime', quality)

export function createPistolMaterials(quality: Quality = 'auto') {
  const kit = {
    steel: bluedSteel(quality), polymer: polymer(quality), brass: brass(quality),
    armour: new THREE.MeshStandardMaterial({ color: 0x1a1b1c, roughness: 0.55 }),
    copper: new THREE.MeshStandardMaterial({ color: 0x9a5a35, roughness: 0.35, metalness: 0.85 }),
    dark: new THREE.MeshBasicMaterial({ color: 0x050505 }),
    tritium: new THREE.MeshBasicMaterial({ color: 0x5fe07a }),
    lens: new THREE.MeshBasicMaterial({ color: 0xf1f4ff }),
  }
  const materials = Object.values(kit)
  for (const material of materials) material.fog = false
  return { ...kit, dispose() { for (const material of materials) material.dispose() } }
}

export type Kit = Omit<ReturnType<typeof createPistolMaterials>, 'dispose'>
