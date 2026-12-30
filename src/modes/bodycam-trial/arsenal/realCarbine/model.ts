import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Dimensions below are millimetres. Bake each rigid assembly in metres about
// its working pivot. The bore runs down -Z, 37 mm above the web of the grip.
const steel = 0x414449, edge = 0x63676a, oxide = 0x292c30, shadow = 0x0e1011
const grip = 0x252622, rubber = 0x151715, alloy = 0x373a3d
const half = Math.PI / 2

class Parts {
  private readonly parts: THREE.BufferGeometry[] = []

  add(g: THREE.BufferGeometry, tint: number, x: number, y: number, z: number) {
    const geo = g.index ? g.toNonIndexed() : g
    if (geo !== g) g.dispose()
    const rgb = new THREE.Color(tint), normal = geo.attributes.normal
    const colors = new Float32Array(normal.count * 3)
    for (let i = 0; i < normal.count; i++) {
      // Worn chamfers and a darker underside, baked once for all lighting tiers.
      const ny = normal.getY(i)
      const gain = .92 + ny * .24 + .4 * Math.abs(ny) * (1 - ny * ny)
      colors[i * 3] = rgb.r * gain
      colors[i * 3 + 1] = rgb.g * gain
      colors[i * 3 + 2] = rgb.b * gain
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.parts.push(geo.translate(x, y, z))
  }

  box(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, pitch = 0) {
    const geo = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d)
    this.add(geo.rotateX(pitch), tint, x, y, z)
  }

  pin(tint: number, x: number, y: number, z: number, radius: number, length: number, sides = 12) {
    this.add(new THREE.CylinderGeometry(radius, radius, length, sides).rotateZ(half), tint, x, y, z)
  }

  tube(tint: number, z: number, radius: number, length: number, y = 37) {
    this.add(new THREE.CylinderGeometry(radius, radius, length, 16).rotateX(half), tint, 0, y, z)
  }

  mesh(name: string, mat: THREE.Material) {
    const g = mergeGeometries(this.parts).scale(.001, .001, .001)
    for (const part of this.parts) part.dispose()
    const mesh = new THREE.Mesh(g, mat)
    mesh.name = name
    return mesh
  }
}

function foreEnd(p: Parts) {
  // Barrel visible through the long openings between the webs.
  p.tube(oxide, -348, 11, 300)
  p.tube(steel, -441, 14, 17)
  p.tube(edge, -470, 12, 6)
  p.tube(alloy, -495, 15, 44)
  p.tube(oxide, -515, 16, 6)
  p.tube(shadow, -518, 9, 1)
  for (let j = 0; j < 3; j++) p.box(shadow, 0, 51.6, -483 - j * 10, 8, 1, 5)
  p.box(steel, 0, 55, -324, 38, 14, 219, 5)
  p.box(alloy, 0, 16, -324, 39, 15, 219, 5)
  for (const s of [-1, 1]) {
    p.box(oxide, 20 * s, 36, -324, 6, 9, 218, 2)
    for (let j = 0; j < 7; j++) {
      const z = -221 - j * 34
      p.box(alloy, 18.5 * s, 36, z, 7, 33, 10, 2.4, j === 6 ? 0 : -.085)
      p.pin(shadow, 23 * s, 36, z, 3.3, 1, 8)
      p.pin(edge, 23.4 * s, 36, z, 1.65, .8, 6)
    }
    p.box(grip, s * 16, 13, -299, 10, 19, 95, 4)
    for (let i = 0; i < 10; i++) p.box(rubber, s * 21, 13, -260 - i * 9, 2, 12, 4)
  }
  p.box(grip, 0, 3, -251, 32, 23, 14, 4, -.24)
  // Dovetail rail, separate transverse teeth with sloped shoulders.
  p.box(oxide, 0, 62.5, -197, 17, 5, 470)
  const profile = new THREE.Shape()
  profile.moveTo(-8, 64)
  for (const [x, y] of [[-11, 67], [-9, 69], [9, 69], [11, 67], [8, 64]]) profile.lineTo(x, y)
  for (let i = 0; i < 46; i++) {
    p.add(new THREE.ExtrudeGeometry(profile, { depth: 5.7, bevelEnabled: false }), i % 7 ? steel : 0x4b4d50, 0, 0, 30 - 10.2 * i)
  }
}

function foldedSight(p: Parts, z: number, dir: number) {
  p.box(oxide, 0, 69, z, 31, 10, 24, 2)
  p.pin(steel, 0, 76, z, 6, 33)
  for (const side of [-1, 1]) {
    p.pin(edge, 17 * side, 76, z, 4, 2)
    p.pin(shadow, 18 * side, 76, z, 2.2, 1, 6)
    p.box(alloy, 9 * side, 76, z + 16 * dir, 5, 9, 35, 2)
    p.box(steel, 9 * side, 79, z + 31 * dir, 5, 10, 11, 2)
  }
  if (dir < 0) p.add(new THREE.TorusGeometry(6, 2, 6, 12).rotateX(half), edge, 0, 76, z - 28)
  else p.box(edge, 0, 76, z + 29, 3, 5, 12)
}

function receiver(p: Parts) {
  // Recessed bolt channel, bridge above and sill below the open right port.
  p.box(oxide, -3, 35, -84, 36, 48, 263, 7)
  p.box(alloy, 0, 54, -84, 44, 16, 263, 5)
  p.box(steel, 0, 18, -84, 45, 21, 263, 4)
  p.box(steel, 18, 37, 13, 9, 22, 66, 2)
  p.box(steel, 18, 37, -163, 9, 22, 104, 2)
  p.box(shadow, 15, 37, -65, 2, 18, 92)
  p.box(oxide, 24, 34, -17, 10, 25, 14, 3, -.29)
  p.box(shadow, -21, 41, -124, 1.5, 11, 122)
  p.box(alloy, -21, 31, -127, 4, 6, 144, 1)
  p.box(oxide, 0, 5, -63, 40, 23, 184, 3)
  p.box(alloy, 0, -12, -110, 41, 35, 79, 4, .11)
  p.box(oxide, 0, -30, -112, 45, 10, 83, 2, .11)
  p.box(grip, 0, -49, 13, 32, 112, 43, 8, -.28)
  p.box(rubber, 0, -101, 28, 35, 10, 46, 3, -.28)
  for (let i = 0; i < 7; i++) p.box(rubber, 0, -32 - 9 * i, 9 + 2.5 * i, 33, 3, 39, 0, -.28)
  p.box(oxide, 0, -39, -39, 14, 6, 61, 2, .065)
  p.box(oxide, 0, -25, -68, 14, 28, 6, 2, .23)
  for (const z of [19, -45, -157, -198]) {
    p.pin(edge, 0, 16, z, 4.3, 46)
    p.pin(shadow, 0, 16, z, 2.6, 46.7, 6)
  }
  p.pin(oxide, -21, 4, -9, 8, 7)
  p.box(steel, -25, 2, 1, 5, 7, 26, 2, .23)
  for (let i = 0; i < 4; i++) p.box(oxide, -28, 1, 2 + i * 3, 1, 5, 1)
}

function stock(p: Parts) {
  p.box(oxide, 0, 30, 50, 43, 57, 14, 5)
  p.tube(steel, 97, 14, 92)
  p.tube(oxide, 64, 17, 12)
  p.box(grip, 0, 38, 132, 39, 40, 80, 10)
  p.box(alloy, 0, 2, 116, 15, 12, 115, 3, .38)
  p.box(grip, 0, 3, 164, 34, 107, 19, 5, -.059)
  p.box(rubber, 0, 3, 176, 36, 110, 10, 4, -.059)
  for (let i = 0; i < 7; i++) p.box(oxide, 0, 41, 102 + i * 9, 40, 12, 2)
}

export function carbineModel(metal: THREE.Material) {
  const gun = new THREE.Group()
  gun.name = 'Compact carbine'
  gun.rotation.order = 'YXZ'
  const p = new Parts()
  receiver(p)
  foreEnd(p)
  stock(p)
  foldedSight(p, 21, -1)
  foldedSight(p, -414, 1)
  gun.add(p.mesh('Anodized receiver and furniture', metal))

  const carrier = new Parts()
  carrier.box(edge, 18, 37, -65, 5, 17, 88, 2)
  carrier.box(oxide, 20.5, 37, -97, 1, 14, 3)
  carrier.box(shadow, 20.5, 37, -69, 1, 4, 37)
  const bolt = carrier.mesh('Bolt', metal)
  const lug = new Parts()
  lug.pin(steel, -32, 41, -172, 4.6, 24)
  lug.box(oxide, -45, 41, -172, 13, 15, 31, 4)
  for (let i = 0; i < 5; i++) lug.box(edge, -51.5, 41, -182 + i * 5, 1, 10, 1.6)
  const handle = lug.mesh('Charging handle', metal)
  const button = new Parts()
  button.pin(steel, 0, 0, 0, 5.8, 51)
  button.box(alloy, -26, 0, -6, 5, 11, 23, 2)
  const release = button.mesh('Magazine catch', metal)
  release.position.set(0, .001, -.075)
  const blade = new Parts()
  blade.box(steel, 0, -11, 0, 7, 23, 6, 2, -.23)
  blade.box(steel, 0, -23, 1, 7, 9, 6, 2, .47)
  const trigger = blade.mesh('Trigger', metal)
  trigger.position.set(0, -.005, -.04)

  const body = new Parts()
  body.box(steel, 0, -58, 0, 31, 122, 65, 4)
  body.box(oxide, 0, -117, 0, 35, 12, 70, 3)
  body.box(alloy, 0, -124, 0, 32, 4, 67, 1)
  for (const z of [-22, -8, 9, 22]) {
    body.box(oxide, 0, -73, z, 32, 68, 7)
    body.box(alloy, 0, -72, z + 3, 33, 62, 2)
  }
  for (const x of [-12, 12]) body.box(oxide, x, 3, 0, 7, 8, 62, 2)
  const mag = body.mesh('Magazine', metal)
  const round = new Parts()
  round.tube(0xb18b52, 7, 5, 38, 5)
  round.add(new THREE.CylinderGeometry(1, 4, 15, 10).rotateX(-half), 0x965833, 0, 5, -19)
  const cartridge = round.mesh('Top cartridge', metal)
  mag.add(cartridge)
  const muzzle = new THREE.Group(), port = new THREE.Group()
  muzzle.name = 'muzzle'
  muzzle.position.set(0, .037, -.519)
  port.name = 'ejectPort'
  port.position.set(.024, .037, -.072)
  gun.add(muzzle, port, bolt, handle, trigger, release, mag)
  return { gun, muzzle, port, bolt, handle, trigger, release, mag, cartridge }
}
