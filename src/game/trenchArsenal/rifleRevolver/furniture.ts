import * as T from 'three'
import { rng } from '../../../shared/arsenal/handling.ts'

// Cross sections from nose to heel, as [z, half width, bottom, top].
type Station = [number, number, number, number]
const stock: Station[] = [
  [-535, 13, -21, 3], [-440, 16, -28, 5], [-300, 18, -35, 6],
  [-140, 21, -40, 8], [-92, 21, -42, 9], [23, 20, -46, 9],
  [73, 18, -53, 7], [116, 15, -59, 0], [156, 16, -60, -2],
  [183, 17, -61, 0], [231, 20, -71, 17], [330, 22, -96, 22], [466, 21, -117, 16],
]
const cover: Station[] = [
  [-526, 14, 3, 23], [-430, 15, 4, 25], [-305, 17, 5, 28],
  [-182, 18, 6, 30], [-120, 18, 7, 31], [-114, 17, 8, 30],
]

const rounded = (v: number) => Math.sign(v) * Math.abs(v) ** 0.72

export function furniture(low: boolean) {
  const random = rng(589)
  const p: number[] = [], uv: number[] = [], tri: number[] = [], tint: number[] = []
  const mud: T.BufferGeometry[] = []
  const sides = low ? 16 : 24
  for (const stations of [stock, cover]) {
    const start = stations[0][0], length = stations.at(-1)![0] - start
    const marks = Array.from({ length: 32 }, () => ({
      z: start + length * random(), a: random() * Math.PI * 2, width: 4 + random() * 10,
    }))
    const sections = Math.ceil(length / (low ? 7 : 4))
    for (let j = 0; j <= sections; j++) {
      const z = start + j / sections * length
      const next = Math.max(1, stations.findIndex(s => s[0] >= z))
      const b = stations[next], a = stations[next - 1]
      const mix = (i: number) => T.MathUtils.lerp(a[i], b[i], (z - a[0]) / (b[0] - a[0]))
      const w = mix(1), h = (mix(3) - mix(2)) / 2, y0 = mix(2) + h
      for (let i = 0; i <= sides; i++) {
        const theta = i * 2 * Math.PI / sides
        const c = Math.cos(theta), s = Math.sin(theta)
        let pit = 0
        for (const m of marks) {
          if (Math.abs(z - m.z) > m.width) continue
          const d = ((z - m.z) / m.width) ** 2 + (1 - Math.cos(theta - m.a)) * 37
          pit += Math.max(0, 1 - d) ** 2
        }
        const x = rounded(c) * (w - pit * 1.8)
        const y = y0 + rounded(s) * (h - pit * 1.6)
        const k = p.length / 3
        p.push(x, y, z)
        uv.push(z / 240, i / sides)
        const tone = (1.05 + 0.18 * s + random() * 0.08) * Math.max(0.32, 1 - pit * 0.58)
        tint.push(tone, tone, tone)
        if (i && j) {
          const prev = k - sides - 1 - (j === 1 ? sides : 0)
          tri.push(prev - 1, prev, k, prev - 1, k, k - 1)
        }
        if (i && z < 150 && random() < (low ? 0.043 : 0.024)) {
          const size = 0.55 + random() ** 2 * 2
          mud.push(new T.IcosahedronGeometry(size).scale(0.85, 0.74, 1.35).translate(x, y, z))
        }
      }
      // Close the sawn ends with separate normals at the shoulders.
      if (j === 0 || j === sections) {
        const startIndex = p.length / 3 - sides - 1
        const face = p.length / 3
        for (let i = 0; i < sides; i++) {
          const k = (startIndex + i) * 3
          p.push(p[k], p[k + 1], z)
          uv.push(p[k] / 60, p[k + 1] / 60)
          tint.push(0.7, 0.66, 0.63)
          if (i >= 2) {
            if (j === 0) tri.push(face, face + i, face + i - 1)
            else tri.push(face, face + i - 1, face + i)
          }
        }
      }
    }
  }
  const wood = new T.BufferGeometry()
  wood.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  wood.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  wood.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  wood.setIndex(tri)
  wood.computeVertexNormals()
  return { wood, mud }
}

// A double-thickness hide strap with a slight twist and a returned end.
export function sling() {
  const path = new T.CatmullRomCurve3([
    [2, -71, -251], [0, -50, -306], [-12, -111, -180], [-24, -156, 50],
    [-12, -147, 232], [0, -119, 360], [2, -132, 310],
  ].map(v => new T.Vector3(...v)))
  const g = new T.BoxGeometry(25, 3, 1, 1, 1, 48)
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getZ(i) + 0.5, center = path.getPoint(u), dir = path.getTangent(u)
    const across = new T.Vector3(1, 0, 0).applyAxisAngle(dir, 0.36 * Math.sin(Math.PI * u))
    const up = dir.clone().cross(across).normalize()
    center.addScaledVector(across, pos.getX(i)).addScaledVector(up, pos.getY(i))
    uv.setXY(i, pos.getX(i) / 25 + 0.5, u)
    pos.setXYZ(i, center.x, center.y, center.z)
  }
  g.computeVertexNormals()
  return g
}
