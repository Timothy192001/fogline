import * as THREE from 'three'
import { Batch, type Outline } from './batch.ts'
import { blue, mould, oil, oxide, panel, recess, rub } from './finish.ts'
import { baseDepth, bore, seatDepth, type Layout } from './profile.ts'

function barrel(b: Batch, port: number) {
  // Barrel stays with the receiver as the port opens. The crown is below
  // the face of the slide, with a dark inner wall and a deep bore stop.
  const end = -155.9, length = port - end
  b.add(blue, new THREE.CylinderGeometry(7.1, 7.1, length, 28, 1, true), 0, bore, end + length / 2, Math.PI / 2)
  b.add(oil, new THREE.RingGeometry(5.3, 7.1, 28).rotateY(Math.PI), 0, bore, end)
  b.add(rub, new THREE.RingGeometry(4.65, 5.3, 28).rotateY(Math.PI), 0, bore, end + 0.14)
  b.add(recess, new THREE.CylinderGeometry(4.65, 4.65, 32, 28, 1, true, 0, -Math.PI * 2), 0, bore, end + 16, Math.PI / 2)
  b.add(recess, new THREE.CircleGeometry(4.66, 28).rotateY(Math.PI), 0, bore, end + 32)
  for (const z of [-151, -145]) b.add(oil, new THREE.CylinderGeometry(7.17, 7.17, 1.15, 28, 1, true), 0, bore, z, Math.PI / 2)
  b.box(recess, 0, 29, port + 17, 22, 8, 78)
  b.box(oil, 1, 38.8, port - 0.9, 19.6, 16.7, 31, 2.6)
  b.box(blue, 1, 47.1, port - 0.5, 12.2, 0.52, 28, 0.2)
  b.box(rub, 7.15, 46.8, port - 0.5, 0.43, 0.55, 26)
  b.box(oxide, 1, 39, port + 14, 19.5, 14.5, 1.7, 0.65)
}

function light(b: Batch) {
  b.box(oxide, 0, -5.6, -115, 24, 19.6, 63, 4.6)
  b.box(mould, 0, -8, -91, 24.7, 12, 13, 2)
  for (const s of [-1, 1]) {
    b.box(panel, s * 12, -5.4, -88, 4.1, 10, 15, 1.8)
    b.box(blue, s * 11.7, 1.7, -113, 2.6, 5.6, 40, 1.2)
    b.add(oxide, new THREE.CylinderGeometry(3, 3, 1, 14).rotateZ(Math.PI / 2), s * 13, 1.5, -111)
  }
  b.add(blue, new THREE.CylinderGeometry(11, 11.7, 40, 20), 0, -7, -132, Math.PI / 2)
  for (let i = 0; i < 4; i++) b.add(oxide, new THREE.CylinderGeometry(12, 12, 2, 20), 0, -7, -154 + i * 4, Math.PI / 2)
  b.add([0x9fa9b0, 0.16, 0.52, 0, 0.16], new THREE.CircleGeometry(9.8, 20).rotateY(Math.PI), 0, -7, -155.1)
}

export function makeFrame(spec: Layout) {
  const b = new Batch()
  const { rake, port, seatZ, seatY, feed } = spec
  barrel(b, port)
  // Undercut guard with a rounded inside corner at the middle finger.
  b.profile(mould, [[-31, 20], [145, 20], [147, 8], [141, 5], [81, 4], [75, -1],
    [70, -24], [64, -29], [32, -29], [25, -26], [19, -21], [11, -13], [-18, 3],
    [-34, 8], [-36, 11]], 18, 1.4, 0, [[29, 0], [66, 0], [64, -17], [60, -23],
    [34, -23], [28, -19], [26, -13]])
  b.profile(mould, [[-30, 20], [148, 20], [149, 10], [142, 6], [81, 5], [70, 3],
    [27, 2], [18, -3], [-20, 5], [-34, 9]], 25.2, 1.25)
  b.box(oxide, 0, 21.6, -58, 24, 1.45, 176)
  for (const s of [-1, 1]) {
    b.box(oil, s * 12.2, 21.64, -15, 0.9, 0.7, 87)
    for (const [z, y, r] of [[-46, 10, 2.3], [-69, 13, 3.6], [7, 11, 1.8]]) {
      b.add(oxide, new THREE.CylinderGeometry(r, r, 1.6, 14).rotateZ(Math.PI / 2), s * 12.1, y, z)
      b.add(blue, new THREE.CylinderGeometry(r * 0.67, r * 0.67, 1.7, 14).rotateZ(Math.PI / 2), s * 12.15, y, z)
    }
  }
  b.profile(blue, [[8, 18], [39, 18], [42, 15], [26, 14], [21, 11], [9, 11]], 2.7, 0.6, -13)
  for (let i = 0; i < 3; i++) b.box(oil, -14.45, 12.2 + 2 * i, -16, 0.7, 0.72, 13)

  // Both the front strap and the flared toe follow the animated magazine.
  const strap = (depth: number, forward: number): [number, number] => {
    const d = depth + feed
    return [forward * Math.cos(rake) - seatZ - d * Math.sin(rake),
      seatY + forward * Math.sin(rake) - d * Math.cos(rake)]
  }
  const outline: Outline = [[-29, 11], [16, 12], [24, -15], strap(33, 19), strap(61, 19),
    strap(71, 20), strap(71, -15.5), strap(64, -16), strap(34, -20), [-19, 1]]
  b.profile(mould, outline, 23.6, 1.9)
  for (const s of [-1, 1]) {
    b.profile(panel, [strap(16, 8), strap(24, 15), strap(61, 15), strap(67, 11),
      strap(67, -12), strap(56, -14), strap(23, -16)], 3.3, 1.1, s * 11.6)
  }
  for (const [d, width, h, depth] of [[70, 27, 5, 36], [seatDepth, 24, 1, 34]]) {
    const [x, y] = strap(d, 2)
    b.box(d === seatDepth ? recess : mould, 0, y, -x, width, h, depth, h * 0.4, -rake)
  }
  light(b)
  return b.geometry()
}

export function makeTrigger() {
  const b = new Batch()
  b.profile(oxide, [[-4, 5], [3, 5], [-1, -5], [-2, -10], [0, -15], [3, -18],
    [0, -19], [-5, -15], [-7, -8]], 6.7, 0.74)
  b.profile(blue, [[-1, -1], [1, -4], [0, -9], [2, -16], [-4, -12]], 1.8, 0.28)
  return b.geometry()
}

export function makeRelease() {
  const b = new Batch()
  b.box(oxide, 0, 0, 0, 5, 9.5, 10, 1.7)
  for (let i = -2; i <= 2; i++) b.box(blue, -2.55, i * 1.4, 0, 0.61, 0.58, 6.6)
  return b.geometry()
}

export function makeMagazine(feed: number) {
  const b = new Batch()
  b.box(blue, 0, -feed - 37, 0, 19.6, 74, 29, 3.4)
  for (const s of [-1, 1]) {
    b.box(oil, s * 7.2, -feed + 0.5, 3, 3, 7, 20, 1)
    b.box(oxide, s * 9.62, -feed - 39, -6, 1.25, 63, 3.5, 0.6)
    for (let i = 0; i < 5; i++) {
      b.add(recess, new THREE.CircleGeometry(1.55, 10).rotateY(s * Math.PI / 2), s * 9.86, -feed - 15 - i * 12, 6)
    }
  }
  b.box(mould, 0, -feed - (seatDepth + baseDepth) / 2, -2, 26, baseDepth - seatDepth, 35, 2)
  b.box(panel, 0, -feed - baseDepth, -2, 20, 0.7, 30, 0.24)
  for (const s of [-1, 1]) b.box(oxide, s * 12.95, -feed - 75, -1, 0.45, 0.8, 31)
  return b.geometry()
}
