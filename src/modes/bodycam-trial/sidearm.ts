import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** The partner's pistol, with a light under the barrel. Metres, muzzle along
 * +Z like the character models, origin on the bore above the grip. */
export const MUZZLE = 0.155
export const LAMP = { y: -0.034, z: 0.118 } as const

function flare() {
  const side = 48, pixels = new Uint8Array(side * side * 4)
  for (let i = 0; i < side * side; i++) {
    const x = ((i % side) + 0.5) / side * 2 - 1, y = (Math.floor(i / side) + 0.5) / side * 2 - 1
    const r = Math.hypot(x, y), a = Math.atan2(y, x)
    // Hot gas leaves in uneven tongues.
    const reach = 0.5 + 0.26 * Math.cos(5 * a) + 0.16 * Math.cos(3 * a + 1)
    const glow = Math.max(0, 1 - r / reach) ** 1.4 + 0.5 * Math.max(0, 1 - r) ** 3
    pixels.set([255, 214, 150, 255 * Math.min(1, glow)], i * 4)
  }
  const texture = new THREE.DataTexture(pixels, side, side)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function makeSidearm() {
  const root = new THREE.Group()
  root.name = 'Partner pistol'
  const parts: THREE.BufferGeometry[] = []
  const box = (y: number, z: number, w: number, h: number, d: number, tilt = 0) => {
    parts.push(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(0, y, z))
  }
  box(-0.02, 0.055, 0.026, 0.016, 0.15) // frame
  box(-0.066, -0.022, 0.028, 0.095, 0.044, 0.19) // grip
  box(-0.048, 0.038, 0.008, 0.005, 0.045) // guard
  box(-0.037, 0.06, 0.008, 0.026, 0.005)
  parts.push(new THREE.CylinderGeometry(0.0125, 0.0105, 0.05, 12).rotateX(Math.PI / 2).translate(0, LAMP.y, LAMP.z - 0.027))
  const polymer = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, metalness: 0.1, roughness: 0.62 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x30353a, metalness: 0.7, roughness: 0.38 })
  const lit = new THREE.MeshBasicMaterial({ color: 0xfff5d7 })
  const frame = new THREE.Mesh(mergeGeometries(parts), polymer)
  parts.forEach(g => g.dispose())
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.027, 0.185).translate(0, 0.002, MUZZLE - 0.0925), steel)
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 12), lit)
  lens.position.set(0, LAMP.y, LAMP.z)

  // Crossed cards, so the flash has a shape from the side as well as head on.
  const texture = flare()
  const gas = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
  const card = new THREE.PlaneGeometry(0.3, 0.3)
  const flash = new THREE.Group()
  for (const [x, y] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) {
    const mesh = new THREE.Mesh(card, gas)
    mesh.rotation.set(x, y, 0)
    flash.add(mesh)
  }
  flash.position.z = MUZZLE + 0.05
  flash.visible = false
  root.add(frame, slide, lens, flash)

  return {
    root,
    /** `kick` 1 at the shot, falling to 0. `heat` is the flash, 0 to 1. */
    pose(kick: number, heat: number) {
      slide.position.z = -0.034 * Math.max(0, 3 * kick - 2)
      if (heat > 0 && !flash.visible) flash.rotation.z = Math.random() * 2 * Math.PI
      flash.visible = heat > 0
      flash.scale.setScalar(0.65 + 0.35 * heat)
      gas.color.setScalar(3 * heat)
    },
    dispose() {
      root.removeFromParent()
      for (const mesh of [frame, slide, lens]) mesh.geometry.dispose()
      card.dispose()
      for (const material of [polymer, steel, lit, gas]) material.dispose()
      texture.dispose()
    },
  }
}
