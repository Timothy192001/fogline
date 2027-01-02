import assert from 'node:assert/strict'
import { buildAsylum, FOOTPRINT, HALL } from './asylum.ts'
import { buildFloorSlats, gratePosition, tileSize, wornTimber } from './statueFloorSlats.ts'
import { buildWaitingChair, followFigure } from './statueWaitingChair.ts'
import { selectBay } from './stoneFigurePlacement.ts'

const hall = buildAsylum()
const spot = selectBay([{ name: 'Asylum corridor', surfaces: [...hall.values()] }])
if (!spot) throw new Error('No figure in the asylum')
const anchor = { ...spot.bay, y: 0 }
const at = gratePosition(anchor)
if (!at) throw new Error('Missing grate at the corridor figure')
assert.equal(gratePosition({ ...anchor, y: 0.1 }), undefined)
assert.equal(gratePosition({ ...anchor, x: -anchor.x }), undefined)
assert.equal(gratePosition({ ...anchor, z: -8.34 }), undefined)

const { position: p, normal, color, index, uv } = buildFloorSlats()
assert.equal(normal.length, p.length)
assert.equal(color.length, p.length)
assert.equal(uv.length * 3, p.length * 2)
assert.ok(uv.every(v => v >= 0 && v <= 1))
assert.ok(index.length % 3 === 0 && index.length < 1500)
assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i * 3 < p.length))
const chair = buildWaitingChair(anchor.z).position
const chairFront = Math.max(...chair.filter((_, i) => i % 3 === 2))
const shelfFront = HALL.wall - 0.016 - 0.43 // deepest projection of the optional lightbox
for (let i = 0; i < p.length; i += 3) {
  const x = at.x + p[i], z = at.z + p[i + 2]
  assert.ok(x > 0.65 && x < FOOTPRINT.x - 0.18 && x < shelfFront - 0.3)
  assert.ok(z > chairFront + 1 && z > anchor.z && z < -2.9)
  assert.ok(p[i + 1] > 0 && p[i + 1] < 0.003)
  assert.ok(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-6)
}

// Intersect the finished triangles with lines across the grate. Count the
// openings between boards, including the narrow ones next to each rail.
function cut(z: number) {
  const strips: number[][] = []
  const bed: number[][] = []
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3
    assert.ok((p[b + 2] - p[a + 2]) * (p[c] - p[a]) > (p[b] - p[a]) * (p[c + 2] - p[a + 2]))
    const xs: number[] = []
    for (const [s, t] of [[a, b], [b, c], [c, a]]) {
      if ((p[s + 2] > z) === (p[t + 2] > z)) continue
      xs.push(p[s] + (p[t] - p[s]) * (z - p[s + 2]) / (p[t + 2] - p[s + 2]))
    }
    if (!xs.length) continue
    const spans = color[a] < 0.05 ? bed : strips
    spans.push([Math.min(...xs), Math.max(...xs)])
  }
  function merge(spans: number[][]) {
    const result: number[][] = []
    for (const [lo, hi] of spans.sort((a, b) => a[0] - b[0])) {
      const last = result.at(-1)
      if (last && last[1] >= lo - 1e-7) last[1] = Math.max(last[1], hi)
      else result.push([lo, hi])
    }
    return result
  }
  return { boards: merge(strips), backing: merge(bed) }
}

for (const z of [-0.462, -0.172, 0, 0.127, 0.466]) {
  const { boards, backing } = cut(z)
  assert.equal(boards.length, 8)
  assert.equal(backing.length, 1)
  assert.ok(Math.abs(backing[0][0] - boards[0][1]) < 1e-7)
  assert.ok(Math.abs(backing[0][1] - boards[7][0]) < 1e-7)
  const widths = boards.slice(1, -1).map(([a, b]) => b - a)
  assert.ok(widths.every(w => w > 0.045 && w < 0.07))
  assert.ok(Math.max(...widths) - Math.min(...widths) > 0.006)
  for (let i = 1; i < boards.length; i++) {
    const gap = boards[i][0] - boards[i - 1][1]
    assert.ok(gap > 0.019 && gap < 0.056)
  }
}
const intact = cut(-0.514).boards, chipped = cut(0.514).boards
assert.equal(intact.length, 1)
assert.equal(chipped.length, 1)
assert.ok(chipped[0][0] > intact[0][0] + 0.055)
assert.equal(chipped[0][1], intact[0][1])
const tile = wornTimber()
assert.equal(tile.length, tileSize * tileSize * 4)
assert.deepEqual(wornTimber(), tile)

// Exercise the same identity tracker the module uses. A replacement hall
// can arrive with its figure already installed, or wait for it for a frame.
interface Node { name: string; visible: boolean; children: Node[] }
const node = (name: string, ...children: Node[]): Node => ({ name, visible: true, children })
const figure = () => node('Weathered stone figure')
const first = node('Asylum corridor', figure()), second = node(first.name)
const active = new Set<Node>()
let mounts = 0
const sync = followFigure<Node>((owner, statue) => {
  assert.equal(active.size, 0)
  assert.ok(owner.children.includes(statue))
  active.add(owner)
  mounts++
  return () => { assert.ok(active.delete(owner)) }
})
sync([first])
sync([first])
assert.equal(mounts, 1)
sync([second])
assert.equal(active.size, 0)
second.children.push(figure())
sync([second])
sync([first])
assert.deepEqual([...active], [first])
first.children.length = 0
sync([first])
assert.equal(active.size, 0)
sync([second])
sync([])
sync([])
assert.equal(active.size, 0)
assert.equal(mounts, 4)
console.log('statue floor slats: ok')
