import assert from 'node:assert/strict'
import { SaveFile, SafeStore, migrate, SAVE_KEY, SAVE_VERSION, type KV } from './save.ts'

const mem = (): KV & { m: Map<string, string> } => {
  const m = new Map<string, string>()
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }
}

// no save at all
{ const s = new SaveFile(mem()); assert.equal(s.data.best, 0); assert.equal(s.data.version, SAVE_VERSION) }
// round trip
{
  const kv = mem(); const a = new SaveFile(kv)
  a.update({ best: 7, tipsDone: ['move'] }); a.data.records.kills = 120; a.save()
  const b = new SaveFile(kv)
  assert.equal(b.data.best, 7); assert.deepEqual(b.data.tipsDone, ['move']); assert.equal(b.data.records.kills, 120)
}
// migration: the old best-score key survives the upgrade
{ const kv = mem(); kv.setItem('fogline.best', '12'); const s = new SaveFile(kv); assert.equal(s.data.best, 12) }
// broken JSON: start fresh, no throw
{ const kv = mem(); kv.setItem(SAVE_KEY, '{nope'); kv.setItem('fogline.best', '3'); const s = new SaveFile(kv); assert.equal(s.data.best, 3) }
// wrong types are dropped
{ const kv = mem(); kv.setItem(SAVE_KEY, JSON.stringify({ best: 'x', tipsDone: [1, 'aim'], records: { a: 'b', k: 2 } })); const s = new SaveFile(kv); assert.equal(s.data.best, 0); assert.deepEqual(s.data.tipsDone, ['aim']); assert.deepEqual(s.data.records, { k: 2 }) }
// Step 86: medals and the chosen looks survive a reload; a save from before them gets empty ones; junk is dropped
{
  const kv = mem(); const a = new SaveFile(kv)
  a.update({ medals: ['dead_eye'], kit: { finish: 'fin_blued' } })
  const b = new SaveFile(kv); assert.deepEqual(b.data.medals, ['dead_eye']); assert.deepEqual(b.data.kit, { finish: 'fin_blued' })
  kv.setItem(SAVE_KEY, JSON.stringify({ best: 3 })); const c = new SaveFile(kv); assert.deepEqual(c.data.medals, []); assert.deepEqual(c.data.kit, {})
  kv.setItem(SAVE_KEY, JSON.stringify({ medals: ['a', 2, 'a'], kit: { face: 7, title: 'title_fog' } })); const d = new SaveFile(kv)
  assert.deepEqual(d.data.medals, ['a']); assert.deepEqual(d.data.kit, { title: 'title_fog' })
}
// Step 89: the top-ten runs and the daily bests survive a reload; a save from before them gets empty ones; junk is dropped
{
  const kv = mem(); const a = new SaveFile(kv)
  const run = { held: 12, pay: 3400, kills: 150, diff: 'salient', date: '2026-12-11' }
  a.update({ runs: [run], daily: { '2026-12-11': { ...run, daily: true } } })
  const b = new SaveFile(kv); assert.deepEqual(b.data.runs, [run]); assert.deepEqual(b.data.daily, { '2026-12-11': { ...run, daily: true } })
  kv.setItem(SAVE_KEY, JSON.stringify({ best: 3, medals: ['dead_eye'] })); const c = new SaveFile(kv); assert.deepEqual(c.data.runs, []); assert.deepEqual(c.data.daily, {}); assert.deepEqual(c.data.medals, ['dead_eye'])
  kv.setItem(SAVE_KEY, JSON.stringify({ runs: [{ held: 2 }, 'x', { held: 9 }], daily: { nope: run, '2026-12-10': { held: 'x' }, '2026-12-09': { held: 4 } } })); const d = new SaveFile(kv)
  assert.deepEqual(d.data.runs.map((r) => r.held), [9, 2]); assert.deepEqual(Object.keys(d.data.daily), ['2026-12-09'])
  d.wipe(); assert.deepEqual(d.data.runs, []); assert.deepEqual(d.data.daily, {})
}
// wipe
{ const kv = mem(); const s = new SaveFile(kv); s.update({ best: 4 }); s.wipe(); assert.equal(new SaveFile(kv).data.best, 0) }
// blocked storage (iframe / Safari): memory only, never throws
{
  const blocked: KV = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') }, removeItem() { throw new Error('denied') } }
  const st = new SafeStore(blocked); const s = new SaveFile(st)
  s.update({ best: 5 }); assert.equal(new SaveFile(st).data.best, 5)
}
// Step 91: the loadout keeps string choices only, and an old save gets an empty one
{
  const m = new Map<string, string>()
  const kv: KV = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v) }, removeItem: (k) => { m.delete(k) } }
  assert.deepEqual(migrate({ best: 3 }, kv).loadout, {})
  assert.deepEqual(migrate({ loadout: { long: 'shotgun', side: 4 } }, kv).loadout, { long: 'shotgun' })
}
console.log('save tests passed')
