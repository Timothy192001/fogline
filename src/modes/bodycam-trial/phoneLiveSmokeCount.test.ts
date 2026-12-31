import assert from 'node:assert/strict'
import { advancePuff, chance, puffLook, wisp } from './discharge.ts'
import { createSmokeHooks, liveSmokeCount } from './modules/phoneLiveSmokeCount.ts'

function geometry(slots: number, vertices: number, instanceCount = Infinity) {
  const array = new Float32Array(slots * 3)
  for (let i = 0; i < slots; i++) {
    array[3 * i + 1] = 0.72 // stale seed and age survive expiry
    array[3 * i + 2] = 1.4
  }
  return {
    isInstancedBufferGeometry: true, instanceCount,
    attributes: {
      position: { count: vertices },
      look: { isInstancedBufferAttribute: true, itemSize: 3, count: slots, array },
      ball: { array: new Float32Array(slots * 4) },
    },
  }
}

function rig(slots = 28, vertices = 4) {
  const scene: { children: typeof mesh[] } = { children: [] }
  const mesh = { name: 'Gun smoke', parent: scene as object | null, visible: true, geometry: geometry(slots, vertices) }
  scene.children.push(mesh)
  const pointer = { matches: true }
  const hooks = createSmokeHooks(scene, pointer)
  function draw(expected: number) {
    const original = mesh.geometry.instanceCount
    hooks.onBeforeRender()
    assert.equal(mesh.geometry.instanceCount, expected)
    assert.equal(mesh.visible, expected > 0)
    hooks.onAfterRender()
    assert.equal(mesh.geometry.instanceCount, original)
    assert.equal(mesh.visible, true)
  }
  return { scene, mesh, pointer, hooks, draw }
}

assert.equal(liveSmokeCount(new Float32Array()), 0)
for (const [slots, vertices] of [[28, 4], [64, 8]]) {
  const { mesh, draw } = rig(slots, vertices)
  const { look, ball } = mesh.geometry.attributes
  assert.equal(liveSmokeCount(look.array), 0)
  draw(1) // warm the shader once
  draw(0)
  draw(0)

  look.array[0] = 0.25
  look.array[6] = -1
  look.array[15] = 1e-20
  const before = look.array.slice()
  draw(6)
  assert.equal(mesh.geometry.attributes.look, look)
  assert.equal(mesh.geometry.attributes.ball, ball)
  assert.deepEqual(look.array, before)

  look.array[3 * (slots - 1)] = 0.4
  draw(slots)
  look.array[3 * (slots - 1)] = 0
  draw(6)
  look.array[15] = 0
  draw(1)
  look.array[0] = 0
  draw(0)
  // No idle countdown or stale cap when a burst starts the very next frame.
  look.array[12] = 0.5
  draw(5)
}

// Drive a real muzzle wisp down to its final fraction of a second.
{
  const { mesh, draw } = rig()
  const puff = wisp([0, 1, 0], 0.01, chance(42))
  const { array } = mesh.geometry.attributes.look
  assert.ok(advancePuff(puff, puff.life - 0.00001))
  array[9] = puffLook(puff).opacity
  assert.ok(array[9] > 0 && array[9] < 1e-8)
  draw(4) // live even on the warm-up frame
  draw(4)
  assert.equal(advancePuff(puff, 0.00002), false)
  array[9] = 0
  draw(0)
}

// An octagon can replace the quad without changing the mesh or its shader.
{
  const { mesh, hooks, draw } = rig()
  const quad = mesh.geometry
  draw(1)
  hooks.onBeforeRender()
  assert.equal(mesh.visible, false)
  mesh.geometry = geometry(28, 8, 28)
  mesh.geometry.attributes.look = quad.attributes.look
  hooks.onAfterRender()
  assert.equal(quad.instanceCount, Infinity)
  draw(0)
  quad.attributes.look.array[21] = 0.1
  draw(8)

  // Detach mid-pass, including repeated teardown.
  hooks.onBeforeRender()
  assert.equal(mesh.geometry.instanceCount, 8)
  hooks.dispose()
  hooks.dispose()
  assert.equal(mesh.geometry.instanceCount, 28)
  hooks.onBeforeRender()
  assert.equal(mesh.geometry.instanceCount, 28)
}

{
  const { scene, mesh, hooks, pointer, draw } = rig()
  pointer.matches = false
  draw(Infinity)
  pointer.matches = true
  mesh.visible = false
  hooks.onBeforeRender()
  hooks.onAfterRender()
  assert.equal(mesh.visible, false)
  mesh.visible = true
  mesh.geometry.attributes.look.itemSize = 2
  draw(Infinity)
  mesh.geometry.attributes.look.itemSize = 3
  draw(1)
  hooks.onBeforeRender()
  assert.equal(mesh.visible, false)
  mesh.parent = null
  scene.children.length = 0
  hooks.onBeforeRender() // interrupted frame, discharge removed
  assert.equal(mesh.visible, true)
  assert.equal(mesh.geometry.instanceCount, Infinity)
  mesh.parent = scene
  scene.children.push(mesh)
  draw(1)
  hooks.onBeforeRender()
  hooks.dispose()
  assert.equal(mesh.visible, true)
  assert.equal(mesh.geometry.instanceCount, Infinity)
}
