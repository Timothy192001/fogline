import assert from 'node:assert/strict'
import { DEFAULT_KEYS, KEY_ACTIONS, resolveKeys, rebind, codeTable, keyName } from './keymap.ts'

// every action has a default and defaults don't clash
const used = Object.values(DEFAULT_KEYS)
assert.equal(new Set(used).size, used.length)
assert.equal(KEY_ACTIONS.length, Object.keys(DEFAULT_KEYS).length)

// saved changes apply; junk is ignored
const k = resolveKeys({ melee: 'KeyB', nonsense: 'KeyZ' } as Record<string, string>)
assert.equal(k.melee, 'KeyB')
assert.equal((k as Record<string, string>).nonsense, undefined)

// binding a key in use swaps the two
const r = rebind(DEFAULT_KEYS, 'melee', 'KeyE')
assert.equal(r.melee, 'KeyE')
assert.equal(r.use, 'KeyV')
assert.equal(DEFAULT_KEYS.melee, 'KeyV') // input untouched
// Escape can't be bound
assert.equal(rebind(DEFAULT_KEYS, 'jump', 'Escape').jump, 'Space')

// lookups: bound keys and fixed extras
const t = codeTable(DEFAULT_KEYS)
assert.deepEqual(t.get('KeyE'), ['use'])
assert.deepEqual(t.get('KeyF'), ['use'])
assert.deepEqual(t.get('Escape'), ['pause'])
assert.deepEqual(t.get('ArrowUp'), ['forward'])
// a fixed extra gives way: bind F to melee and F no longer uses
const t2 = codeTable(rebind(DEFAULT_KEYS, 'melee', 'KeyF'))
assert.deepEqual(t2.get('KeyF'), ['melee'])

assert.equal(keyName('KeyE'), 'E')
assert.equal(keyName('ShiftLeft'), 'Shift')
assert.equal(keyName('Digit2'), '2')
console.log('keymap tests passed')
