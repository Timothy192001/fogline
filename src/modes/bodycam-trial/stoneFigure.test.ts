import assert from 'node:assert/strict'
import { carveFigure } from './stoneFigureModel.ts'
import { selectBay, type Building, type Surface } from './stoneFigurePlacement.ts'

// Small extracts of each builder's horizontal and vertical wall batches.
// Keep the tests independent of which Asylum module is checked out.
function panel(x: number, z0: number, z1: number, height: number, y = 0): Surface {
  return {
    position: [x, y, z0, x, y, z1, x, height, z1, x, height, z0],
    index: [0, 1, 2, 0, 2, 3],
  }
}
const floor = {
  position: [-5, 0, -12, 3, 0, -12, 3, 0, 4, -5, 0, -12, 3, 0, 4, -5, 0, 4],
}
const corridor: Building = {
  name: 'Asylum corridor',
  surfaces: [
    floor, panel(2.25, -19, 0.22, 3.5), panel(2.16, -19, 0.22, 1.1425, 1.0975),
    panel(2.05, -6.9, -6.7, 3.5), panel(1.93, -3.38, -3.12, 2.23, 2.03),
  ],
}
const gallery: Building = {
  name: 'Asylum',
  surfaces: [
    floor, panel(2.93, -9.8, -7.6, 3.8), panel(2.807, -9.8, -7.6, 1.152, 1.078),
    panel(2.8265, -7.64, -7.56, 3.54), panel(2.58, -9.4, -9.1, 2.3, 2.12),
  ],
}
const blocked = (building: Building, obstruction: Surface): Building =>
  ({ ...building, surfaces: [...building.surfaces, obstruction] })

// No guessed position during loading, on texture failure or in the blockout.
assert.equal(selectBay([]), undefined)
assert.equal(selectBay([{ ...corridor, name: 'Trial corridor' }]), undefined)
assert.equal(selectBay([{ ...gallery, surfaces: [] }]), undefined)
assert.equal(selectBay([{ ...gallery, surfaces: [floor] }]), undefined)
assert.equal(selectBay([{ ...corridor, surfaces: corridor.surfaces.slice(1) }]), undefined)
assert.equal(selectBay([{ ...corridor, surfaces: [floor, panel(2.25, -6, -4.45, 3.5)] }]), undefined)

// Select exactly one owner, independent of layout arrival order. A doorway
// crossing the plinth, or even a bracket at the raised fist, vetoes the bay.
const door = blocked(corridor, panel(1.98, -5, -4, 2.15))
const bracket = blocked(gallery, panel(2.72, -7.85, -7.73, 2.28, 2.17))
assert.equal(selectBay([door, bracket]), undefined)
assert.equal(selectBay([door, gallery])?.building, gallery)
assert.equal(selectBay([gallery, corridor])?.building, corridor)
assert.equal(selectBay([corridor, gallery])?.building, corridor)
assert.equal(selectBay([corridor, { ...corridor }])?.building, corridor)

for (const building of [corridor, gallery]) {
  const spot = selectBay([building])
  if (!spot) throw new Error(`No spot in ${building.name}`)
  const { bay } = spot
  const main = building === corridor
  const { position, color, index, uv } = carveFigure(bay)
  assert.ok(index.length / 3 > 5000 && index.length / 3 <= 14000)
  assert.equal(position.length, color.length)
  assert.equal(uv.length * 3, position.length * 2)
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && 3 * i < position.length))
  assert.ok(color.every(v => v > 0 && v < 2))
  assert.ok(uv.every(Number.isFinite))
  let high = 0, low = Infinity, hand = 0, cross = 0, ridges = 0, grooves = 0
  for (let i = 0; i < position.length; i += 3) {
    const x = bay.x - position[i + 2], y = position[i + 1], z = bay.z + position[i]
    high = Math.max(high, y)
    low = Math.min(low, y)
    // Measure every vertex after rotation, against movement limits,
    // woodwork, door jambs, cross beams, lamps, and the reception bench.
    if (main) {
      assert.ok(x >= 1.68 + 0.04 && x <= 2.16 - 0.01)
      assert.ok(z > -6.7 + 1 && z < -3.38 - 0.25)
      assert.ok(z > -8 + 2 && z < 0.22 - 3)
    } else {
      assert.ok(x >= 2.66 + 0.015 && x <= (y <= 1.16 ? 2.807 : 2.8265) - 0.005)
      assert.ok(z > -9.1 + 0.05 && z < -6.9 - 0.45)
      assert.ok(z < -3 - 0.88 - 3)
    }
    if (y > 2.16 && y < 2.28 && position[i] > 0.44 && x < bay.wall - (main ? 0.45 : 0.23)) hand++
    if (y > 2.35 && position[i] > 0.74) cross++
    if (y > 2.26) assert.ok(position[i] < 0.15 || position[i] > 0.38)
    if (y > 1.4 && y < 2.1 && position[i] > 0.25 && x < bay.x) {
      if (color[i] > 0.55) ridges++
      if (color[i] < 0.08) grooves++
    }
  }
  assert.equal(low, 0)
  assert.ok(high > 2.58 && high < 2.65)
  assert.ok(hand > 40 && cross > 8)
  assert.ok(ridges > 12 && grooves > 12)
}
