import assert from 'node:assert/strict'
import { firstHit, type Capsule, type Vec } from './zombieBrain.ts'
import { rayNear } from './foley.ts'
import { aimedAt } from './audioSynth.ts'
import { shotCover } from './shotCover.ts'

const from: Vec = [0, 1.5, 0], way: Vec = [0, 0, -1]
const head: Capsule = { a: [0, 1.4, -4], b: [0, 1.6, -4], part: 'head', radius: 0.13 }
const arm: Capsule = { a: [0, 1.4, -3.7], b: [0, 1.6, -3.7], part: 'limb', radius: 0.06 }
const hear = (c: Capsule, cover: number) => rayNear(from, way, c.a, c.b, c.radius, cover)
const entry = firstHit(from, way, [head])!.distance
assert.equal(firstHit(from, way, [head], entry), null)
assert.equal(hear(head, entry), null)
assert.equal(firstHit(from, way, [head], entry + 0.01)?.part, 'head')
assert.ok(hear(head, entry + 0.01) !== null)
assert.equal(firstHit(from, way, [head, arm], 3.8)?.part, 'limb')
assert.equal(firstHit(from, way, [head, arm], 3), null)
assert.equal(aimedAt(from, way, [[0, 0, -4]], { cover: 3 }), -1)
assert.equal(aimedAt(from, way, [[0, 0, -4], [0, 0, -2]], { cover: 3 }), 1)

// Stub just the raycaster boundary. One sorted intersection list can include
// glass and solid faces in a single batch, or nothing through an open door.
const opaque = { visible: true, transparent: false, depthWrite: true }
const node = { visible: true, userData: {}, children: [] }
const mesh = { ...node, isMesh: true, material: opaque }
const door = { ...mesh, material: [{ ...opaque, transparent: true }, opaque] }
const fallback = { ...node, name: 'Trial corridor', children: [mesh], visible: false }
const hall = { ...node, name: 'Asylum corridor', children: [
  { ...node, children: [door] },
  { ...mesh, userData: { bodycamNoCollide: true } },
  { ...mesh, material: { ...opaque, depthWrite: false } },
  { ...node, visible: false, children: [mesh] },
] }
const scene = { children: [fallback, hall, mesh] }
const camera = { getWorldPosition() {}, getWorldDirection() {} }
let casts = 0
const ray = {
  ray: {},
  intersectObjects(objects: unknown[], recursive: boolean) {
    casts++
    assert.equal(recursive, false)
    assert.deepEqual(objects, hall.visible ? [door] : [mesh])
    if (casts === 2) return []
    return hall.visible
      ? [0, 1].map(i => ({ object: door, face: { materialIndex: i }, distance: 2 + i }))
      : [{ object: mesh, face: { materialIndex: 0 }, distance: 5 }]
  },
}
const probe = () => shotCover(...[scene, camera, ray] as unknown as Parameters<typeof shotCover>)
assert.equal(probe()?.distance, 3)
assert.equal(probe(), undefined)
hall.visible = false
fallback.visible = true
assert.equal(probe()?.distance, 5)
assert.equal(casts, 3)
