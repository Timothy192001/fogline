import assert from 'node:assert/strict'
import { pickPad } from './gamepad.ts'

// pickPad: a phantom device in slot 0 (never pressed, non-standard) doesn't hide the real pad
{
  const btn = (n: number, down: number[] = []) => Array.from({ length: n }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 }))
  const phantom = { index: 0, connected: true, mapping: '', timestamp: 50, buttons: btn(4) }
  const xbox = { index: 1, connected: true, mapping: 'standard', timestamp: 10, buttons: btn(17) }
  assert.equal(pickPad([phantom, xbox], -1), xbox, 'standard pad preferred over a phantom')
  assert.equal(pickPad([phantom, null, xbox], -1)?.index, 1, 'gaps in the list are skipped')
  const ds = { index: 2, connected: true, mapping: 'standard', timestamp: 5, buttons: btn(17, [0]) }
  assert.equal(pickPad([phantom, xbox, ds], 1), ds, 'the pad pressing a button now wins')
  assert.equal(pickPad([phantom, xbox, { ...ds, buttons: btn(17) }], 2)?.index, 2, 'then the one used last')
  assert.equal(pickPad([phantom], -1), phantom, 'any pad when nothing else')
  assert.equal(pickPad([{ ...xbox, connected: false }], -1), null, 'disconnected pads are ignored')
}
console.log('pickPad ok')
