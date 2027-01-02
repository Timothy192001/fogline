import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { COBWEB, Drift, HEADROOM, buildCobwebs, cobwebMesh } from './cobwebs.ts'

const webs = buildCobwebs(), mesh = cobwebMesh(webs)

// The same hall every time, and small enough for one cheap draw on a phone.
assert.deepEqual(buildCobwebs(), webs)
assert.ok(mesh.index.length / 3 < 12000)
assert.equal(mesh.position.length, mesh.normal.length)
assert.equal(mesh.position.length, mesh.thread.length)
assert.ok(mesh.index.every(i => i < mesh.position.length / 3))

// Everything stays in the hall and over people's heads, even blown full stretch.
for (const { threads } of webs) {
  for (const { points, loose } of threads) {
    assert.equal(points.length, COBWEB.steps + 1)
    points.forEach(([x, y, z], i) => {
      assert.ok(Math.abs(x) <= HALL.wall + 1e-9 && y < HALL.height && y > HEADROOM, `thread at ${x}, ${y}, ${z}`)
      assert.ok(z > HALL.far && z < HALL.near)
      assert.ok(loose[i] >= 0 && loose[i] < 2.2)
    })
  }
  // Something has to hold each one up.
  assert.ok(threads.some(t => t.loose[0] === 0))
}

// Each pair of vertices is one point of a thread, parted by its width.
for (let i = 0; i < mesh.position.length; i += 6) {
  assert.deepEqual(mesh.position.slice(i, i + 3), mesh.position.slice(i + 3, i + 6))
  assert.equal(mesh.thread[i], -mesh.thread[i + 3])
  assert.ok(mesh.thread[i + 3] >= COBWEB.thin * 0.99 && mesh.thread[i + 3] <= COBWEB.furred * 1.01)
  assert.ok(Math.abs(Math.hypot(mesh.normal[i], mesh.normal[i + 1], mesh.normal[i + 2]) - 1) < 1e-5)
}

const line = [{ centre: [0, 2, -1] }, { centre: [0, 2, -5] }, { centre: [0, 2, 3] }] as const
const size = (d: Drift, web: number) => Math.hypot(...d.at.subarray(web * 3, web * 3 + 3))
function peaks(fps: number) {
  const drift = new Drift(line), most = [0, 0, 0]
  drift.blast([0, 2, 0], [0, 0, -1])
  for (let i = 0; i < fps; i++) {
    drift.update(1 / fps)
    most.forEach((m, k) => { most[k] = Math.max(m, size(drift, k)) })
  }
  return { drift, most }
}

// A shot throws the web in front of it hardest, and away from the muzzle.
const { drift, most } = peaks(60)
assert.ok(most[0] > 0.05 && most[0] > 3 * most[1] && most[1] > most[2] && most[2] > 0)
const first = new Drift(line)
first.blast([0, 2, 0], [0, 0, -1])
first.update(1 / 60)
assert.ok(first.at[2] < 0 && first.at[8] > 0)

// It looks the same at any frame rate, and hangs still again before long.
peaks(20).most.forEach((m, k) => assert.ok(Math.abs(m - most[k]) < 0.15 * most[k] + 1e-3))
for (let i = 0; i < 180; i++) drift.update(1 / 60)
assert.ok(size(drift, 0) < 0.001)

// A whole magazine at point blank cannot tear one off its anchors.
const close = new Drift(line)
for (let i = 0; i < 12 * 9; i++) {
  if (i % 9 === 0) close.blast([0, 2, -0.95], [0, 0, -1])
  close.update(1 / 60)
  assert.ok(size(close, 0) <= COBWEB.most + 1e-6)
}

// A runner drags the web they pass under along with them, and no other.
const wake = new Drift(line)
for (let i = 0; i < 30; i++) {
  wake.wake(0, -1 + 0.03 * i, 0, 3.6, 1 / 60)
  wake.update(1 / 60)
}
assert.ok(wake.at[2] > 0.01)
assert.equal(size(wake, 1), 0)

console.log('bodycam trial cobwebs tests passed')
