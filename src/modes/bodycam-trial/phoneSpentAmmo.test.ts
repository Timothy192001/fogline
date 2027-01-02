import assert from 'node:assert/strict'
import { spentAmmoHooks, spentDrawCount } from './modules/phoneSpentAmmo.ts'

function pool(name: string, count: number) {
  const array = new Float32Array(count * 16)
  for (let i = 0; i < count; i++) array[i * 16 + 15] = 1 // makeScale(0, 0, 0)
  return { name, count, visible: true, isInstancedMesh: true, instanceMatrix: { array, itemSize: 16, version: 0 } }
}

type Pool = ReturnType<typeof pool>

function write(mesh: Pool, index: number, scale: number) {
  const buffer = mesh.instanceMatrix
  const m = index * 16
  // A cyclic rotation with no diagonal entries.
  buffer.array[m + 1] = buffer.array[m + 6] = buffer.array[m + 8] = scale
  buffer.array[m + 12] = -2.5
  buffer.version++
}

function rig(...children: Pool[]) {
  const pointer = { matches: true }
  const settings = { quality: 'auto' }
  const hooks = spentAmmoHooks({ scene: { children }, settings }, pointer)
  function frame(...expected: number[]) {
    const counts = () => children.map(mesh => mesh.count)
    const original = counts()
    hooks.onBeforeRender()
    assert.deepEqual(counts(), expected)
    hooks.onAfterRender()
    assert.deepEqual(counts(), original)
  }
  return { hooks, frame, children, settings, pointer }
}

{
  assert.equal(spentDrawCount(new Float32Array(), 0), 0)
  const { array } = pool('Spent cases', 40).instanceMatrix
  array[39 * 16 + 12] = 100
  array[39 * 16 + 13] = -1
  array[39 * 16 + 14] = 0.5
  assert.equal(spentDrawCount(array, 40), 0)
  for (const axis of [0, 1, 2, 4, 5, 6, 8, 9, 10]) {
    array[axis] = -0.00001
    assert.equal(spentDrawCount(array, 40), 1)
    array[axis] = 0
  }
}

{
  const cases = pool('Spent cases', 40)
  const bodies = pool('Spent magazines', 8)
  const rounds = pool('Spent magazine rounds', 8)
  const { frame } = rig(cases, bodies, rounds)
  frame(40, 8, 8) // initial shader warm-up
  frame(0, 0, 0)
  frame(0, 0, 0)
  write(cases, 0, 1)
  frame(1, 0, 0)
  for (let i = 0; i < 8; i++) write(bodies, i, 0.001)
  write(rounds, 2, 0.001)
  write(rounds, 6, 0.001)
  const before = rounds.instanceMatrix.array.slice()
  frame(1, 8, 7)
  assert.deepEqual(rounds.instanceMatrix.array, before)
  // Dry reloads overwrite slots from zero. Retain the highest loaded one
  // until its own slot is reused, then shrink to the new last live round.
  for (let i = 0; i < 6; i++) {
    write(rounds, i, i === 1 ? 0.001 : 0)
    frame(1, 8, 7)
  }
  write(rounds, 6, 0)
  frame(1, 8, 2)
  write(rounds, 1, 0)
  frame(1, 8, 0)
}

{
  const cases = pool('Spent cases', 16)
  const { frame, settings } = rig(cases)
  settings.quality = 'low'
  frame(16)
  let next = 0
  for (let shot = 0; shot < 36; shot++) {
    write(cases, next, 1)
    next = (next + 1) % cases.count
    frame(Math.min(shot + 1, 16))
  }
  assert.equal(next, 4)
}

{
  // Count actual matrix reads, including on a resting frame. Updating one
  // pool must not cause a rescan of any of its neighbours.
  const cases = pool('Spent cases', 40)
  const rounds = pool('Spent magazine rounds', 8)
  let reads = 0
  cases.instanceMatrix.array = new Proxy(cases.instanceMatrix.array, {
    get(target, key) {
      if (key !== 'length') reads++
      return Reflect.get(target, key, target)
    },
  })
  const { frame } = rig(cases, rounds)
  frame(40, 8)
  assert.equal(reads, 0)
  frame(0, 0)
  assert.ok(reads > 0)
  reads = 0
  write(rounds, 0, 0.001)
  frame(0, 1)
  frame(0, 1)
  assert.equal(reads, 0)
  write(cases, 39, 1)
  frame(40, 1)
  assert.ok(reads > 0)
  cases.count = 5 // owner's active range may differ from storage capacity
  frame(0, 1)
  cases.count = 40
  frame(40, 1)
  cases.instanceMatrix = pool('replacement', 40).instanceMatrix
  cases.instanceMatrix.version = 1 // same version on a new attribute
  frame(0, 1)
  cases.instanceMatrix.array = new Float32Array(40 * 16)
  cases.instanceMatrix.array[16] = 1
  frame(2, 1)
}

{
  const { children, frame, pointer, settings } = rig()
  frame()
  const bodies = pool('Spent magazines', 8)
  const unrelated = pool('Flashlight haze', 20)
  const wrong = pool('Spent cases', 2)
  wrong.isInstancedMesh = false
  children.push(bodies, unrelated, wrong)
  frame(8, 20, 2)
  frame(0, 20, 2)
  for (const quality of ['medium', 'high']) {
    settings.quality = quality
    frame(8, 20, 2)
  }
  pointer.matches = false
  settings.quality = 'auto'
  frame(8, 20, 2)
  pointer.matches = true
  const rounds = pool('Spent magazine rounds', 8)
  rounds.visible = false
  children.push(rounds)
  frame(0, 20, 2, 8)
  rounds.visible = true
  frame(0, 20, 2, 8)
  frame(0, 20, 2, 0)
}

{
  const cases = pool('Spent cases', 40)
  cases.count = 13
  const { children, frame, hooks } = rig(cases)
  hooks.onBeforeRender() // interrupted warm-up
  frame(13)
  hooks.onBeforeRender()
  assert.equal(cases.count, 0)
  hooks.onUpdate()
  assert.equal(cases.count, 13)
  write(cases, 2, 1)
  hooks.onBeforeRender()
  hooks.onBeforeRender()
  assert.equal(cases.count, 3)
  children.pop()
  hooks.dispose()
  assert.equal(cases.count, 13)
  cases.count = 9
  hooks.dispose()
  children.push(cases)
  frame(9)
}
