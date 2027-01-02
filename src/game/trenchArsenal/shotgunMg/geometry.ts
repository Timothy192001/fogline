import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Work in millimetres in the shop, bake to gun-space metres at the batch boundary.
export const tau = Math.PI * 2
export const block = (w: number, h: number, depth: number, x: number, y: number, z: number) =>
  new T.BoxGeometry(w, h, depth).translate(x, y, z)
export const pin = (r: number, length: number, x: number, y: number, z: number, n = 8) =>
  new T.CylinderGeometry(r, r, length, n).rotateZ(Math.PI / 2).translate(x, y, z)
export const rod = (r: number, start: number, end: number, y: number, x = 0, n = 10) =>
  new T.CylinderGeometry(r, r, Math.abs(end - start), n).rotateX(Math.PI / 2).translate(x, y, (start + end) / 2)
export const spun = (profile: [number, number][], segments: number) =>
  new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), segments)
export const turned = (profile: [number, number][], y: number, segments: number) =>
  spun(profile, segments).rotateX(Math.PI / 2).translate(0, y, 0)

export function batch(parent: T.Object3D, material: T.Material, ...pieces: T.BufferGeometry[]) {
  const geo = mergeGeometries(pieces)
  for (const piece of pieces) piece.dispose()
  const mesh = new T.Mesh(geo.scale(0.001, 0.001, 0.001), material)
  mesh.frustumCulled = false
  parent.add(mesh)
  return mesh
}

function surface(positions: number[], uv: number[], index: number[]) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// Oval sections along z, [station, centre height, half width, half height].
// Distance UVs keep the walnut grain continuous through the finger grooves.
export type Section = [number, number, number, number]
export function stock(sections: Section[], n: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (const [z, y, w, h] of sections) {
    for (let i = 0; i <= n; i++) {
      const a = tau * i / n, j = pos.length / 3
      pos.push(w * Math.cos(a), y + h * Math.sin(a), z)
      uv.push(z / 220, i / n)
      if (j > n && i < n) idx.push(j - n - 1, j - n, j, j, j - n, j + 1)
    }
  }
  return surface(pos, uv, idx)
}

// Each stamped cell runs from the outer rectangle to an elliptical opening,
// then down a short inside wall. Adjacent cells share matching boundary arcs.
export function shield(columns: number, rows: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const dz = 362 / columns, arc = Math.PI / rows
  for (let row = 0; row < rows; row++) {
    const angle = (row + 0.5) * arc - Math.PI / 2
    for (let col = 0; col < columns; col++) {
      const z = -478 + (col + 0.5) * dz
      const base = pos.length / 3
      for (let i = 0; i < 8; i++) {
        const x = Math.cos(i * tau / 8), t = Math.sin(i * tau / 8)
        const edge = 0.5 / Math.max(Math.abs(x), Math.abs(t))
        const vertex = (r: number, a: number, s: number) => {
          pos.push(r * Math.sin(a), 16 + r * Math.cos(a), s)
          uv.push(a / Math.PI, s / 130)
        }
        vertex(16.5, angle + x * arc * edge, z + t * dz * edge)
        vertex(16.5, angle + x * arc * 0.34, z + t * 5.8)
        vertex(14.6, angle + x * arc * 0.34, z + t * 5.8)
        const a = base + i * 3, b = base + (i + 1) % 8 * 3
        idx.push(a + 1, b + 1, b, a + 1, b, a,
          a + 1, a + 2, b + 2, a + 1, b + 2, b + 1)
      }
    }
  }
  return surface(pos, uv, idx)
}

export function trigger(y: number, z: number) {
  return [
    new T.TorusGeometry(21, 2.5, 5, 16, Math.PI).rotateZ(Math.PI)
      .rotateY(Math.PI / 2).scale(1, 1, 1.22).translate(0, y, z),
    new T.TorusGeometry(15, 2.4, 5, 9, 1.45).rotateZ(2.7)
      .rotateY(Math.PI / 2).translate(0, y - 4, z - 15),
  ]
}
