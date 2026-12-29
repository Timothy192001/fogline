import assert from 'node:assert/strict'
import { mousePress } from './controls.ts'

// Hold the pistol out, track a target and squeeze twice without lowering it.
// Moving with both buttons down and releasing either must never fire again.
const press = (type: string, button: number, buttons: number, pointerType = 'mouse') =>
  mousePress({ type, button, buttons, pointerType })
assert.deepEqual([
  press('pointerdown', 2, 2),
  press('pointermove', -1, 2),
  press('pointermove', 0, 3),
  press('pointermove', -1, 3),
  press('pointermove', 0, 2),
  press('pointermove', 0, 3),
  press('pointermove', 2, 1),
  press('pointerup', 0, 0),
].filter(Boolean), ['aim', 'fire', 'fire'])

// Hip fire still works on the first press. Touch and pen use the tap path.
assert.equal(press('pointerdown', 0, 1), 'fire')
assert.equal(press('pointerdown', 1, 4), undefined)
assert.equal(press('pointermove', 2, 3), undefined)
for (const kind of ['touch', 'pen']) {
  assert.equal(press('pointerdown', 0, 1, kind), undefined)
  assert.equal(press('pointermove', 0, 3, kind), undefined)
}
