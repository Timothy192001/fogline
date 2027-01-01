import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { boxAt, outsideHeight } from '../../game/map.ts'
import { buildWire, wireMaterial, WireSnag } from '../../game/wire.ts'
import { fieldHeight } from './battlefield.ts'
import type { TrenchMaterials } from './trenchMaterials.ts'
import { APRON, clamp, LANES, PITCH, RACK, slotFor, type Assault } from './assault.ts'
import { dressField } from './fieldScene.ts'
import { CRATERS } from './battlefield.ts'
import { holeRelief, shellHoles, type Hole } from './line.ts'

/** Shell holes beside the bays further down the line, out of the assault's way. */
export const holesFor = (slot: number) => shellHoles(4100 + slot * 37, -22.5, -5.8, -112, -27, 70)

// A strip owns its ground and the wire built against that same height function.
// Coordinates in Fogline's map run across X and forward along -Z.
function strip(slot: number, M: TrenchMaterials, iron: THREE.Material, lite: boolean, random: () => number) {
  const root = new THREE.Group()
  root.name = 'No man’s land'
  function add(g: THREE.BufferGeometry, material: THREE.Material, name: string) {
    const mesh = new THREE.Mesh(g, material)
    mesh.name = name
    mesh.receiveShadow = true
    root.add(mesh)
  }
  const width = PITCH - 2 * APRON
  const holes = holesFor(slot)
  const sample = (x: number, z: number) => {
    const fade = clamp((Math.min(-x, PITCH + x) - APRON) / 2)
    // Preserve the crater cover used by the counterattack, varying the
    // surrounding mud without cutting a second ditch in front of the bay.
    // Beside the rest of the line the field is pocked with older holes.
    const cover = fieldHeight(Math.max(-21, x), z) - 2 + (z < -25 ? holeRelief(holes, x, z) : 0)
    const rough = clamp(outsideHeight(-z + 22 * (slot - 1), x - 18 - slot * 9), -1.25, 0.65)
    return 2 + fade * (cover + rough * 0.23)
  }
  // From beyond the start of the line to beyond its far end.
  const ground = new THREE.PlaneGeometry(width, 175, lite ? 48 : 84, lite ? 270 : 430)
    .rotateX(-Math.PI / 2).translate(-PITCH / 2, 0, -32.5)
  const { position, uv } = ground.attributes
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i), y = sample(x, z)
    position.setY(i, y)
    uv.setXY(i, x / 1.6, z / 1.6)
    const wet = clamp(0.96 + (y - 2) * 0.8 + random() * 0.08, 0.42, 1.35)
    colors.push(wet, wet, wet)
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  ground.computeVertexNormals()
  add(ground, M.mud, 'Crater field')

  // Centre an existing patrol lane on the assault party. Both belts
  // have a clear way through, staggered a little to either side.
  const lane = 22
  const wire = buildWire(random, (u, v) => sample(v, lane - u), [-9 - slot, -19 + slot], -12, 66)
  // Ground, pickets and the snag test all use exactly the same transform.
  add(wire.geometry.rotateY(Math.PI / 2).translate(0, 0, lane), iron, 'Barbed wire')
  for (const list of [wire.pickets, wire.posts]) {
    if (list.length) add(mergeGeometries(list)!.rotateY(Math.PI / 2).translate(0, 0, lane), list === wire.posts ? M.post : M.iron, 'Wire pickets')
  }
  const snag = new WireSnag(wire.wire, () => {})

  // Broken timber, splintered trees and parapet spoil reaching out into mist.
  const poles: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = []
  for (let i = 0; i < (lite ? 46 : 64); i++) {
    const x = -5 - random() * 18, z = random() * 155 - 112
    if (z > -24 && z < 4) continue
    const y = sample(x, z), h = 1.1 + random() ** 2 * 9
    const lean = (random() - 0.5) * 0.6
    const trunk = new THREE.CylinderGeometry(0.065, 0.23, h, 7).translate(0, h / 2 - 0.25, 0)
    poles.push(trunk.rotateZ(lean).translate(x, y, z))
    for (let j = 0; j < 4; j++) {
      const a = random() * Math.PI * 2, len = h * (0.06 + random() * 0.32)
      const stub = new THREE.CylinderGeometry(0.012, 0.083, len, 5).translate(0, len / 2, 0)
      poles.push(stub.rotateZ(0.9).rotateY(a).translate(0, h * (0.34 + random() * 0.53), 0)
        .rotateZ(lean).translate(x, y, z))
    }
  }
  for (let i = 0; i < 290; i++) {
    const x = -4 - random() * 20, z = random() * 42 - 30, size = 0.04 + random() ** 4 * 0.3
    stones.push(new THREE.IcosahedronGeometry(size).scale(1.25, 0.58, 1).rotateY(i).translate(x, sample(x, z), z))
  }
  add(mergeGeometries(poles)!, M.post, 'Splintered trees')
  add(mergeGeometries(stones)!, M.bank, 'Spoil')
  // The counterattack's crater cover holds water too.
  const cover: Hole[] = CRATERS.map(c => ({ x: c.x, z: c.z, r: c.radius, depth: 0.8, stretch: 1 }))
  const dressing = dressField(root, [...cover, ...holes], sample, M, lite, 6741 + slot)
  return {
    root,
    dressing,
    height: sample,
    slow(x: number, z: number) { return 1 - 0.64 * snag.at(lane - z, x) },
  }
}

// Each captured fire bay has the same firing shelves and assault ladders.
export function timber(root: THREE.Group, M: TrenchMaterials, shelf = true) {
  const boards: THREE.BufferGeometry[] = []
  for (const z of [...LANES, 2.65, -16.6, -21]) {
    for (const side of [-1, 1]) boards.push(boxAt(0.065, 2.1, 0.06, -0.82, 1.47, z + side * 0.235))
    for (let k = 0; k < 7; k++) boards.push(boxAt(0.07, 0.055, 0.52, -0.77, 0.68 + k * 0.28, z))
  }
  // Narrow shelves against the rear wall for the defenders to fire over.
  if (shelf) {
    boards.push(boxAt(0.46, 0.08, 9.8, 0.76, RACK - 0.04, -1.4))
    for (let i = 0; i < 9; i++) boards.push(boxAt(0.12, RACK, 0.09, 0.64, RACK / 2, 3.25 - i * 1.17))
  }
  const mesh = new THREE.Mesh(mergeGeometries(boards)!, M.crate)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = 'Assault ladders and firing shelf'
  root.add(mesh)
  return mesh.geometry
}

export function sectors(world: THREE.Group, trench: THREE.Group, M: TrenchMaterials, lite: boolean, random: () => number) {
  const metal = wireMaterial()
  const dirt = M.mud.clone()
  dirt.vertexColors = true
  const strips = Array.from({ length: 3 }, (_, i) => strip(i, { ...M, mud: dirt }, metal, lite, random))
  const copies = [trench.clone(), trench.clone()]
  const boards = [-1, 0, 1].map(offset => {
    const line = offset ? copies[offset < 0 ? 0 : 1] : trench
    line.position.x = -offset * PITCH
    world.add(line)
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const ink = canvas.getContext('2d')!
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.MeshStandardMaterial({ map, roughness: 0.87 })
    const g = new THREE.BoxGeometry(0.86, 0.215, 0.04)
    for (const z of [1.65, -3.95, -17.7]) {
      const sign = new THREE.Mesh(g, material)
      sign.name = 'Section board'
      sign.rotation.set(0, Math.PI / 2, -0.04)
      sign.position.set(-0.715, 1.63, z)
      line.add(sign)
    }
    return {
      stamp(section: number) {
        ink.fillStyle = '#443a2a'
        ink.fillRect(0, 0, 512, 128)
        ink.fillStyle = '#e7d9b3'
        ink.font = 'bold 77px monospace'
        ink.textAlign = 'center'
        ink.fillText('SEC. ' + String(section + offset).padStart(2, '0'), 256, 92, 450)
        for (let i = 0; i < 600; i++) {
          ink.fillStyle = i % 2 ? '#211e1766' : '#e7daab21'
          ink.fillRect(random() * 512, random() * 128, random() * 24, 1 + random() * 2)
        }
        map.needsUpdate = true
      },
      dispose() { map.dispose(); material.dispose(); g.dispose() },
    }
  })
  for (const s of strips) world.add(s.root)
  let current = 0
  return {
    /** Smoke and fire over the field strips the wearer can see. */
    update(time: number, flash: number, eye: THREE.Vector3, fog: THREE.FogExp2 | null) {
      for (const s of strips) s.dressing.update(time, flash, eye, fog)
    },
    sync(a: Assault) {
      if (current === a.section) return
      current = a.section
      for (const b of boards) b.stamp(current)
      for (let i = -1; i <= 1; i++) strips[slotFor(current + i)].root.position.x = -i * PITCH
      a.field = strips[slotFor(current)]
      world.updateMatrixWorld(true)
    },
    dispose() {
      for (const b of boards) b.dispose()
      for (const s of strips) {
        s.dressing.dispose()
        s.root.traverse(o => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) o.geometry.dispose() })
      }
      dirt.dispose()
      metal.dispose()
    },
  }
}
