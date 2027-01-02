import assert from 'node:assert/strict'
import { followPartner, projectTab, rearTriangle, tabFrame, weaveTab } from './partnerVestTab.ts'

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`)
}

// Rounded bind positions of the duty rig, facing +Z. The tab sits just
// below the shoulder line, clear of the collar and both arm seams.
const left = { x: 0.208, y: 1.412, z: -0.025 }
const right = { x: -0.208, y: 1.412, z: -0.025 }
const spine = { x: 0, y: 1.306, z: -0.019 }
const frame = tabFrame(left, right, spine)
if (!frame) throw new Error('missing shoulder frame')
near(frame.center.x, 0)
near(frame.center.y, 1.37914)
near(frame.center.z, -0.02314)
assert.ok(frame.width > 0.15 && frame.width < 0.16)
assert.ok(frame.height > 0.06 && frame.height < 0.075)
assert.ok(projectTab(frame, left).v > 117 / 128) // above the top hem, in the transparent gutter
assert.ok(projectTab(frame, spine).v < 0)
assert.ok(frame.rear.z < -0.99)
const back = { ...frame.center, z: -0.125 }
assert.ok(projectTab(frame, back).depth > 0)
assert.ok(projectTab(frame, { ...back, z: 0.13 }).depth < 0)
near(projectTab(frame, { ...back, x: frame.width / 2 }).u, 0)
near(projectTab(frame, { ...back, x: -frame.width / 2 }).u, 1)

// Turn a quarter-circle, lean, halve the scale and translate. The same
// spot in the fabric must still sample the same part of the letter.
function turn({ x, y, z }: typeof left) {
  return { x: 3 + z / 2, y: 1 + (0.8 * y - 0.6 * x) / 2, z: -7 - (0.8 * x + 0.6 * y) / 2 }
}
const turned = tabFrame(turn(left), turn(right), turn(spine))
if (!turned) throw new Error('missing rotated frame')
assert.ok(turned.rear.x < -0.99)
const stitch = { ...back, x: -0.06, y: 1.38 }
const before = projectTab(frame, stitch), after = projectTab(turned, turn(stitch))
near(after.u, before.u)
near(after.v, before.v)
near(after.depth, before.depth / 2)
assert.equal(tabFrame(left, left, spine), undefined)
assert.equal(tabFrame(left, right, { ...left, x: 0 }), undefined)
assert.equal(tabFrame(left, right, { ...spine, y: NaN }), undefined)

// A garment face can cover a corner of the tab even when all three
// vertices are outside it. Exclude the chest and the inside of the cloth.
const aUV = { u: -0.2, v: -0.1, depth: 0.12 }
const bUV = { ...aUV, u: 1.2 }
const cUV = { ...aUV, v: 1.2 }
assert.ok(rearTriangle(aUV, bUV, cUV))
assert.ok(!rearTriangle(aUV, cUV, bUV))
assert.ok(!rearTriangle({ ...aUV, depth: -0.12 }, bUV, cUV))
assert.ok(!rearTriangle(aUV, { ...bUV, u: -0.1 }, cUV))

// Transparent clamp border prevents the tab from extending to the edge of
// the source triangles. Sample the F, L and 7 in reading order.
const pixels = weaveTab()
const pixel = (x: number, y: number) => 4 * ((127 - y) * 256 + x)
for (const x of [51, 110, 190]) {
  const i = pixel(x, 40)
  assert.ok(pixels[i] > 150 && pixels[i] > pixels[i + 2])
  assert.equal(pixels[i + 3], 255)
  assert.equal(pixels[pixel(x, 0) + 3], 0)
}
assert.ok(pixels[pixel(90, 84)] < 40)
assert.equal(pixels[pixel(255, 60) + 3], 0)

// Discovery is asynchronous. Consecutive partners have the same name.
// Removal and teardown must release only this attachment and only once.
const a = { name: 'Flashlight partner' }, b = { name: a.name }
const events: string[] = []
let loaded = false
const follow = followPartner<typeof a>(rig => {
  if (!loaded) return
  const id = rig === a ? 'a' : 'b'
  events.push('join ' + id)
  return () => events.push('leave ' + id)
})
follow(undefined)
follow(a)
assert.deepEqual(events, [])
loaded = true
for (const rig of [a, a, b, b, undefined, undefined, a, undefined]) follow(rig)
assert.deepEqual(events, ['join a', 'leave a', 'join b', 'leave b', 'join a', 'leave a'])
console.log('partner vest tab: ok')
