import assert from 'node:assert/strict'
import { loadTakes } from './voiceBank.ts'

// One stalled download and one bad file must not silence the other takes.
const controller = new AbortController()
const finish: ((name: string) => void)[] = []
function decode(i: number) {
  if (i === 1) return Promise.reject(new Error('decode failed'))
  return new Promise<string>(resolve => { finish[i] = resolve })
}
let bank = ['synthetic']
const done = loadTakes(4, decode, controller.signal, takes => { bank = takes })
finish[2]('third')
await Promise.resolve()
assert.deepEqual(bank, ['third'])
finish[3]('fourth')
await Promise.resolve()
assert.deepEqual(bank, ['third', 'fourth'])
finish[0]('first')
assert.deepEqual(await done, ['first', 'third', 'fourth'])

// Total failure leaves the fallback alone. A late decode after disposal
// must not put a voice back into a cleared bank.
let published = 0
const publish = () => { published++ }
assert.deepEqual(await loadTakes(2, async () => { throw new Error() }, controller.signal, publish), [])
const late = loadTakes(1, async () => 'late', controller.signal, publish)
controller.abort()
await late
assert.equal(published, 0)
