import assert from 'node:assert/strict'
import { ContactFrame, MAX_PATCHES, type ContactPose } from './actorContact.ts'
import { CONTACT_STRIDE, FALLEN, FEET, writeContact } from './contacts.ts'
import { registerBodycamModule } from './modules/bootShadowOverlap.ts'
import { registerModules, type BodycamContext } from './registry.ts'

// Exercise the registered hooks with the producers' real packing functions.
// The two batches deliberately start empty and can disappear between draws.
const segments = new Float32Array(12 * CONTACT_STRIDE)
const buffer = { array: segments, stride: CONTACT_STRIDE }
const floor = {
  name: 'Floor contacts', isMesh: true, visible: true, material: { visible: true },
  position: { y: 0 }, layers: 1,
  geometry: {
    instanceCount: 0,
    attributes: {
      startRadius: { data: buffer, itemSize: 4, offset: 0 },
      endPoint: { data: buffer, itemSize: 3, offset: 4 },
    },
  },
}
const matrices = new Float32Array(MAX_PATCHES * 16)
let uploads = 0
const actor = {
  name: 'Actor contacts', isInstancedMesh: true, visible: true, material: { visible: true },
  layers: 1, count: 0,
  instanceMatrix: {
    array: matrices, itemSize: 16,
    set needsUpdate(value: boolean) { if (value) uploads++ },
  },
}
const children = [actor, floor]
const ctx = {
  scene: { children }, camera: { layers: { test: (mask: number) => mask === 1 } },
} as unknown as BodycamContext
const failures: unknown[] = []
const modules = registerModules(ctx, '', {
  './modules/bootShadowOverlap.ts': { registerBodycamModule },
  './modules/actorContact.ts': { registerBodycamModule: () => ({
    order: 30, onBeforeRender() { actor.count = frame.count },
  }) },
  './modules/contacts.ts': { registerBodycamModule: () => ({
    order: 35, onBeforeRender() { floor.geometry.instanceCount = live },
  }) },
}, (_, error) => failures.push(error))

const frame = new ContactFrame()
function patches(pose: ContactPose, y = 0) {
  frame.clear()
  frame.add(pose, { minX: -5, maxX: 5, minZ: -8, maxZ: 5, y })
  for (let i = 0; i < frame.count; i++) {
    const p = frame.patches[i], c = Math.cos(p.yaw), s = Math.sin(p.yaw)
    matrices.set([
      c * p.width, 0, -s * p.width, 0, 0, p.opacity, 0, 0,
      s * p.length, 0, c * p.length, 0, p.x, p.y + 0.003, p.z, 1,
    ], i * 16)
  }
}
const point = (x: number, y: number, z: number) => ({ x, y, z })
let live = 0
function capsule(a: ReturnType<typeof point>, b: ReturnType<typeof point>, radius: number = FEET[0][2]) {
  live = writeContact(segments, live, a, b, radius, floor.position.y)
}

// Check both buffers in full, including the inactive tail and all non-alpha
// components. No change should mean no extra upload on either side of the draw.
function draw(...muted: number[]) {
  const before = matrices.slice(), original = segments.slice(), version = uploads
  const expected = before.slice()
  for (const i of muted) expected[16 * i + 5] = 0
  modules.render(() => {
    assert.equal(actor.count, frame.count)
    assert.equal(floor.geometry.instanceCount, live)
    assert.deepEqual(matrices, expected)
    assert.deepEqual(segments, original)
    assert.equal(uploads, version + (muted.length ? 1 : 0))
  })
  assert.deepEqual(matrices, before)
  assert.deepEqual(segments, original)
  assert.equal(uploads, version + (muted.length ? 2 : 0))
  assert.deepEqual(failures, [])
}

// A diagonal planted boot, a second foot only 4 cm away and every fallen
// lobe centred on the first boot. Neither the soft rim nor a leg is a match.
const a = point(1, 0.085, -4), b = point(1.12, 0.03, -3.84)
const c = point(1.04, 0.085, -4), d = point(1.16, 0.03, -3.84)
const centre = point(1.06, 0.05, -3.92)
patches({
  foot_l: a, ball_l: b, foot_r: c, ball_r: d, pelvis: centre, spine_03: centre,
  calf_l: centre, calf_r: centre, upperarm_l: centre, upperarm_r: centre,
})
assert.equal(frame.count, 8)
for (const [, , radius] of FALLEN) capsule(a, b, radius)
draw()
capsule(c, d)
draw(1)
capsule(a, b)
draw(0, 1)
live-- // the old capsule is still packed beyond instanceCount
draw(1)

// Two shafts cross at the same centre. Only the aligned patch belongs to
// this capsule, even when its neighbour is the last matrix in the batch.
patches({
  foot_l: a, ball_l: b,
  foot_r: point(0.98, 0.085, -3.86), ball_r: point(1.14, 0.03, -3.98),
})
live = 0
capsule(a, b)
draw(0)

// Toe support shifts off the midpoint. A planted heel can be the only
// contact, including when the toe projects directly onto it.
for (const [heel, toe] of [
  [{ ...a, y: 0.196 }, b], [{ ...a, y: 0.4 }, b],
  [a, { ...b, y: 0.35 }], [{ ...b, y: 0.4 }, b],
]) {
  patches({ foot_l: heel, ball_l: toe })
  live = 0
  capsule(heel, toe)
  draw(0)
}

// Same line beyond the toe, then a different receiver under the same XZ.
patches({ foot_l: point(1.132, 0.08, -3.824) })
live = 0
capsule(a, b)
draw()
const high = { ...a, y: 2.085 }, tip = { ...b, y: 2.03 }
patches({ foot_l: high, ball_l: tip }, 2)
draw()
floor.position.y = 2
live = 0
capsule(high, tip)
draw(0)

// A lifted foot leaves stale bytes in both buffers. Neither producer
// submits that slot until landing, at which point the patch is live again.
const lifted = { ...a, y: 2.5 }
patches({ foot_l: lifted, ball_l: lifted }, 2)
live = 0
capsule(lifted, lifted)
assert.equal(live, 0)
assert.equal(frame.count, 0)
draw()
patches({ foot_l: high, ball_l: tip }, 2)
draw()
capsule(high, tip)
draw(0)

children.pop()
draw()
children.splice(0, 1, floor)
draw()
children.push(actor)
floor.visible = false
draw()
floor.visible = true
floor.material.visible = false
draw()
floor.material.visible = true
floor.layers = 2
draw()
floor.layers = 1
buffer.stride++
draw()
buffer.stride--
draw(0)

// A renderer failure can skip onAfterRender. The next frame must not
// overwrite a fresh pose, and disposal must restore even a detached batch.
function interrupt() {
  let strength = -1
  assert.throws(() => modules.render(() => {
    strength = matrices[5]
    throw new Error('interrupted draw')
  }))
  assert.equal(strength, 0)
}
interrupt()
matrices[5] = 0.25
const latest = matrices.slice()
interrupt()
children.length = 0
actor.instanceMatrix.array = new Float32Array(matrices.length)
modules.dispose()
modules.dispose()
assert.deepEqual(matrices, latest)
assert.equal(actor.instanceMatrix.array[5], 0)
assert.deepEqual(failures, [])
console.log('Bodycam boot shadow overlap tests passed')
