import { Builder, generator } from '../../asylum.ts'
import { bodyRadius, galleryY, receptionZ } from '../../asylumLayout.ts'
import type { Foot } from './navigation.ts'
import type { Opening } from './plan.ts'

// A service flight outside the east face of records. Its lower passage
// runs back under the upper ward, joining the ground corridor before the
// second barred gate. The landing and corridor share a level turning bay.
export function returnStair(entry: Foot) {
  const top: Opening = { ...entry, dx: 1, dz: 0, half: 0.8 }
  const foot: Opening = { x: 1.6, y: 0, z: receptionZ - 14, dx: 1, dz: 0, half: 0.8 }
  const x0 = top.x + 1.6, x1 = x0 + 6.6, end = x1 + 2
  const near = foot.z, far = top.z
  const level = galleryY
  function sample(x: number, y: number, z: number, collide: boolean) {
    const margin = collide ? bodyRadius + 0.1 : 0
    if (x < foot.x - 0.68 || x > end - margin || z > near + 1 - margin || z < far - 1 + margin) return
    for (const door of [foot, top]) {
      if (Math.abs(y - door.y) < 0.21 && Math.abs(x - door.x) < 0.68 &&
          Math.abs(z - door.z) <= door.half - (collide ? bodyRadius : 0)) return door.y
    }
    let h = 0
    if (x < x1 + margin && z < near - 1 + margin) {
      if (z > far + 1 - margin || x < top.x + margin) return
      h = level * Math.min(1, Math.max(0, (x1 - x) / 6.6))
    } else if (x < foot.x + margin) return
    return Math.abs(h - y) <= 0.21 ? h : undefined
  }

  function build() {
    const b = new Builder(generator(446))
    const wall = (a: number, c: number, z: number, h: number) =>
      b.box('wall', [(a + c) / 2, h / 2, z], [c - a, h, 0.14])
    function slab(a: number, c: number, from: number, to: number, y: number, roof = false) {
      b.box(roof ? 'wall' : 'floor', [(a + c) / 2, y - 0.09, (from + to) / 2], [c - a, 0.18, to - from])
    }
    slab(top.x, x0, far - 1, far + 1, level)
    slab(top.x, end, far - 1, far + 1, level + 3, true)
    for (let i = 0; i < 22; i++) {
      const y = (21 - i) * level / 22, x = x0 + i * 0.3
      slab(x, x + 0.3, far - 1, far + 1, y)
      b.box('wood', [x, y - 0.02, far], [0.048, 0.04, 2])
      if (i % 3 === 0) for (const side of [-0.86, 0.86])
        b.box('iron', [x, y + 0.51, far + side], [0.04, 1.14, 0.04])
    }
    for (const side of [-0.86, 0.86])
      b.tube('wood', [x0, level + 0.94, far + side], [x1, 0.94, far + side], 0.049)
    slab(x1, end, far - 1, near - 1, 0)
    slab(foot.x, end, near - 1, near + 1, 0)
    slab(foot.x, end, near - 1, near + 1, 3.2, true)
    slab(x1, end, far + 1, near - 1, 3.2, true)
    wall(top.x, end, far - 1, level + 3)
    wall(top.x, x1, far + 1, level + 3)
    b.box('wall', [x1 + 1, 5, far + 1], [2, 3.6, 0.14])
    wall(foot.x, x1, near - 1, 3.2)
    wall(foot.x, end, near + 1, 3.2)
    b.box('wall', [end, 3.4, (near + far) / 2], [0.14, 6.8, near - far + 2])
    b.box('wall', [x1, 1.6, (near + far) / 2], [0.14, 3.2, near - far - 2])
    for (const s of [-1, 1]) {
      b.box('wood', [(foot.x + x1) / 2, 1.06, near + s * 0.92], [x1 - foot.x, 0.1, 0.08])
      for (let x = foot.x + 1; x < x1; x += 2.1)
        b.box('wood', [x, 1.5, near + s * 0.91], [0.088, 3, 0.11])
    }
    b.box('wall', [top.x, level + 2.6, far], [0.14, 0.8, 2])
    return b.sheets
  }
  return { top, foot, sample, build }
}
