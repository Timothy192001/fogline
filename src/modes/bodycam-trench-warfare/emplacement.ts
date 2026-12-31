import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { gunMats } from '../../game/guns.ts'
import { keyName, resolveKeys } from '../../engine/keymap.ts'
import { MOUNT } from './loadout.ts'
import { TRENCH } from './layout.ts'
import type { TrenchContext } from './registry.ts'

/** A firing platform sunk into the step, with a timber ladder and iron pintle.
 * Coordinates are relative to the axis through the jacket, facing -X. */
export function emplacement(ctx: TrenchContext) {
  const root = new THREE.Group()
  root.name = 'Machine gun post'
  root.position.set(MOUNT.x, 0, MOUNT.z)
  ctx.scene.add(root)
  const mats = gunMats()
  const wood = mats.wood.clone()
  wood.color.setHex(0x91877b)
  wood.roughness = 0.85
  const plank = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z)
  const timbers = [], fittings = []
  for (const z of [-0.37, 0.37]) {
    timbers.push(plank(0.085, 1.18, 0.074, 0.53, TRENCH.stepHeight + 0.59, z))
    for (const y of [0.63, 1.02, 1.4, 1.57]) {
      fittings.push(new THREE.CylinderGeometry(0.017, 0.017, 0.02, 6).rotateZ(1.57).translate(0.592, y, z))
    }
  }
  for (const y of [0.63, 1.02, 1.4]) timbers.push(plank(0.09, 0.06, 0.74, 0.536, y, 0))
  for (let i = -3; i <= 3; i++) timbers.push(plank(0.44, 0.068, 0.129, 0.36, 1.56, i * 0.134))
  for (const [r, h, y] of [[0.06, 0.76, 2.37], [0.107, 0.04, 2.62], [0.072, 0.045, 2.73]]) {
    fittings.push(new THREE.CylinderGeometry(r, r, h, 14).translate(0, y, 0))
  }
  for (const z of [-0.048, 0.048]) fittings.push(plank(0.068, 0.12, 0.014, 0, 2.77, z))
  const platform = new THREE.Mesh(mergeGeometries(timbers), wood)
  const pintle = new THREE.Mesh(mergeGeometries(fittings), mats.worn)
  for (const g of [...timbers, ...fittings]) g.dispose()
  platform.castShadow = platform.receiveShadow = true
  root.add(platform, pintle)

  // Stencil on the step. No overlay or canvas-space reticle.
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const c = canvas.getContext('2d')!
  const keys = resolveKeys(ctx.settings.keys)
  const touch = matchMedia('(pointer: coarse)').matches
  c.fillStyle = '#302a20'
  c.fillRect(0, 0, 512, 128)
  c.fillStyle = '#cabc91'
  c.textAlign = 'center'
  c.font = 'bold 60px monospace'
  c.fillText('M.G.   №  3', 256, 61)
  c.font = 'bold 32px monospace'
  c.fillText(touch ? 'TOP LEFT  ↓  USE' : keyName(keys.use) + '  ·  TAKE / LEAVE', 256, 107)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.57, 0.143), new THREE.MeshStandardMaterial({ map, roughness: 0.89, emissiveMap: map, emissive: 0x66604c }))
  plate.position.set(0.594, 1.4, 0)
  plate.rotation.y = MOUNT.yaw
  root.add(plate)
  return {
    root,
    /** Follow the wearer's section along the repeating line (x offset, m). */
    place(offset: number) {
      root.position.x = MOUNT.x + offset
    },
    dispose() {
      root.removeFromParent()
      for (const mesh of [platform, pintle, plate]) mesh.geometry.dispose()
      wood.dispose()
      map.dispose()
      plate.material.dispose()
    },
  }
}
