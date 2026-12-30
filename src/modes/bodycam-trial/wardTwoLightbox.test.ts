import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { fitShelf, followFigure, lens, lightboxMetal, shelfHeight, type BaseBounds } from './wardTwoLightbox.ts'

// Hall-local bounds of the bottom metre of each carving (including the
// widest course of the stone base). The gallery relief is much shallower.
const corridor = 'Asylum corridor'
const plinth = { minX: 1.747, maxX: 2.143, minZ: -4.996, maxZ: -4.104 }
const relief = { minX: 2.6835, maxX: 2.7905, minZ: -8.786, maxZ: -7.894 }

for (const [name, bounds, path, wall, obstacle] of [
  [corridor, plinth, FOOTPRINT.x, HALL.wall, -2.45],
  ['Asylum', relief, 2.66, 2.93, -6.9],
] as const) {
  const shelf = fitShelf(name, bounds)
  if (!shelf) throw Error('No shelf in ' + name)
  const { position, normal, uv, color, index } = lightboxMetal(shelf)
  assert.equal(normal.length, position.length)
  assert.equal(color.length, position.length)
  assert.equal(uv.length * 3, position.length * 2)
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i * 3 < position.length))
  assert.ok(index.length > 0 && index.length < 3 * 2500)
  // Inspect every vertex of the actual turned hood, braces, feet and shelf.
  const clear = (u: number, v: number, w: number) => {
    const x = shelf.back - w, y = shelfHeight + v, z = shelf.z + u
    assert.ok(x > path + 0.02 && x < wall)
    assert.ok(y > 0.18 && y < 1.03)
    assert.ok(z > bounds.maxZ + 0.07 && z < obstacle - 0.05)
    assert.ok(Math.abs(u) <= shelf.length / 2 + 1e-6)
    assert.ok(w >= -1e-6 && w <= shelf.depth + 1e-6)
  }
  for (let i = 0; i < position.length; i += 3) clear(position[i], position[i + 1], position[i + 2])
  const { angle, thickness, centre } = shelf
  const d = thickness / 2 - 0.014
  for (const u of [-lens.width / 2, lens.width / 2]) {
    for (const v of [-lens.height / 2, lens.height / 2]) {
      clear(u * Math.cos(angle) + d * Math.sin(angle), lens.y + v,
        centre + d * Math.cos(angle) - u * Math.sin(angle))
    }
  }
  assert.ok(Math.cos(angle) > 0.9)
  if (name === corridor) assert.ok(Math.sin(angle) > 0.25)
}

assert.equal(fitShelf('Trial corridor', plinth), undefined)
for (const invalid of [
  { minX: 0 }, { maxX: HALL.wall }, { minX: plinth.maxX }, { maxZ: -3.28 },
  { minZ: -7 }, { minZ: -3.1 }, { maxZ: NaN }, { minX: -Infinity },
]) assert.equal(fitShelf(corridor, { ...plinth, ...invalid }), undefined)

function carving(base: BaseBounds = plinth) {
  return { name: 'Weathered stone figure', visible: true, base }
}
function hospital(...children: ReturnType<typeof carving>[]) {
  return { name: corridor, visible: true, children, shelves: 0 }
}

let measurements = 0, mounts = 0, removals = 0
const sync = followFigure((figure: ReturnType<typeof carving>) => {
  measurements++
  return figure.base
}, (parent: ReturnType<typeof hospital>, shelf) => {
  assert.equal(mounts, removals) // release the old mount before adding another
  assert.equal(parent.shelves++, 0)
  assert.ok(shelf.z > parent.children[0].base.maxZ)
  mounts++
  return () => {
    assert.equal(parent.shelves--, 1)
    removals++
  }
})

const first = hospital()
const scaffold = { ...hospital(carving()), name: 'Trial corridor' }
sync([])
sync([scaffold, first])
assert.equal(mounts, 0)
const late = carving()
first.children.push(late)
sync([first])
sync([scaffold, first])
assert.equal(first.shelves, 1)
assert.equal(measurements, 1)
first.children[0] = carving({ ...plinth, maxZ: -4.01 })
sync([first])
assert.equal(mounts, 2)
assert.equal(removals, 1)

const second = hospital(first.children[0])
sync([second])
assert.equal(first.shelves, 0)
assert.equal(second.shelves, 1)
second.children[0].visible = false
sync([second])
assert.equal(second.shelves, 0)
second.children[0] = carving({ ...plinth, maxZ: -2.5 })
sync([second])
assert.equal(second.shelves, 0)
second.children[0] = late
sync([second])
assert.equal(second.shelves, 1)
second.children.pop()
first.children[0].visible = true // the same carving was hidden in the second hall
sync([second])
assert.equal(second.shelves, 0)
sync([first])
first.visible = false
sync([first])
assert.equal(first.shelves, 0)
first.visible = true
sync([first])
assert.equal(first.shelves, 1)
sync([])
sync([])
assert.equal(first.shelves, 0)
assert.equal(mounts, removals)
