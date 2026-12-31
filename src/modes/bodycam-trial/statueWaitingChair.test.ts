import assert from 'node:assert/strict'
import { FOOTPRINT, HALL, RIBS, buildAsylum } from './asylum.ts'
import { buildWaitingChair, chairFits, followFigure } from './statueWaitingChair.ts'
import { selectBay } from './stoneFigurePlacement.ts'
import { carveFigure } from './stoneFigureModel.ts'

const hall = buildAsylum()
const surfaces = [...hall.values()]
const spot = selectBay([{ name: 'Asylum corridor', surfaces }])
if (!spot) throw new Error('The corridor has no stone figure bay')
const { bay } = spot
const chair = buildWaitingChair(bay.z)
const { position, normal, uv, color, index } = chair
assert.ok(chairFits(chair, bay.z, surfaces))
assert.equal(position.length, normal.length)
assert.equal(position.length, color.length)
assert.equal(position.length * 2, uv.length * 3)
assert.ok(uv.every(u => u >= 0 && u <= 1))
assert.ok(color.every(c => c > 0 && Number.isFinite(c)))
assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i * 3 < position.length))
assert.ok(index.length % 3 === 0 && index.length / 3 < 1800)

// Use the actual outline of the plinth after the statue's quarter turn.
const stone = carveFigure(bay).position
let plinth = Infinity
for (let i = 0; i < stone.length; i += 3) {
  if (stone[i + 1] < 0.31) plinth = Math.min(plinth, bay.z + stone[i])
}
const rib = RIBS.find(z => z < bay.z)!
assert.equal(rib, -6.8)
const feet = new Map<string, number>()
let top = 0, seat = 0
for (let i = 0; i < position.length; i += 3) {
  const x = position[i], y = position[i + 1], z = position[i + 2]
  assert.ok(x > FOOTPRINT.x + 0.02 && x < HALL.wall - 0.056)
  assert.ok(z > rib + 0.135 + 0.25 && z < plinth - 0.25)
  assert.ok(y >= 0)
  top = Math.max(top, y)
  if (y === 0) {
    assert.equal(normal[i + 1], -1)
    const key = [x < bay.x ? 'aisle' : 'wall', z < -5.905 ? 'front' : 'back'].join(' ')
    feet.set(key, 1 + (feet.get(key) ?? 0))
  }
  if (y > 0.42 && y < 0.46 && normal[i + 1] === 1 && uv[i / 3 * 2 + 1] < 0.5) seat++
}
assert.ok(top > 0.81 && top < 0.91)
assert.equal(seat, 12)
assert.deepEqual(feet, new Map([['aisle front', 4], ['aisle back', 4], ['wall front', 4], ['wall back', 4]]))

// Insufficient support even though the triangle's bounding box contains
// all four feet. Also check a missing rib and an obstruction at arm height.
const wood = hall.get('wood')!
const floor = hall.get('floor')!
const partial = { position: [1.5, 0, -6.3, 2.3, 0, -6.3, 1.5, 0, -5.5] }
assert.equal(chairFits(chair, bay.z, [wood]), false)
assert.equal(chairFits(chair, bay.z, [wood, partial]), false)
assert.equal(chairFits(chair, bay.z, [floor]), false)
const obstruction = { position: [1.76, 0.59, -5.8, 1.76, 0.65, -5.7, 1.76, 0.65, -5.8] }
assert.equal(chairFits(chair, bay.z, [...surfaces, obstruction]), false)
assert.equal(chairFits(buildWaitingChair(-5.6), -5.6, surfaces), false)

// Ownership follows both identities. A swap can arrive without an empty
// frame, or the new hall can arrive a frame before its figure.
interface ObjectStub { name: string; visible: boolean; children: ObjectStub[] }
const node = (name: string, ...children: ObjectStub[]): ObjectStub => ({ name, visible: true, children })
const figure = () => node('Weathered stone figure')
const first = node('Asylum corridor'), second = node(first.name, figure())
const events: string[] = []
const sync = followFigure<ObjectStub>((owner, statue) => {
  assert.ok(owner.children.includes(statue))
  const label = owner === first ? 'a' : 'b'
  events.push('+' + label)
  return () => { events.push('-' + label) }
})
sync([node('Trial corridor', figure()), node('Asylum', figure())])
sync([first])
assert.deepEqual(events, [])
first.children.push(figure())
sync([first])
sync([first])
sync([second])
assert.deepEqual(events, ['+a', '-a', '+b'])
second.children[0].visible = false
sync([second])
second.children[0] = figure()
sync([second])
second.children.length = 0
sync([second])
sync([first])
sync([])
sync([])
assert.deepEqual(events, ['+a', '-a', '+b', '-b', '+b', '-b', '+a', '-a'])
console.log(`statue waiting chair: ok, ${index.length / 3} triangles`)
