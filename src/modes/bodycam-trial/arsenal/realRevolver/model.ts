import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, black, blue, edge, shadow } from './finish.ts'
import { step } from './motion.ts'

const steel = 0x626a72
export function chamber(i: number, out: THREE.Vector3) {
  return out.set(-0.0125 * Math.sin(i * step), 0.0125 * Math.cos(i * step), 0)
}

function frame(material: THREE.Material) {
  const b = new Batch()
  // Barrel, recessed crown, shoulder and full length ejector shroud.
  b.shaft(blue, 0, 41.5, -122, 10.4, 96, 32, true)
  b.shaft(shadow, 0, 41.5, -160, 4.9, 20, 24, true)
  b.add(new THREE.RingGeometry(4.9, 10.4, 32).rotateY(Math.PI), steel, 0, 41.5, -170)
  b.shaft(black, 0, 41.5, -151, 5, 1)
  b.shaft(steel, 0, 41.5, -80, 11.6, 7, 24)
  b.box(blue, 0, 29, -123, 16, 19, 92, 3)
  b.box(shadow, 0, 23.5, -127, 15, 9, 82, 2)
  b.box(steel, 0, 52, -120, 10, 3, 96, 1)
  b.box(shadow, 0, 54, -159, 5, 6, 14, 1, 0.32)
  b.box(0xab663a, 0, 56.4, -155, 2.6, 3.8, 1, 0, 0.32)
  // Open window, top strap, rear sight notch and scalloped recoil shield.
  b.box(blue, 0, 29, -79, 23, 43, 9, 2.5)
  b.box(blue, 0, 51.3, -38, 16, 5, 90, 1.4)
  b.box(shadow, 0, 54, -19, 9, 1.7, 48, 0.6)
  b.box(blue, 0, 7, -46, 21, 6, 63, 2)
  b.box(blue, 0, 19, -7, 24, 55, 39, 6, -0.08)
  b.add(new THREE.SphereGeometry(19, 24, 12).scale(1, 1.02, 0.55), blue, 0, 29, -18)
  b.shaft(shadow, 0, 29, -28, 18, 2, 28)
  b.box(steel, -15, 27, -8, 6, 10, 16, 2)
  for (let i = 0; i < 6; i++) b.box(shadow, -18, 27, -13 + 2 * i, 1, 7, 0.7)
  for (const s of [-1, 1]) {
    b.box(blue, s * 6, 55, 1, 7, 6, 7, 1)
    for (let i = 0; i < 4; i++) b.box(shadow, s * 6, 53 + i * 1.2, 4.6, 5.5, 0.4, 0.4)
    b.box(shadow, s * 5.7, 46, 8, 4, 14, 7, 1.4, -0.25)
    b.box(edge, s * 7, 53.75, -41, 0.42, 0.3, 47)
    for (const [y,z] of [[27, 4], [8,-19], [8,-70]]) {
      b.add(new THREE.CylinderGeometry(2.6, 2.6, 2.6, 12).rotateZ(Math.PI / 2), steel, s * 11.5, y, z)
      b.box(black, s * 12.85, y, z, 0.25, 1, 4.1, 0, 0.56)
    }
  }
  // Trigger bow sweeps into the front strap.
  const bow = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 5, -62), new THREE.Vector3(0, -14, -60),
    new THREE.Vector3(0, -23, -43), new THREE.Vector3(0, -23, -21), new THREE.Vector3(0, -9, -7),
  ])
  b.add(new THREE.TubeGeometry(bow, 20, 2.1, 8).scale(2.25, 1, 1), blue)
  return b.mesh('Barrel and lockwork', material)
}

function cylinder(material: THREE.Material) {
  const b = new Batch()
  // Axial stations of the milled flutes. Their ends taper into the intact
  // front and rear bands. Chamber centres lie on the full-radius ridges.
  const rings = [[-22,18.2,0],[-21,19.5,0],[-18,19.5,0],[-16,19.5,0.65],
    [-13,19.5,1],[8,19.5,1],[11,19.5,0.65],[14,19.5,0],[20,19.5,0],[21,18.6,0]]
  const points: number[] = [], indices: number[] = []
  const n = 96
  rings.forEach(([z,r,k], j) => {
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n
      const radius = r - k * 3.35 * Math.max(0, 0.25 - 0.75 * Math.cos(6 * a))
      points.push(-Math.sin(a) * radius, Math.cos(a) * radius, z)
      const p = j * n + i, q = j * n + (i + 1) % n
      if (j) indices.push(p - n, q - n, p, p, q - n, q)
    }
  })
  const barrel = new THREE.BufferGeometry()
  barrel.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  barrel.setIndex(indices)
  barrel.computeVertexNormals()
  b.add(barrel, blue)
  b.shaft(shadow, 0, 0, -21, 18.25, 2, 48)
  b.shaft(edge, 0, 0, 19.6, 19.56, 0.45, 72, true)
  // Perforated back plate with recessed, dark chamber walls.
  const plate = new THREE.Shape()
  plate.absarc(0, 0, 18.65, 0, 2 * Math.PI, false)
  const v = new THREE.Vector3()
  for (let i = 0; i < 6; i++) {
    chamber(i, v).multiplyScalar(1000)
    const hole = new THREE.Path()
    hole.absarc(v.x, v.y, 5.24, 0, 2 * Math.PI, true)
    plate.holes.push(hole)
    b.ring(edge, v.x, v.y, 21.05, 5.2, 5.65, 16)
    b.add(new THREE.CylinderGeometry(5.25, 5.25, 39, 16, 1, true).rotateX(Math.PI / 2).scale(-1,1,1), black, v.x,v.y,1.5)
    const a = (i + 0.5) * step
    b.add(new THREE.BoxGeometry(3.6, 0.45, 4.2).translate(0,19.4,16).rotateZ(a), shadow)
  }
  b.add(new THREE.ShapeGeometry(plate, 10), steel, 0, 0, 21)
  return b.mesh('Fluted cylinder', material)
}

function cartridge(material: THREE.Material, live: boolean) {
  const b = new Batch()
  b.shaft(0xb58643, 0, 0, -14, 4.97, 28, 16, true)
  b.shaft(0xd6ad65, 0, 0, 0.8, 5.62, 1.6)
  b.shaft(shadow, 0, 0, 1.64, 2.5, 0.08, 12)
  b.shaft(0xd7be87, 0, 0, 1.75, 2.15, 0.18, 12)
  if (live) {
    b.add(new THREE.SphereGeometry(4.8, 12, 8).scale(1,1,1.95), 0xb96a41, 0,0,-28)
  } else {
    b.shaft(black, 0, 0, 1.88, 0.9, 0.1, 8)
    b.shaft(black, 0, 0, -27.7, 4.9, 0.3)
  }
  const item = b.mesh('Cartridge', material)
  const mesh = new THREE.InstancedMesh(item.geometry, material, 6)
  mesh.name = live ? 'Fresh rounds' : 'Extracted cases'
  mesh.frustumCulled = false
  const m = new THREE.Matrix4(), v = new THREE.Vector3()
  for (let i = 0; i < 6; i++) mesh.setMatrixAt(i, m.setPosition(chamber(i, v)))
  return mesh
}

export function buildModel(metal: THREE.Material, rubber: THREE.Material) {
  const gun = new THREE.Group()
  gun.rotation.order = 'YXZ'
  gun.add(frame(metal))
  const handle = new RoundedBoxGeometry(33, 91, 46, 3, 13)
  const p = handle.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    p.setX(i, p.getX(i) * (1 - 0.15 * Math.cos((y - 20) * 0.055)))
    if (p.getZ(i) < -12) p.setZ(i, p.getZ(i) + 2 * Math.cos(y * 0.3))
  }
  handle.computeVertexNormals()
  handle.rotateX(-0.34).translate(0,-39,23).scale(0.001,0.001,0.001)
  gun.add(new THREE.Mesh(handle, rubber))
  const b = new Batch()
  b.box(steel, 0, 11, 3.5, 7, 25, 11, 3, 0.27)
  b.box(blue, 0, 22, 12, 10, 5, 20, 1.7, -0.27)
  for (let i = 0; i < 8; i++) b.box(edge, 0, 23 + i * 0.52, 6 + i * 2, 8, 0.85, 0.65, 0, -0.27)
  const hammer = b.mesh('Spurred hammer', metal)
  hammer.position.set(0,0.026,0.011)
  b.add(new THREE.TorusGeometry(14, 2.1, 8, 12, 1.84).rotateZ(-1.44).rotateY(-Math.PI/2).scale(1.8,1,1), steel, 0,-4,-12)
  const trigger = b.mesh('Trigger', metal)
  trigger.position.set(0,0.004,-0.035)

  const crane = new THREE.Group()
  crane.position.set(-0.012,0.005,-0.052)
  b.box(blue, 6, 12, -24, 8, 29, 4, 1.6, 0)
  b.shaft(steel, 0, 0, -11, 4, 31)
  crane.add(b.mesh('Yoke', metal))
  const drum = cylinder(metal)
  drum.position.set(0.012,0.024,0)
  crane.add(drum)
  b.shaft(steel,0,0,-43,2.35,88)
  b.shaft(shadow,0,0,-85,3.6,9)
  b.shaft(shadow,0,0,0,6.7,1.4,12)
  for (let i = 0; i < 6; i++) b.add(new THREE.BoxGeometry(4,7,1.5).translate(0,7,0).rotateZ((i+0.5)*step),blue)
  b.shaft(edge,0,0,1,3.3,2,12)
  const rod = b.mesh('Extractor star', metal)
  rod.position.z = 0.021
  drum.add(rod)

  b.shaft(shadow,0,0,10,19.2,16,24)
  b.shaft(steel,0,0,4,19.65,2,24)
  b.shaft(edge,0,0,17,19.5,1,24)
  b.shaft(blue,0,0,25,10,16,20)
  for (let i = 0; i < 20; i++) b.add(new THREE.BoxGeometry(1,1.3,13).translate(0,10,25).rotateZ(i*Math.PI/10),steel)
  const loader = b.mesh('Speed loader', metal)
  const fresh = cartridge(metal, true), spent = cartridge(metal, false)
  drum.add(loader, fresh, spent)
  gun.add(hammer, trigger, crane)
  const muzzle = new THREE.Object3D(), port = new THREE.Object3D()
  muzzle.name = 'muzzle'
  muzzle.position.set(0,0.0415,-0.17)
  port.name = 'ejectPort'
  rod.add(port)
  gun.add(muzzle)
  return { gun, hammer, trigger, crane, drum, rod, loader, fresh, spent }
}
