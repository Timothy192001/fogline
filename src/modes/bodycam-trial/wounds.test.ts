import assert from 'node:assert/strict'
import { MOST, Wounds, grown, trace, wound, woundBody, type Hide, type Ray, type Vec } from './wounds.ts'

/** Closed box, wound outwards, driven by one bone. */
function box(centre: Vec, size: Vec, bone: number): Hide {
  const points: number[] = []
  for (let k = 0; k < 8; k++) for (let i = 0; i < 3; i++) points.push(centre[i] + (k >> i & 1 ? 0.5 : -0.5) * size[i])
  const faces = [[0, 2, 1, 3], [4, 5, 6, 7], [0, 1, 4, 5], [2, 6, 3, 7], [0, 4, 2, 6], [1, 3, 5, 7]]
  const index = faces.flatMap(([a, b, c, d]) => [a, b, c, b, d, c])
  return { points: new Float32Array(points), index, bone: new Array(8).fill(bone) }
}
const join = (a: Hide, b: Hide): Hide => ({
  points: new Float32Array([...a.points, ...b.points]),
  index: [...Array.from(a.index), ...Array.from(b.index, i => i + a.points.length / 3)],
  bone: [...Array.from(a.bone), ...Array.from(b.bone)],
})
const near = (a: Vec, b: Vec) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-5, `${a} is not ${b}`))
const chest = box([0, 1.3, 0], [0.4, 0.5, 0.24], 0)
const shot = (x: number, y: number): Ray => ({ from: [x, y, 4], way: [0, 0, -1] })

// In at the front, out at the back.
{
  const hit = trace(chest, [shot(0.07, 1.36)])!
  near(hit.entry.at, [0.07, 1.36, 0.12])
  near(hit.exit!.at, [0.07, 1.36, -0.12])
  near(hit.entry.out, [0, 0, 1])
  near(hit.exit!.out, [0, 0, -1])
  assert.equal(hit.miss, 0)
  assert.ok(Math.abs(hit.entry.distance - 3.88) < 1e-5)
}

// Just outside the skin it marks the nearest edge, on the near side.
{
  const graze = trace(chest, [shot(0.2 + 0.03, 1.55)])!
  near(graze.entry.at, [0.2, 1.55, 0.12])
  near(graze.entry.out, [0, 0, 1])
  assert.equal(graze.exit, null)
  assert.ok(graze.miss > 0)
}

// Nothing behind the gun, and a bone that cannot be used is left out.
assert.equal(trace(chest, [{ from: [0, 1.3, -4], way: [0, 0, -1] }]), null)
assert.equal(trace(chest, [null]), null)

// Each part answers to its own bone. The arm is out at the side in the bind
// pose, and has been brought across in front of the chest.
{
  const body = join(chest, box([0.6, 1.3, 0], [0.4, 0.1, 0.1], 1))
  const across: Ray = { from: [0.6, 1.3, 3.5], way: [0, 0, -1] }
  const hit = trace(body, [shot(0, 1.3), across])!
  assert.equal(hit.entry.bone, 1)
  near(hit.entry.at, [0.6, 1.3, 0.05])
  near(hit.exit!.at, [0.6, 1.3, -0.05])

  // Picked up again behind the arm, the same round goes through the chest.
  const on = trace(body, [shot(0, 1.3), across], hit.exit!.distance + 0.01)!
  assert.equal(on.entry.bone, 0)
  near(on.entry.at, [0, 1.3, 0.12])
  near(on.exit!.at, [0, 1.3, -0.12])
  // With nothing left in the way it leaves no mark, not even on the nearest skin.
  assert.equal(trace(body, [shot(0, 1.3), across], on.exit!.distance + 0.01), null)
}

// Growth is quick, never goes back, and ends exactly on time.
{
  assert.equal(grown(0, 2), 0)
  assert.equal(grown(2, 2), 1)
  assert.equal(grown(9, 2), 1)
  for (let t = 0; t < 2; t += 0.1) assert.ok(grown(t + 0.1, 2) > grown(t, 2))
}

const half = () => 0.5
const mark = { at: [0.1, 1.4, 0.12] as Vec, out: [0, 0, 1] as Vec, bone: 0, distance: 1 }
const fresh = (gore = 1, leaving = false) => wound(mark, [0, -1, 0], leaving, gore, half)

// A round makes a bigger mess on its way out, and less gore means less blood.
assert.ok(fresh(1, true).hole > 1.5 * fresh().hole)
assert.ok(fresh(1, true).soak > fresh().soak)
assert.ok(fresh(0.4).soak < fresh().soak && fresh(0.4).run < fresh().run)

// Runs keep to the skin of a body bent over, and an overhang has none.
{
  const { down } = wound(mark, [0, -0.6, 0.8], false, 1, half)
  near(down, [0, -0.6, 0])
  near(wound(mark, [0, 0, 1], false, 1, half).down, [0, 0, 0])
}

// It bleeds down, the same amount at any frame rate.
{
  const ends = [15, 60].map(fps => {
    const o = new Wounds()
    o.add(fresh())
    assert.ok(Math.abs(o.run[1]) < 1e-9, 'a run starts at nothing')
    assert.ok(o.at[3] > 0.01, 'the first frame already shows a mark')
    for (let i = 0; i < 4 * fps; i++) o.update(1 / fps, true)
    return [o.at[3], o.run[1], o.run[3]]
  })
  const { soak, run, hole } = fresh()
  for (const [at, down, size] of ends) near([at, down, size], [soak, -run, hole])
}

// Death stops the runs where they are. The stain goes on spreading.
{
  const o = new Wounds()
  o.add(fresh())
  for (let i = 0; i < 12; i++) o.update(1 / 60, true)
  const run = o.run[1], soak = o.at[3]
  for (let i = 0; i < 240; i++) o.update(1 / 60, false)
  assert.ok(run < 0 && o.run[1] <= run && o.run[1] > run * 1.15, `${run} ran on to ${o.run[1]}`)
  assert.ok(o.at[3] > soak)
}

// Past the limit the oldest goes first, and the next body starts clean.
{
  const o = new Wounds()
  for (let i = 0; i < MOST + 2; i++) o.add({ ...fresh(), at: [i, 0, 0] })
  assert.equal(o.list.length, MOST)
  assert.deepEqual([o.at[0], o.at[4], o.at[8]], [MOST, MOST + 1, 2])
  o.clear()
  assert.equal(o.list.length, 0)
  o.add({ ...fresh(), at: [7, 0, 0] })
  assert.equal(o.at[0], 7)
}

// WebGL needs a fixed bound on the loop, and it has to match the arrays.
assert.ok(woundBody.includes(`i < ${MOST};`))
console.log('bodycam wounds ok')
