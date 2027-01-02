import assert from 'node:assert/strict'
import { impactBudget } from './impacts.ts'
import { impactDustHooks } from './modules/phoneImpactDust.ts'

function pool(name: string, capacity: number) {
  const array = new Float32Array(16 * capacity)
  for (let i = 15; i < array.length; i += 16) array[i] = 1
  const fade = new Float32Array(capacity)
  return {
    name, visible: true, isInstancedMesh: true, count: 0,
    instanceMatrix: { itemSize: 16, array },
    geometry: { attributes: { fade: { array: fade } } },
    write(slot: number, size: number) {
      // Cyclic permutation of the axes: a live rotation with a zero diagonal.
      const i = 16 * slot
      array[i + 1] = array[i + 6] = array[i + 8] = size
      array[i + 12] = -2.25
      array[i + 13] = 1.46
      array[i + 14] = -4.7
      if (size) fade[slot] = 0.002
    },
  }
}

function fixture(quality = 'auto', matches = true) {
  const { puffs } = impactBudget(quality)
  const dust = pool('Impact dust', puffs)
  const scars = pool('Bullet scars', 1), chips = pool('Impact debris', 1)
  const smoke = pool('Gun smoke', 1)
  scars.count = chips.count = smoke.count = 1
  const group = { name: 'Bullet impacts', visible: true, children: [scars, dust, chips] }
  const scene = { children: [group, { ...smoke, children: [] }] }
  const pointer = { matches }, settings = { quality }
  const hooks = impactDustHooks(scene, settings, pointer)
  function render(expected: boolean) {
    hooks.onBeforeRender()
    assert.equal(dust.visible, expected)
    assert.ok(group.visible && scars.visible && chips.visible && scene.children[1].visible)
    hooks.onAfterRender()
    assert.ok(dust.visible)
  }
  return { dust, group, hooks, render, puffs, settings, pointer }
}

for (const quality of ['auto', 'low']) {
  const { dust, render, puffs } = fixture(quality)
  render(true) // empty shader warm-up
  render(false)

  dust.count = 5
  for (let i = 0; i < dust.count; i++) dust.write(i, 0.3)
  render(true)
  for (let i = 0; i < 4; i++) dust.write(i, 0)
  dust.write(4, 1e-9)
  dust.geometry.attributes.fade.array[4] = 0
  render(true) // last wisp after a gap, even when the lens attenuates it
  dust.write(4, 0)
  dust.write(5, 0.2) // stale data beyond count after a set change
  const before = dust.instanceMatrix.array.slice()
  const fades = dust.geometry.attributes.fade.array.slice()
  assert.ok(fades[0] > 0)
  render(false)
  render(false)
  assert.equal(dust.count, 5)
  assert.deepEqual(dust.instanceMatrix.array, before)
  assert.deepEqual(dust.geometry.attributes.fade.array, fades)

  // Saturate the ring, wrap and let the two ends expire out of order.
  dust.count = puffs
  for (let i = 0; i < puffs + 2; i++) dust.write(i % puffs, 0.12)
  for (let i = 2; i < puffs - 1; i++) dust.write(i, 0)
  render(true)
  dust.write(0, 0)
  dust.write(1, 0)
  render(true)
  dust.write(puffs - 1, 0)
  render(false)
  dust.write(2, 0.13) // immediate refire with the same count and buffer
  render(true)
  dust.write(2, 0)
  render(false)
  assert.equal(dust.count, puffs)
}

// Neither preset means "phone" on its own. Recheck both inputs per draw.
for (const quality of ['auto', 'low', 'medium', 'high']) {
  const { dust, pointer, settings, render } = fixture(quality, false)
  render(true)
  dust.count = 1
  render(true)
  render(true)
  pointer.matches = true
  render(true)
  render(quality === 'medium' || quality === 'high')
  settings.quality = 'low'
  render(true === (quality === 'medium' || quality === 'high'))
  render(false)
  pointer.matches = false
  render(true)
}

{
  const { hooks, dust, group, render } = fixture()
  group.children.splice(1, 1)
  render(true) // optional sibling absent
  group.children.push(dust)
  render(true)
  dust.count = 1
  dust.visible = false
  hooks.onBeforeRender()
  hooks.onAfterRender()
  assert.equal(dust.visible, false, 'never reveal an owner-hidden pool')
  dust.visible = true
  hooks.onBeforeRender()
  assert.equal(dust.visible, false)
  dust.write(0, 0.2)
  render(true) // missed after-render hook
  dust.write(0, 0)
  hooks.onBeforeRender()
  assert.equal(dust.visible, false)
  hooks.dispose()
  hooks.dispose()
  assert.ok(dust.visible)
}
