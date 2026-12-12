import assert from 'node:assert/strict'
import { GenreSlot, migrate, GENRE_SAVE_KEYS, type SlotSpec } from './save.ts'
import { SafeStore, type KV } from '../game/save.ts'

class Mem implements KV { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null } setItem(k: string, v: string) { this.m.set(k, v) } removeItem(k: string) { this.m.delete(k) } }

interface Day { day: number; names: string[] }
const readDay = (d: unknown): Day | null => {
  const r = d as Partial<Day>
  return r && typeof r.day === 'number' && Array.isArray(r.names) ? { day: r.day, names: r.names.filter((x) => typeof x === 'string') } : null
}
const v1: SlotSpec<Day> = { id: 'holdfast', version: 1, read: readDay }

assert.deepEqual(GENRE_SAVE_KEYS, { holdfast: 'fogline.holdfast.v1', endure: 'fogline.endure.v1', chronicle: 'fogline.chronicle.v1' })

// round trip
const kv = new Mem()
const slot = new GenreSlot(v1, kv)
assert.equal(slot.load(), null, 'nothing saved yet')
slot.save({ day: 4, names: ['Ana', 'Mo'] })
assert.deepEqual(JSON.parse(kv.getItem('fogline.holdfast.v1')!), { version: 1, data: { day: 4, names: ['Ana', 'Mo'] } })
assert.deepEqual(new GenreSlot(v1, kv).load(), { day: 4, names: ['Ana', 'Mo'] })
slot.wipe(); assert.equal(slot.load(), null)

// junk never throws, gives null
for (const junk of ['{', 'null', '42', '"x"', '[]', '{}', '{"version":"1","data":{}}', '{"version":1}', '{"version":1,"data":{"day":"x"}}', '{"version":0,"data":{}}', '{"version":1.5,"data":{}}']) {
  kv.setItem('fogline.holdfast.v1', junk)
  assert.equal(slot.load(), null, `junk ${junk}`)
}
assert.equal(migrate(v1, undefined), null)
assert.equal(migrate(v1, { version: 9, data: { day: 1, names: [] } }), null, 'a save from a newer game is not guessed at')
assert.equal(migrate({ ...v1, read: () => { throw new Error('boom') } }, { version: 1, data: {} }), null, 'a throwing reader is junk')

// version bump: v1 { day, names } -> v2 { day, names, nests }
interface Day2 extends Day { nests: number }
const v2: SlotSpec<Day2> = {
  id: 'holdfast', version: 2,
  steps: { 1: (d) => ({ ...(d as object), nests: 3 }) },
  read: (d) => { const b = readDay(d); const n = (d as { nests?: unknown }).nests; return b && typeof n === 'number' ? { ...b, nests: n } : null },
}
kv.setItem('fogline.holdfast.v1', JSON.stringify({ version: 1, data: { day: 7, names: ['Ana'] } }))
assert.deepEqual(new GenreSlot(v2, kv).load(), { day: 7, names: ['Ana'], nests: 3 })
assert.equal(migrate({ ...v2, steps: {} }, { version: 1, data: { day: 1, names: [] } }), null, 'a missing step is junk, not a crash')

// blocked storage: everything throws, memory keeps the game going
const blocked: KV = { getItem() { throw new Error('SecurityError') }, setItem() { throw new Error('SecurityError') }, removeItem() { throw new Error('SecurityError') } }
const b = new GenreSlot<Day>({ ...v1, id: 'endure' }, blocked)
assert.equal(b.load(), null)
b.save({ day: 2, names: [] })
assert.deepEqual(b.load(), { day: 2, names: [] }, 'memory fallback')
// a SafeStore handed in is used as is (shared with the game)
const shared = new SafeStore(new Mem())
new GenreSlot<Day>({ ...v1, id: 'chronicle' }, shared).save({ day: 1, names: [] })
assert.ok(shared.getItem('fogline.chronicle.v1'))
console.log('genre save tests passed')
