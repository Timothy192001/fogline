import * as THREE from 'three'
import { Batch, polygon, type Outline, type Point } from './batch.ts'
import { blue, oil, oxide, recess, rub, type Finish } from './finish.ts'
import { bore, deck, front, rear, section, sightHeight, stations } from './profile.ts'

function shell(b: Batch, port: number) {
  const rows = stations(port), rings = rows.map(section)
  const skins = [oxide, oxide, blue, blue, blue, blue, rub, blue, blue, rub, blue, blue, blue, oxide]
  for (let i = 1; i < rows.length; i++) {
    const a = rings[i - 1], c = rings[i]
    const open = rows[i - 1].z >= port - 17 && rows[i].z <= port + 17
    for (let j = 0; j < a.length; j++) {
      if (open && j >= 3 && j < 8) continue
      const k = (j + 1) % a.length
      const grooved = [2, 3, 4, 11, 12].includes(j)
      const f = grooved && rows[i].inset ? (rows[i - 1].inset ? recess : rub)
        : grooved && rows[i - 1].inset ? oxide : skins[j]
      b.quad(f, a[j], a[k], c[k], c[j])
    }
    if (open) {
      // Return the two cut edges down into the chamber.
      b.quad(oil, a[8], c[8], [-6, 39, port + 17], [-6, 39, port - 17])
      b.quad(oxide, c[3], a[3], [4, 34, port - 17], [4, 34, port + 17])
      const cut: Outline = [[4, 34], ...a.slice(3, 9).map(([x, y]): [number, number] => [x, y]), [-6, 39]]
      b.add(oxide, new THREE.ShapeGeometry(polygon(cut)), 0, 0, port - 17)
      b.add(recess, new THREE.ShapeGeometry(polygon(cut.map(([x, y]) => [-x, y]))).rotateY(Math.PI), 0, 0, port + 17)
    }
  }
  const cap = (ring: Point[]) => polygon(ring.map(([x, y]) => [x, y]))
  const nose = cap(rings[0])
  nose.holes.push(new THREE.Path().absarc(0, bore, 7.75, 0, Math.PI * 2, true))
  b.add(blue, new THREE.ShapeGeometry(nose, 14).rotateY(Math.PI), 0, 0, front)
  b.add(oxide, new THREE.ShapeGeometry(cap(rings[rings.length - 1])), 0, 0, rear)
  b.add(recess, new THREE.CylinderGeometry(7.74, 7.74, 38, 28, 1, true, 0, -2 * Math.PI), 0, bore, front + 19, Math.PI / 2)
  b.add(oil, new THREE.RingGeometry(7.75, 8.15, 28).rotateY(Math.PI), 0, bore, front - 0.04)
  for (const [r, z, f] of [[3.6, 0.2, recess], [2.9, 0.3, blue], [2.1, 0.4, oxide]] as const) {
    b.add(f, new THREE.CircleGeometry(r, 18).rotateY(Math.PI), 0, 26, front - z)
  }
}

function sights(b: Batch) {
  const paint: Finish = [0xbab7a2, 0.68, 0, 0, 0.08]
  const dot: Finish = [0xbcc799, 0.58, 0, 0, 0.18]
  // Dovetail shoe below a continuous U-shaped leaf, with painted insets.
  b.box(oxide, 0, deck + 0.37, 21.5, 21.5, 1.6, 12, 0.65)
  const h = sightHeight
  const leaf = polygon([[-10, 0], [-9, h - 1.6], [-7.4, h], [-2.6, h], [-2.4, 1.65],
    [2.4, 1.65], [2.6, h], [7.4, h], [9, h - 1.6], [10, 0]])
  b.add(oxide, new THREE.ExtrudeGeometry(leaf, { depth: 7, bevelSize: 0.23, bevelThickness: 0.28, bevelSegments: 1 }), 0, deck, 19)
  for (const s of [-1, 1]) {
    b.add(recess, new THREE.CircleGeometry(1.55, 14), 5.6 * s, deck + 3.8, 26.31)
    b.add(paint, new THREE.CircleGeometry(1, 14), 5.6 * s, deck + 3.8, 26.36)
  }
  b.box(oxide, 0, deck - 0.15, -145, 6, 1.5, 12, 0.5)
  b.profile(oxide, [[140, deck], [140, deck + h - 0.25], [146, deck + h - 0.25], [150, deck]], 3.6, 0.25)
  b.add(dot, new THREE.CircleGeometry(1.24, 16), 0, deck + 3.7, -139.7)
}

export function makeSlide(port: number) {
  const b = new Batch()
  shell(b, port)
  sights(b)
  // Extractor, pin, worn rear cover shoulders and scalloped striker plate.
  b.box(oxide, 13, 38, port + 26, 2, 6.2, 17.8, 0.8)
  b.add(oil, new THREE.CylinderGeometry(1.65, 1.65, 1, 12).rotateZ(Math.PI / 2), 13.65, 38, port + 30)
  b.box(recess, 0, 34, rear, 18.5, 21, 1.6, 0.65)
  b.box(oxide, 0, 34, rear + 0.6, 16.4, 19.4, 1.95, 0.86)
  for (let i = 0; i < 7; i++) b.box(blue, 0, 26.7 + i * 1.65, rear + 1.67, 14, 0.68, 0.53, 0, -0.35)
  b.add(recess, new THREE.CircleGeometry(2.18, 18), 0, 40.5, rear + 1.62)
  b.add(oil, new THREE.CircleGeometry(1.35, 14), 0, 40.5, rear + 1.67)
  for (const s of [-1, 1]) b.box(blue, s * 10.15, 33.5, rear, 1, 17, 0.24)
  return b.geometry()
}
