import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Kit } from '../../weaponModel.ts'

const blue = 0x373b40, parker = 0x484a4c, edge = 0x797970, worn = 0x9a9688
const shadow = 0x0e1013, rubber = 0x212121, resin = 0x39332d, brass = 0xdfa853

// Model in mm, convert to metres as each rigid assembly is baked. Project
// grain along the bore so separate pieces of hardware have consistent wear.
function batch(material: THREE.Material) {
  const parts: THREE.BufferGeometry[] = []
  function add(g: THREE.BufferGeometry, tint: number, x: number, y: number, z: number) {
    g.translate(x, y, z)
    const { position: p, uv } = g.attributes
    const c = new THREE.Color(tint)
    const colors = new THREE.BufferAttribute(new Float32Array(3 * p.count), 3)
    for (let i = 0; i < p.count; i++) {
      uv.setXY(i, (p.getZ(i) + p.getX(i) * 0.2) / 130, (p.getY(i) + p.getX(i)) / 90)
      colors.setXYZ(i, c.r, c.g, c.b)
    }
    g.setAttribute('color', colors)
    parts.push(g.index ? g.toNonIndexed() : g)
    if (g.index) g.dispose()
  }
  function block(c: number, x: number, y: number, z: number, w: number, h: number, d: number,
    bevel = 0, pitch = 0, roll = 0) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d)
    add(g.rotateX(pitch).rotateZ(roll), c, x, y, z)
  }
  function tube(c: number, x: number, y: number, z: number, r: number, length: number,
    axis: 'x' | 'y' | 'z' = 'z', sides = 20) {
    const g = new THREE.CylinderGeometry(r, r, length, sides)
    if (axis === 'z') g.rotateX(Math.PI / 2)
    if (axis === 'x') g.rotateZ(Math.PI / 2)
    add(g, c, x, y, z)
  }
  function finish(name: string) {
    const geometry = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    const mesh = new THREE.Mesh(geometry.scale(0.001, 0.001, 0.001), material)
    mesh.name = name
    return mesh
  }
  return { add, block, tube, finish }
}

function front(b: ReturnType<typeof batch>) {
  const { block, tube } = b
  tube(blue, 0, 0, -332, 11.5, 376)
  tube(edge, 0, 0, -520, 11.6, 1)
  tube(shadow, 0, 0, -521, 9.5, 1)
  tube(blue, 0, -26, -313, 11.9, 332)
  tube(parker, 0, -26, -477, 13, 21)
  for (let i = 0; i < 5; i++) tube(rubber, 0, -26, -484 + i * 3, 13.3, 1)
  for (const z of [-449, -165]) {
    tube(parker, 0, 0, z, 14.5, 12)
    tube(parker, 0, -26, z, 14, 12)
    block(parker, 0, -13, z, 25, 26, 12, 2)
    tube(edge, 0, -13, z, 3, 27, 'x', 8)
  }
  // Rolled, punched shield. Slots open onto the darker barrel below.
  function arc(a: number, sweep: number, z: number, length: number, segments: number) {
    const g = new THREE.CylinderGeometry(15, 15, length, segments, 1, true, a, sweep)
    b.add(g.rotateX(-Math.PI / 2), parker, 0, 0, z)
  }
  for (let i = 0; i < 12; i++) arc(-1.7, 3.4, -173 - i * 24, 7, 18)
  for (let i = -2; i <= 2; i++) arc(i * 0.76 - 0.18, 0.36, -305, 261, 3)
  for (const side of [-1, 1]) {
    block(blue, side * 14.4, -3, -305, 2.4, 5, 270, 1)
    block(edge, side * 14.7, -1, -305, 1.2, 0.6, 267)
  }
  block(blue, 0, 13, -494, 7, 6, 32, 2, 0.11)
  tube(worn, 0, 17, -501, 2, 4, 'y')
  b.add(new THREE.SphereGeometry(3.2, 12, 8), 0xffbc53, 0, 20, -501)
}

function receiver(kit: Kit) {
  const b = batch(kit.steel)
  const { block, tube } = b
  front(b)
  // Machined shoulders around the breech and a recessed ejection window.
  block(blue, 0, 9, -67, 37, 17, 178, 7)
  block(blue, -5, -11, -67, 27, 41, 178, 5)
  block(blue, 12, -11, -4, 13, 40, 52, 4)
  block(blue, 12, -11, -135, 13, 40, 42, 4)
  block(shadow, 9, -7, -72, 3, 24, 91)
  block(parker, 15, -24, -73, 7, 15, 94, 2)
  block(rubber, 0, 17, -72, 12, 2, 148, 1)
  for (const x of [-5, -2, 2, 5]) block(parker, x, 18, -72, 0.8, 0.7, 146)
  for (const z of [-128, -34, -15]) {
    tube(edge, 0, 18, z, 3.4, 1.5, 'y', 12)
    tube(shadow, 0, 19, z, 1.8, 1, 'y', 6)
  }
  // Tang safety with serrated thumb pad and a small red enamel inset.
  block(shadow, 0, 17, 6, 15, 4, 27, 2)
  block(parker, 0, 20, 11, 13, 5, 16, 2)
  for (let z = 6; z <= 17; z += 3) block(edge, 0, 23, z, 12, 1.3, 1.2)
  tube(0xae3022, 0, 19, -3, 2.3, 1, 'y')
  // Underside well, guide lips and spring-loaded carrier.
  block(shadow, 0, -32, -108, 27, 2, 88)
  block(parker, 0, -33, -87, 18, 2, 47, 1)
  for (const side of [-1, 1]) {
    block(blue, side * 15, -31, -107, 7, 12, 97, 3)
    block(edge, side * 12, -36, -107, 1.4, 1.5, 78)
    block(edge, side * 16, 14, -76, 1, 1.2, 150, 0, 0, side * 0.72)
    for (const z of [-14, -129]) {
      tube(shadow, side * 18.4, -17, z, 4.8, 1, 'x', 12)
      tube(edge, side * 19, -17, z, 3.5, 1, 'x', 12)
      block(shadow, side * 19.6, -17, z, 0.6, 1, 5, 0, 0.52)
    }
  }
  // Bow and trigger shoe.
  block(rubber, 0, -46, -59, 12, 32, 6, 2, -0.19)
  block(rubber, 0, -61, -33, 12, 6, 51, 2)
  block(parker, 0, -43, -28, 6, 23, 5, 2, -0.23)
  // Two spare shells retained in rubber loops on the left side.
  block(rubber, -20, -9, -77, 6, 41, 59, 2)
  for (const z of [-90, -65]) {
    tube(0x7c231e, -32, -11, z, 9.8, 56, 'y')
    tube(brass, -32, 14, z, 10.2, 12, 'y')
    tube(worn, -32, 20, z, 11, 1.5, 'y')
    tube(blue, -32, 21, z, 3.4, 1, 'y')
    tube(rubber, -32, -11, z, 11.6, 32, 'y')
  }
  return b.finish('Barrel, shield and receiver')
}

function stock(kit: Kit) {
  const b = batch(kit.polymer)
  const { block } = b
  block(resin, 0, -65, 13, 33, 106, 42, 10, -0.28)
  block(rubber, 0, -114, 27, 35, 10, 46, 4, -0.28)
  block(rubber, 0, -8, 22, 36, 46, 19, 6)
  block(resin, 0, -24, 108, 38, 50, 184, 11, 0.18)
  // Raised cheek pad and a narrow moulding line along the sloping comb.
  block(rubber, 0, -2, 116, 35, 11, 135, 5, 0.18)
  for (const side of [-1, 1]) {
    block(0x4c453e, side * 19, -16, 108, 1, 1.5, 138, 0, 0.18)
  }
  block(resin, 0, -53, 184, 41, 83, 66, 12, 0.07)
  block(rubber, 0, -56, 221, 44, 98, 17, 6, 0.07)
  for (let i = 0; i < 8; i++) block(rubber, 0, -30 - 6 * i, 199, 42, 3, 23, 1, 0.23)
  return b.finish('Stock and recoil pad')
}

function action(kit: Kit) {
  const b = batch(kit.polymer)
  const { block } = b
  block(resin, 0, -29, -328, 42, 42, 144, 11)
  for (let i = 0; i < 12; i++) {
    const z = -388 + i * 11
    block(i % 3 === 0 ? 0x4a4036 : 0x403933, 0, -30, z, 46, 45, 7, 3)
  }
  for (const z of [-398, -258]) block(rubber, 0, -30, z, 47, 47, 10, 5)
  const pump = b.finish('Sliding fore-end')
  const slide = batch(kit.steel)
  for (const x of [-12, 12]) slide.block(edge, x, -22, -203, 4, 7, 104, 1)
  slide.tube(edge, 6, -7, -74, 11, 82)
  slide.block(blue, 16, -6, -100, 4, 5, 24, 1)
  pump.add(slide.finish('Action bars and breech'))
  return pump
}

export function shell(kit: Kit) {
  const b = batch(kit.steel)
  b.tube(0xd12316, 0, 0, -5, 9.9, 51)
  b.tube(brass, 0, 0, 25, 10.1, 12)
  b.tube(0xffce7d, 0, 0, 31, 11, 1.8)
  b.tube(blue, 0, 0, 32, 3.5, 0.6)
  b.tube(worn, 0, 0, 32.4, 2.9, 0.5)
  b.tube(0x49130e, 0, 0, -30.5, 8.5, 0.6)
  return b.finish('Shell')
}

export function createModel(kit: Kit) {
  const gun = new THREE.Group()
  const pump = action(kit)
  const round = shell(kit)
  const spent = round.clone()
  spent.name = 'Spent shell'
  spent.visible = round.visible = false
  gun.add(receiver(kit), stock(kit), pump, round)
  function anchor(name: string, x: number, y: number, z: number) {
    const a = new THREE.Group()
    a.name = name
    a.position.set(x, y, z)
    gun.add(a)
    return a
  }
  const muzzle = anchor('muzzle', 0, 0, -0.522)
  const port = anchor('ejectPort', 0.019, -0.007, -0.071)
  const right = anchor('GripRight', 0.032, -0.049, 0.068)
  const left = anchor('GripLeft', -0.05, -0.056, -0.267)
  return { gun, pump, round, spent, muzzle, port, right, left }
}
