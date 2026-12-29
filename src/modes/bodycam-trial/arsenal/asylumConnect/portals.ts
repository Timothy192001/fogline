import { Builder, generator } from '../../asylum.ts'
import { BufferGeometry, Float32BufferAttribute, Mesh, type Object3D } from 'three'
import type { Opening } from './plan.ts'

// The gallery is already batched by finish, including its glazed leaves.
// Cut only faces in the wall thickness. Preserve the UVs, wear, normals
// and vertex colours of boards which run across the new doorway.
function cut(source: BufferGeometry, doors: readonly Opening[]) {
  const index = source.index
  if (!index) return
  const attrs = Object.entries(source.attributes)
  let values: number[][] | undefined
  const original = source.attributes.position.array
  const position = attrs.findIndex(([name]) => name === 'position')
  let pos: ArrayLike<number> = original
  const triangles: number[] = []
  let changed = false
  function split(poly: number[], axis: number, limit: number, sign: number) {
    const inside: number[] = [], outside: number[] = []
    let a = poly[poly.length - 1]
    for (const b of poly) {
      const da = (pos[3 * a + axis] - limit) * sign
      const db = (pos[3 * b + axis] - limit) * sign
      if ((da < 0) !== (db < 0)) {
        const t = da / (da - db), v = pos.length / 3
        if (!values) {
          values = attrs.map(([, attr]) => Array.from(attr.array))
          pos = values[position]
        }
        for (let k = 0; k < attrs.length; k++) {
          const size = attrs[k][1].itemSize, data = values[k]
          for (let c = 0; c < size; c++) {
            const start = data[a * size + c]
            data.push(start + (data[b * size + c] - start) * t)
          }
        }
        inside.push(v)
        outside.push(v)
      }
      ;(db < 0 ? outside : inside).push(b)
      a = b
    }
    for (let j = 2; j < outside.length; j++) triangles.push(outside[0], outside[j - 1], outside[j])
    return inside
  }

  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    let clipped = false
    for (const door of doors) {
      const depth = door.dx ? 0 : 2, side = 2 - depth
      const plane = door.dx ? door.x : door.z, centre = door.dx ? door.z : door.x
      if (Math.abs(pos[3 * a + depth] - plane) > 0.35 ||
          Math.abs(pos[3 * b + depth] - plane) > 0.35 ||
          Math.abs(pos[3 * c + depth] - plane) > 0.35) continue
      const left = centre - door.half, right = centre + door.half, top = door.y + 2.25
      if (Math.max(pos[3 * a + side], pos[3 * b + side], pos[3 * c + side]) <= left ||
          Math.min(pos[3 * a + side], pos[3 * b + side], pos[3 * c + side]) >= right ||
          Math.max(pos[3 * a + 1], pos[3 * b + 1], pos[3 * c + 1]) <= door.y + 0.001 ||
          Math.min(pos[3 * a + 1], pos[3 * b + 1], pos[3 * c + 1]) >= top) continue
      let poly = split([a, b, c], side, left, 1)
      poly = split(poly, side, right, -1)
      poly = split(poly, 1, top, -1)
      split(poly, 1, door.y - 0.005, 1)
      clipped = changed = true
      break
    }
    if (!clipped) triangles.push(a, b, c)
  }
  if (!changed) return
  const result = new BufferGeometry()
  result.setIndex(triangles)
  attrs.forEach(([name, attr], i) => {
    result.setAttribute(name, new Float32BufferAttribute(values?.[i] ?? attr.array, attr.itemSize))
  })
  return result
}

export function openDoors(hall: Object3D, doors: readonly Opening[], gallery = true) {
  const originals = new Map<Mesh, BufferGeometry>()
  if (doors.length) for (const mesh of hall.children) {
    if (!(mesh instanceof Mesh) || gallery && mesh.userData.bodycamNoCollide === undefined) continue
    const next = cut(mesh.geometry, doors)
    if (!next) continue
    originals.set(mesh, mesh.geometry)
    mesh.geometry = next
  }
  return () => {
    for (const [mesh, original] of originals) {
      mesh.geometry.dispose()
      mesh.geometry = original
    }
    originals.clear()
  }
}


// Reuse the corridor's timber scans, with one additional batch for all
// lintels, rebated jambs, plinth blocks and flush threshold strips.
export function frameDoors(hall: Object3D, doors: readonly Opening[]) {
  const wood = hall.getObjectByName('Asylum wood')
  if (!(wood instanceof Mesh) || !doors.length) return
  const b = new Builder(generator(618))
  for (const door of doors) {
    const w = door.half
    b.place([door.x, door.y, door.z], Math.atan2(-door.dx, -door.dz), () => {
      b.box('wood', [0, 0.006, 0], [2 * w, 0.012, 0.46], 0.004, 0.7)
      for (const side of [-1, 1]) {
        b.box('wood', [side * (w + 0.035), 1.12, 0.075], [0.11, 2.24, 0.44], 0.008, 0.75)
        b.box('wood', [side * (w + 0.06), 1.12, 0.292], [0.15, 2.24, 0.05], 0.012)
        b.box('wood', [side * (w + 0.065), 0.13, 0.3], [0.17, 0.26, 0.083], 0.009, 0.65)
      }
      b.box('wood', [0, 2.275, 0.072], [2 * w + 0.28, 0.115, 0.47], 0.009)
      b.box('wood', [0, 2.34, 0.29], [2 * w + 0.37, 0.042, 0.103], 0.008, 1.25)
    })
  }
  const data = b.sheets.get('wood')!
  const geometry = new BufferGeometry()
  for (const name of ['position', 'normal', 'uv', 'color'] as const)
    geometry.setAttribute(name, new Float32BufferAttribute(data[name], name === 'uv' ? 2 : 3))
  geometry.setIndex(data.index)
  const frames = new Mesh(geometry, wood.material)
  frames.name = 'Asylum wood'
  frames.receiveShadow = true
  hall.add(frames)
  return () => {
    frames.removeFromParent()
    geometry.dispose()
  }
}

export function attachAnnex(hall: Object3D, sheets: Builder['sheets']) {
  const batches: Mesh[] = []
  for (const [surface, sheet] of sheets) {
    const original = hall.getObjectByName('Asylum ' + surface)
    if (!(original instanceof Mesh)) continue
    const geometry = new BufferGeometry()
    for (const name of ['position', 'normal', 'uv', 'color'] as const)
      geometry.setAttribute(name, new Float32BufferAttribute(sheet[name], name === 'uv' ? 2 : 3))
    geometry.setIndex(sheet.index)
    const batch = new Mesh(geometry, original.material)
    batch.name = original.name
    batch.userData.bodycamNoCollide = false
    batch.receiveShadow = true
    batch.castShadow = surface !== 'floor' && surface !== 'paper'
    batches.push(batch)
    hall.add(batch)
  }
  return () => {
    for (const batch of batches) {
      batch.removeFromParent()
      batch.geometry.dispose()
    }
  }
}
