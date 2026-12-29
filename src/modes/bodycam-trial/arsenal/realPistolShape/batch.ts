import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Finish } from './finish.ts'
import { mm } from './profile.ts'

export type Point = [number, number, number]
export type Outline = [number, number][]

export function polygon(points: Outline) {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
}

// Bake once per moving part. Preserve the rounded primitives' normals and
// project the tool texture in physical units, along the long axis of each face.
export class Batch {
  private positions: number[] = []
  private normals: number[] = []
  private colours: number[] = []
  private surfaces: number[] = []
  private uv: number[] = []
  private tint = new THREE.Color()

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, finish: Finish) {
    this.positions.push(x * mm, y * mm, z * mm)
    this.normals.push(nx, ny, nz)
    this.tint.setHex(finish[0])
    this.colours.push(this.tint.r, this.tint.g, this.tint.b)
    this.surfaces.push(finish[1], finish[2], finish[3] ?? 0, finish[4] ?? 0)
    const end = Math.abs(nz) > 0.7
    const tile = finish[3] ? 88 : 46
    this.uv.push((end ? x : z) / tile, (!end && Math.abs(ny) > 0.7 ? x : y) / tile)
  }

  quad(f: Finish, a: Point, b: Point, c: Point, d: Point) {
    const n = THREE.Triangle.getNormal(new THREE.Vector3(...a), new THREE.Vector3(...b),
      new THREE.Vector3(...c), new THREE.Vector3())
    for (const p of [a, b, c, a, c, d]) this.vertex(...p, n.x, n.y, n.z, f)
  }

  add(f: Finish, shape: THREE.BufferGeometry, x = 0, y = 0, z = 0, tilt = 0) {
    shape.rotateX(tilt).translate(x, y, z)
    const { position: p, normal: n } = shape.attributes
    for (let i = 0; i < (shape.index ?? p).count; i++) {
      const j = shape.index?.getX(i) ?? i
      this.vertex(p.getX(j), p.getY(j), p.getZ(j), n.getX(j), n.getY(j), n.getZ(j), f)
    }
    shape.dispose()
  }

  box(f: Finish, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, tilt = 0) {
    this.add(f, r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d), x, y, z, tilt)
  }

  // Profile coordinates are forward and up. The width includes both bevels.
  profile(f: Finish, outline: Outline, width: number, bevel: number, x = 0, hole?: Outline) {
    const shape = polygon(outline)
    if (hole) shape.holes.push(polygon(hole))
    const depth = width - 2 * bevel
    this.add(f, new THREE.ExtrudeGeometry(shape, {
      depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, bevelEnabled: bevel > 0,
    }).rotateY(Math.PI / 2), x - depth / 2)
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [name, data, size] of [
      ['position', this.positions, 3], ['normal', this.normals, 3], ['color', this.colours, 3],
      ['surface', this.surfaces, 4], ['uv', this.uv, 2],
    ] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size))
    return g
  }
}
