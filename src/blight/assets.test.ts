import assert from 'node:assert/strict'
import { rejects } from './testkit.ts'
import { AssetLoader, colorSpaceFor, filesFor, type AssetEntry } from './assets.ts'

assert.equal(colorSpaceFor('textures/high/stone_col.webp'), 'srgb')
assert.equal(colorSpaceFor('textures/high/stone_nrm.webp'), 'linear')
assert.equal(colorSpaceFor('textures/ultra/hand_orm_4k.ktx2'), 'linear')
assert.equal(colorSpaceFor('textures/x/plain.webp'), 'srgb')

const list: AssetEntry[] = [
  { id: 'a', path: 'a.glb', kind: 'glb', tiers: ['low', 'medium'], bytes: 100 },
  { id: 'b', path: 'b.webp', kind: 'texture', tiers: ['high'], bytes: 50, late: true },
  { id: 'c', path: 'c.webp', kind: 'texture', tiers: ['medium', 'high'], bytes: 50 },
]
assert.deepEqual(filesFor('medium', list).first.map((f) => f.id), ['a', 'c'])
assert.deepEqual(filesFor('high', list).late.map((f) => f.id), ['b'])

// retries twice, then succeeds; progress reaches 1
let calls = 0
const flaky = async () => { calls++; if (calls < 3) throw new Error('net'); return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) } }
const seen: number[] = []
const l = new AssetLoader(flaky, 0)
await l.load([list[0]], (f) => seen.push(f))
assert.equal(calls, 3)
assert.equal(seen.at(-1), 1)
assert.equal(l.bytes.get('a')!.byteLength, 4)

// fails after 3 tries
let n2 = 0
const dead = async () => { n2++; return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) } }
await rejects(new AssetLoader(dead, 0).load([list[0]]))
assert.equal(n2, 3)

// cancel stops it
const slow = (_u: string, i: { signal: AbortSignal }) => new Promise<never>((_r, rej) => i.signal.addEventListener('abort', () => rej(new Error('abort'))))
const l3 = new AssetLoader(slow, 0)
const p = l3.load([list[0]])
l3.cancel()
await rejects(p, /cancelled/)
console.log('assets tests passed')
