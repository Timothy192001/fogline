import assert from 'node:assert/strict'
import { buildAsylum } from './asylum.ts'
import { carveFigure } from './stoneFigureModel.ts'
import { selectBay } from './stoneFigurePlacement.ts'
import { followFigure, glassRows, size, windowFinish, windowMesh } from './statueWindow.ts'

const building = { name: 'Asylum corridor', surfaces: [...buildAsylum().values()] }
const spot = selectBay([building])
if (!spot) throw new Error('Missing stone figure bay')
const carving = carveFigure(spot.bay).position
const { x, z }: { x: number; z: number } = spot.bay
const figure = { name: 'Weathered stone figure', visible: true, position: { x, y: 0, z } }
const hall = { name: building.name, visible: true, position: { x: 0, y: 0, z: 0 }, children: [figure] }
const gallery = { ...hall, name: 'Asylum', children: [{ ...figure, position: { x: 2.737, y: 0, z: -8.34 } }] }

let live = 0, added = 0, removed = 0
const sync = followFigure<typeof hall>((root, bay, at) => {
  assert.equal(++live, 1)
  added++
  assert.equal(at, root.children[0].position.z)
  const data = windowMesh(bay)
  const { position, index, color, uv } = data
  assert.equal(position.length, color.length)
  assert.equal(position.length * 2, uv.length * 3)
  assert.ok(uv.every(v => v >= 0 && v <= 1))
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && 3 * i < position.length))
  assert.ok(index.length / 3 < 200)
  let front = Infinity
  for (let i = 0; i < position.length; i += 3) {
    const along = at + position[i], height = position[i + 1], depth = position[i + 2]
    assert.ok(depth > 0.002 && depth <= 0.075)
    assert.ok(height > 1.16 && height < 2.86) // above the chair rail, below the pipes
    front = Math.min(front, bay.wall - depth)
    if (root.name === 'Asylum corridor') {
      assert.equal(bay.wall, 2.25)
      assert.ok(along > -6.7 && along < -3.38 - 0.2)
    } else {
      assert.equal(bay.wall, 2.93)
      assert.ok(along > -9.08 && along < -7.64)
    }
  }
  if (root.name === 'Asylum corridor') {
    for (let i = 0; i < carving.length; i += 3) {
      assert.ok(x - carving[i + 2] < front - 0.02)
    }
  }
  return () => { removed++; live-- }
})

// Loading, absent sibling, hidden carving, and a lookalike outside the bay.
sync([])
sync([{ ...hall, children: [] }, { ...hall, name: 'Trial corridor' }])
sync([{ ...hall, visible: false }])
sync([{ ...hall, children: [{ ...figure, visible: false }] }])
for (const position of [{ x: 2.23, y: 0, z }, { x, y: 0, z: -3.8 }, { x, y: 0, z: NaN }]) {
  sync([{ ...hall, children: [{ ...figure, position }] }])
}
assert.equal(added, 0)
sync([hall])
for (let i = 0; i < 90; i++) sync([hall, gallery])
assert.equal(added, 1)
hall.children.length = 0
sync([hall])
assert.equal(live, 0)
hall.children.push({ ...figure })
sync([hall])
hall.children[0] = { ...figure, position: { x, y: 0, z: z - 0.1 } }
sync([hall])
assert.equal(added, 3)
for (let i = 0; i < 5; i++) {
  sync([gallery])
  sync([hall])
  sync([{ ...hall }])
}
sync([])
sync([])
assert.equal(added, 18)
assert.equal(removed, added)
assert.equal(live, 0)

// Dark lower diamonds, chalk concentrated beside the raised arm, and
// continuous diagonals in both directions across the lower right opening.
const tile = windowFinish()
assert.equal(tile.length, size * size * 4)
function sample(u: number, v: number) {
  return tile[4 * (Math.floor(u * size / 6) + size * Math.floor(v * glassRows / 5))]
}
for (let i = 0; i < 80; i++) {
  const t = i / 80
  assert.ok(sample(5 + t, t) > 10)
  assert.ok(sample(5 + t, 1 - t) > 10)
}
for (let i = 0; i < 6; i++) assert.ok(sample(i + 0.5, 1) < 20)
assert.ok(sample(5.5, 2) > 30 && sample(5.5, 3) > 30)
