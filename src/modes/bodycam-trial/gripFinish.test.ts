import assert from 'node:assert/strict'
import { registerBodycamModule } from './modules/gripFinish.ts'

type Host = Parameters<typeof registerBodycamModule>[0]
type Root = Host['camera']['children'][number]
type Part = Parameters<Parameters<Root['traverse']>[0]>[0]

function mesh(name: string, values: number[], x: number[] = []) {
  const color = { itemSize: 3, array: new Float32Array(values), needsUpdate: false }
  const position = { getX: (i: number) => x[i] ?? 0 }
  return { name, isMesh: true, geometry: { attributes: { color, position } } }
}

function root(name: string, ...parts: Part[]): Root {
  return { name, traverse(visit) { parts.forEach(visit) } }
}

function setup(...children: Root[]) {
  let hooks!: Parameters<Host['register']>[0]
  registerBodycamModule({ camera: { children }, register(value) { hooks = value } })
  assert.ok(hooks.order > 20)
  return hooks
}

// Linear values from pistolModel's merged batches, including both sight paints.
const hide = [0.02315, 0.02315, 0.02029]
const pad = [0.01033, 0.01096, 0.01161]
const cloth = [0.0382, 0.04092, 0.0319]
const steel = [0.03689, 0.04817, 0.05781]
const edge = [0.12477, 0.13563, 0.14703]
const front = [0.45079, 0.57112, 0.25818]
const rear = [0.75294, 0.76052, 0.6105]
const trigger = mesh('Trigger hand', [...hide, ...pad])
const support = mesh('Support hand', [...hide, ...pad])
const left = mesh('Sleeve', [...cloth, ...pad])
const right = mesh('Sleeve', [...cloth, ...pad])
const slide = mesh('Pistol slide', [...steel, ...edge, ...edge, ...edge, ...front, ...rear, ...rear],
  [14, 10.5, -11.675, 12.325, 0, 7, -7])
const frame = mesh('Pistol frame', [...pad, ...steel])
const mag = mesh('Pistol magazine', [...pad, ...steel])
const selected = [trigger, support, left, right, slide, frame, mag].map(m => m.geometry.attributes.color)
const original = selected.map(c => c.array.slice())

const other = mesh('Trigger hand', hide)
const unrelated = mesh('Support hand detail', hide)
const group = { ...mesh('Sleeve', cloth), isMesh: false }
const rgba = mesh('Pistol frame', [...pad, 1])
rgba.geometry.attributes.color.itemSize = 4
const viewmodel = root('Separate viewmodel', other)
const absent = setup(viewmodel)
absent.onInit()
absent.dispose()
const hooks = setup(viewmodel, root('Bodycam pistol',
  trigger, support, left, right, slide, frame, mag, unrelated, group, rgba,
  { name: 'Sleeve', isMesh: true, geometry: { attributes: {} } }))
hooks.onInit()
for (const m of [other, unrelated, group, rgba]) assert.equal(m.geometry.attributes.color.needsUpdate, false)
assert.deepEqual(other.geometry.attributes.color.array, new Float32Array(hide))

for (const [i, color] of selected.entries()) {
  assert.ok(color.needsUpdate)
  assert.ok(color.array.every((v, j) => v > 0 && v <= original[i][j]))
  assert.ok(color.array[0] < original[i][0])
  color.needsUpdate = false
}
const [hand, offhand, sleeve, secondSleeve, upper, lower, magazine] = selected.map(c => c.array.slice())
assert.deepEqual(hand, offhand)
assert.deepEqual(sleeve, secondSleeve)
assert.ok(hand[1] > hand[4] * 1.5 && hand[1] < hide[1] / 2)
assert.ok(sleeve[1] < hand[1] && sleeve[1] > sleeve[4])
assert.deepEqual(upper.slice(12), original[4].slice(12))
assert.deepEqual(upper.slice(6, 9), upper.slice(9, 12))
// Only the narrow rails glint. The top plate has the same source RGB.
assert.ok(upper[7] > Math.max(upper[1], upper[4], lower[4], magazine[4]) * 2)
assert.ok(upper[4] < hand[1])

hooks.onInit()
assert.deepEqual(selected.map(c => c.array), [hand, offhand, sleeve, secondSleeve, upper, lower, magazine])
assert.ok(selected.every(c => !c.needsUpdate))
hooks.dispose()
assert.deepEqual(selected.map(c => c.array), original)
assert.ok(selected.every(c => c.needsUpdate))
for (const c of selected) c.needsUpdate = false
hooks.dispose()
assert.ok(selected.every(c => !c.needsUpdate))
