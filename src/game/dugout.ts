// The HQ dugout (plan Step 24): stairs down from the back of the support trench, a timber doorway with a plank
// door and a blanket, and a low room under the earth: timber frames, two-tier bunks, a map table, candles, a
// field telephone and a gramophone. Shape: rules/dugout.ts. The room is only drawn from inside or by its door
// (areas.ts); one warm lantern hangs from the ceiling (map.ts adds it to the lanterns fires.ts lights).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DUGOUT, stairY } from './rules/dugout.ts'
import { NET } from './rules/trenchnet.ts'
import { boxAt, outsideHeight, worldUV, type MapBuild } from './map.ts'
import type { Areas } from './areas.ts'

const PLANK = 1 / 1.2

export class Dugout {
  private curtain: THREE.Mesh
  private gather = 0
  /** Is the door open (the gate bought)? Set by the game. */
  open = false

  constructor(scene: THREE.Scene, map: MapBuild, areas: Areas) {
    const D = DUGOUT, S = D.stair, R = D.room
    const sx0 = D.x - D.stairW / 2, sx1 = D.x + D.stairW / 2
    const M = map.mats
    const outside = new THREE.Group(), room = new THREE.Group()
    outside.name = 'hq-outside'; room.name = 'hq-room'
    const mesh = (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string, into: THREE.Group, shadow = false) => {
      const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false)!, mat)
      m.name = name
      m.castShadow = shadow
      m.receiveShadow = true
      into.add(m)
      return m
    }

    // ---- the open cut: plank side walls up to the ground, steps, the doorway frame
    const cutW: THREE.BufferGeometry[] = [], steps: THREE.BufferGeometry[] = [], frame: THREE.BufferGeometry[] = []
    for (const [x, out] of [[sx0, -1], [sx1, 1]] as [number, number][]) {
      for (let z = S.z0; z < D.doorZ - 0.01; z += 0.95) {
        const z1 = Math.min(D.doorZ, z + 0.95)
        const top = Math.max(outsideHeight(x + out * 0.3, z), outsideHeight(x + out * 0.3, z1)) + 0.1
        const bottom = stairY(z1) - 0.15
        cutW.push(boxAt(0.06, top - bottom, z1 - z, x + out * 0.03, (top + bottom) / 2, (z + z1) / 2, 0, PLANK))
      }
    }
    // steps: treads all the way down to the room
    const nSteps = 15
    for (let i = 0; i < nSteps; i++) {
      const z0 = S.z0 + (i / nSteps) * (S.z1 - S.z0), z1 = S.z0 + ((i + 1) / nSteps) * (S.z1 - S.z0)
      const y = stairY((z0 + z1) / 2)
      steps.push(boxAt(D.stairW - 0.04, 0.06, z1 - z0 + 0.02, D.x, y - 0.03, (z0 + z1) / 2, 0, 1))
      steps.push(boxAt(D.stairW - 0.04, Math.abs(stairY(z0) - stairY(z1)) + 0.06, 0.04, D.x, (stairY(z0) + y) / 2 - 0.03, z0 + 0.01, 0, 1))
    }
    // doorway: two heavy posts and a lintel, a sill of sandbag-coloured planks above
    const dy = stairY(D.doorZ), dTop = dy + 2.08
    for (const x of [sx0 - 0.05, sx1 + 0.05]) frame.push(boxAt(0.16, dTop - dy + 0.25, 0.18, x, (dTop + dy) / 2, D.doorZ, 0, 1))
    frame.push(boxAt(D.stairW + 0.5, 0.2, 0.22, D.x, dTop + 0.08, D.doorZ, 0, 1))
    frame.push(boxAt(D.stairW + 0.9, 0.06, 0.9, D.x, Math.max(outsideHeight(D.x, D.doorZ), dTop + 0.2) + 0.03, D.doorZ + 0.3, 0, PLANK)) // planking over the roof's edge
    mesh(cutW, M.planks, 'hq-cut-walls', outside)
    mesh(steps, M.wood, 'hq-steps', outside)
    mesh(frame, M.wood, 'hq-doorway', outside, true)
    // the blanket hung behind the door: drawn aside (gathered to one post) once the way is bought
    const cg = new THREE.PlaneGeometry(D.stairW, 1.95, 6, 1)
    const cp = cg.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 9) * 0.035) // folds
    cg.computeVertexNormals()
    cg.translate(D.stairW / 2, 0, 0) // hinge at the west post
    this.curtain = new THREE.Mesh(cg, M.canvas)
    this.curtain.position.set(sx0, dy + 0.98 - (D.doorZ + 0.3 - D.doorZ) * 0.46, D.doorZ + 0.3)
    this.curtain.name = 'hq-curtain'
    outside.add(this.curtain)

    // ---- under the roof: the passage from the door, the room's walls, floor, ceiling and frames
    const walls: THREE.BufferGeometry[] = [], wood: THREE.BufferGeometry[] = [], cloth: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = []
    const ceilY = R.ceil, floorY = S.bottom
    // passage sides and its sloping roof
    for (const x of [sx0 - 0.03, sx1 + 0.03]) {
      const g = new THREE.BufferGeometry()
      const z0 = D.doorZ, z1 = S.z1
      const v = [x, stairY(z0) - 0.1, z0, x, dTop, z0, x, stairY(z1) - 0.1, z1, x, ceilY, z1]
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute([z0 * PLANK, 0, z0 * PLANK, 2 * PLANK, z1 * PLANK, 0, z1 * PLANK, 2 * PLANK], 2))
      g.setIndex(x < D.x ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1])
      g.computeVertexNormals()
      walls.push(g)
    }
    {
      const g = new THREE.PlaneGeometry(D.stairW + 0.1, Math.hypot(S.z1 - D.doorZ, dTop - ceilY))
      g.rotateX(Math.PI / 2 + Math.atan2(dTop - ceilY, S.z1 - D.doorZ))
      g.translate(D.x, (dTop + ceilY) / 2, (D.doorZ + S.z1) / 2)
      walls.push(worldUV(g, PLANK))
    }
    // room: floor boards, four walls (the front one with the passage through it), ceiling boards
    const fl = new THREE.PlaneGeometry(R.x1 - R.x0, R.z1 - R.z0); fl.rotateX(-Math.PI / 2); fl.translate((R.x0 + R.x1) / 2, floorY + 0.005, (R.z0 + R.z1) / 2)
    walls.push(worldUV(fl, PLANK))
    const ce = new THREE.PlaneGeometry(R.x1 - R.x0, R.z1 - R.z0); ce.rotateX(Math.PI / 2); ce.translate((R.x0 + R.x1) / 2, ceilY, (R.z0 + R.z1) / 2)
    walls.push(worldUV(ce, PLANK))
    const h = ceilY - floorY, my = (ceilY + floorY) / 2
    walls.push(boxAt(R.x1 - R.x0, h, 0.06, (R.x0 + R.x1) / 2, my, R.z1 + 0.03, 0, PLANK)) // back
    walls.push(boxAt(0.06, h, R.z1 - R.z0, R.x0 - 0.03, my, (R.z0 + R.z1) / 2, 0, PLANK)) // west
    walls.push(boxAt(0.06, h, R.z1 - R.z0, R.x1 + 0.03, my, (R.z0 + R.z1) / 2, 0, PLANK)) // east
    walls.push(boxAt(sx0 - R.x0, h, 0.06, (R.x0 + sx0) / 2, my, R.z0 - 0.03, 0, PLANK)) // front, west of the passage
    walls.push(boxAt(R.x1 - sx1, h, 0.06, (sx1 + R.x1) / 2, my, R.z0 - 0.03, 0, PLANK)) // front, east of it
    // timber frames: uprights along the walls and beams across the ceiling, every 1.5 m
    for (let z = R.z0 + 0.1; z <= R.z1; z += 1.5) {
      for (const x of [R.x0 + 0.08, R.x1 - 0.08]) wood.push(boxAt(0.16, h, 0.16, x, my, z, 0, 1))
      wood.push(boxAt(R.x1 - R.x0, 0.18, 0.16, (R.x0 + R.x1) / 2, ceilY - 0.09, z, 0, 1))
    }
    // two-tier bunks along the east wall: posts, rails, canvas beds and rolled blankets
    const bx0 = R.x1 - 0.85, bx1 = R.x1 - 0.12
    for (const [z0, z1] of [[45.8, 47.8], [48.1, 50.1]]) {
      for (const x of [bx0, bx1]) for (const z of [z0, z1]) wood.push(boxAt(0.07, 1.85, 0.07, x, floorY + 0.92, z, 0, 1))
      for (const y of [0.45, 1.3]) {
        for (const x of [bx0, bx1]) wood.push(boxAt(0.06, 0.08, z1 - z0, x, floorY + y, (z0 + z1) / 2, 0, 1))
        cloth.push(boxAt(bx1 - bx0 - 0.06, 0.03, z1 - z0 - 0.08, (bx0 + bx1) / 2, floorY + y + 0.03, (z0 + z1) / 2, 0, 1))
        cloth.push(boxAt(bx1 - bx0 - 0.15, 0.12, 0.35, (bx0 + bx1) / 2, floorY + y + 0.1, z1 - 0.3, 0.05, 1)) // blanket roll
      }
    }
    // the map table: top, legs, a map on it
    const tx = D.x - 0.3, tz = 47.9
    wood.push(boxAt(1.7, 0.06, 0.95, tx, floorY + 0.8, tz, 0.04, 1))
    for (const [ox, oz] of [[-0.75, -0.4], [0.75, -0.4], [-0.75, 0.4], [0.75, 0.4]]) wood.push(boxAt(0.07, 0.78, 0.07, tx + ox, floorY + 0.39, tz + oz, 0, 1))
    const paper = new THREE.MeshStandardMaterial({ color: 0xcdbf98, roughness: 0.95 })
    const mapSheet = boxAt(1.0, 0.004, 0.7, tx + 0.1, floorY + 0.835, tz - 0.02, 0.1, 1)
    // crates along the west wall: the telephone on one, the gramophone on another
    for (const [cx, cz] of [[R.x0 + 0.4, 45.6], [R.x0 + 0.4, 47.4], [R.x0 + 0.4, 48.4]]) wood.push(boxAt(0.6, 0.55, 0.55, cx, floorY + 0.275, cz, 0.06, 1.6))
    // field telephone: a wooden case, a handset across it, a crank
    wood.push(boxAt(0.26, 0.16, 0.2, R.x0 + 0.4, floorY + 0.63, 45.6, 0.2, 1))
    iron.push(boxAt(0.22, 0.035, 0.04, R.x0 + 0.4, floorY + 0.73, 45.6, 0.2, 1))
    iron.push(boxAt(0.02, 0.08, 0.02, R.x0 + 0.55, floorY + 0.66, 45.55, 0, 1))
    // gramophone: a box and a flaring horn
    wood.push(boxAt(0.34, 0.14, 0.34, R.x0 + 0.4, floorY + 0.62, 47.4, 0.3, 1))
    const brass = new THREE.MeshStandardMaterial({ color: 0x9a7a3a, metalness: 0.75, roughness: 0.35 })
    const horn = new THREE.CylinderGeometry(0.2, 0.015, 0.42, 10, 1, true)
    horn.rotateZ(-0.9); horn.rotateY(0.6); horn.translate(R.x0 + 0.55, floorY + 0.9, 47.5)
    const arm = boxAt(0.02, 0.2, 0.02, R.x0 + 0.42, floorY + 0.75, 47.45, 0, 1)
    // candles: on the table, on a crate, on the bunk rail; small flames that glow
    const wax = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 })
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc070 })
    const candles: THREE.BufferGeometry[] = [], flames: THREE.BufferGeometry[] = []
    for (const [cx, cy, cz] of [[tx - 0.55, floorY + 0.83, tz + 0.3], [R.x0 + 0.5, floorY + 0.55, 48.4], [bx0 + 0.05, floorY + 1.35, 45.9]]) {
      const c = new THREE.CylinderGeometry(0.022, 0.025, 0.11, 6); c.translate(cx, cy + 0.055, cz); candles.push(c)
      const f = new THREE.ConeGeometry(0.012, 0.035, 5); f.translate(cx, cy + 0.13, cz); flames.push(f)
    }
    mesh(walls, M.planks, 'hq-walls', room)
    mesh(wood, M.wood, 'hq-timber', room, true)
    mesh(cloth, M.canvas, 'hq-bunks', room)
    mesh(iron, M.iron, 'hq-iron', room)
    mesh([mapSheet], paper, 'hq-map', room)
    mesh([horn, arm], brass, 'hq-gramophone', room)
    mesh(candles, wax, 'hq-candles', room)
    mesh(flames, flameMat, 'hq-flames', room)
    scene.add(outside, room)
    // the room is drawn only from inside it or near its door
    areas.add({ id: 'hq', box: { x0: R.x0, x1: R.x1, z0: D.doorZ, z1: R.z1 }, enclosed: true, door: 5 }, room)
    // furniture you can't walk through
    const bx = map.walk.boxes
    bx.push({ minX: tx - 0.85, maxX: tx + 0.85, minZ: tz - 0.48, maxZ: tz + 0.48, top: floorY + 0.83 + 1 })
    bx.push({ minX: bx0 - 0.05, maxX: R.x1, minZ: 45.75, maxZ: 50.15, top: floorY + 2 })
    bx.push({ minX: R.x0, maxX: R.x0 + 0.72, minZ: 45.3, maxZ: 48.7, top: floorY + 1.2 })
    void NET
  }

  update(dt: number): void {
    const k = this.open ? 1 : 0
    if (Math.abs(this.gather - k) < 0.001) return
    this.gather += (k - this.gather) * Math.min(1, dt * 3)
    // gathered toward the west post
    this.curtain.scale.x = 1 - this.gather * 0.82
  }
}
