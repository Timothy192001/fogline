import assert from 'node:assert/strict'
import { buildAsylum, HALL } from './asylum.ts'
import { buildWardSidelights, fitsWardSidelights } from './wardSidelightGrilles.ts'

// Use the real batched buffers, including the two identical closed-door
// surrounds, with the same precision as the attributes read at mount.
const hall = buildAsylum()
const wood = new Float32Array(hall.get('wood')!.position)
const wall = new Float32Array(hall.get('wall')!.position)
assert.ok(fitsWardSidelights(wood, wall))
assert.ok(!fitsWardSidelights([], wall))
assert.ok(!fitsWardSidelights(wood, []))
for (const side of [-1, 1]) {
  const shifted = wood.slice()
  for (let i = 0; i < shifted.length; i += 3) {
    if (Math.abs(shifted[i] - side * 0.92) < 0.07 && Math.abs(shifted[i + 2] - HALL.far) < 0.11) {
      shifted[i] += 0.03
    }
  }
  assert.ok(!fitsWardSidelights(shifted, wall), 'a mismatched jamb must suppress both panels')
  const missing = wall.map((v, i) =>
    i % 3 === 2 && wall[i - 2] * side > 0 && Math.abs(v - HALL.far) < 0.001 ? v - 0.5 : v)
  assert.ok(!fitsWardSidelights(wood, missing), 'missing solid wall behind a grille')
}

const { position: p, index, uv, normal, color } = buildWardSidelights()
assert.equal(normal.length, p.length)
assert.equal(color.length, p.length)
assert.equal(uv.length, p.length / 3 * 2)
assert.ok(index.length > 0 && index.length % 3 === 0)
for (let i = 0; i < index.length; i += 3) {
  const side = Math.sign(p[3 * index[i]])
  for (const v of index.slice(i, i + 3)) {
    assert.equal(Math.sign(p[3 * v]), side, 'no triangle may bridge the doorway')
  }
}

const glass = hall.get('glass')!.position
const heights = glass.filter((_, i) => i % 3 === 1 && glass[i + 1] < HALL.far && glass[i + 1] > HALL.far - 1)
const glazingBar = Math.min(...heights) + (Math.max(...heights) - Math.min(...heights)) / 3
const inside: number[] = []
for (const side of [-1, 1]) {
  const xs: number[] = [], ys: number[] = [], bars = new Set<number>()
  let plate = -Infinity, barBack = Infinity, strap = false
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] * side, y = p[i + 1], z = p[i + 2]
    if (x < 0) continue
    xs.push(x)
    ys.push(y)
    assert.ok(x > 1.37 && x < HALL.wall - 0.09, 'clear plaster arch and side dado')
    assert.ok(y > 0.18 && y < 2.765, 'between skirting and header, below the transom')
    assert.ok(z >= HALL.far && z < -7.812 - 0.01, 'clear trolley tray and caster bay')
    if (uv[i / 3 * 2 + 1] === 0) {
      if (y < 0.21 || y > 2.7) plate = Math.max(plate, z)
      continue
    }
    if (x < 1.45 || x > 2.07) continue
    assert.ok(z > HALL.far + 0.09, 'clear the cap moulding')
    if (y > 0.22 && y < 0.25) {
      barBack = Math.min(barBack, z)
      if (normal[i] === 1) bars.add(x)
    } else if (Math.abs(y - glazingBar) < 0.025 && z > HALL.far + 0.145) strap = true
  }
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.7)
  assert.ok(Math.max(...ys) - Math.min(...ys) > 2.45)
  assert.ok(Number.isFinite(plate) && barBack - plate > 0.008, 'air behind the bars')
  assert.equal(bars.size, 5)
  assert.ok(strap, 'crossrail lines up with lower glazing bar')
  inside.push(Math.min(...xs))
}
assert.equal(inside[0], inside[1])
assert.ok(inside[0] + inside[1] >= 1.72, 'retain the whole opening between the jambs')
