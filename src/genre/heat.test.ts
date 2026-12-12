import assert from 'node:assert/strict'
import { HeatMap, HEAT } from './heat.ts'

const m = new HeatMap()
m.event('rifle', 8, 8)
assert.equal(m.heatAt(8, 8), 4)
assert.equal(m.heatAt(8 + 16, 8), 2) // neighbour gets half
assert.equal(m.heatAt(8 + 32, 8), 0)
m.event('door', 8, 8)
assert.ok(Math.abs(m.heatAt(8, 8) - 4.05) < 1e-9)
m.event('sprint', 8, 8)
assert.ok(Math.abs(m.heatAt(8, 8) - 4.05) < 1e-9)
m.event('nonsense', 8, 8)

// fire is capped at fireMax
const f = new HeatMap()
f.event('fire', 0, 0, 100)
assert.equal(f.heatAt(0, 0), HEAT.fireMax)
f.event('fire', 0, 0, 5)
assert.equal(f.heatAt(0, 0), HEAT.fireMax)
f.event('generator', 0, 0, 2)
assert.equal(f.heatAt(0, 0), HEAT.fireMax + 6)

// decay
const d = new HeatMap()
d.addAt(0, 0, 10)
assert.equal(d.hour(1, () => 0.99), null)
assert.ok(Math.abs(d.heatAt(0, 0) - 9) < 1e-9)
for (let h = 2; h < 200; h++) d.hour(h, () => 0.99)
assert.equal(d.cells.size, 0)

// below scoutAt: never a scout
const b = new HeatMap()
b.addAt(0, 0, HEAT.scoutAt - 10)
assert.equal(b.hour(1, () => 0), null)

// above: scout, reset to half; three resets in the window -> pack
const s = new HeatMap()
s.addAt(100, 100, 120)
const r1 = s.hour(1, () => 0)!
assert.equal(r1.kind, 'scout')
assert.ok(Math.abs(s.heatAt(100, 100) - 120 * 0.9 * 0.5) < 1e-6)
s.addAt(100, 100, 120); assert.equal(s.hour(2, () => 0)!.kind, 'scout')
s.addAt(100, 100, 120); const p = s.hour(3, () => 0)!
assert.equal(p.kind, 'pack')
assert.ok(p.size >= 12 && p.size <= 20)
assert.deepEqual([p.i, p.j], s.cellOf(100, 100))
// resets outside the window do not count
const w = new HeatMap()
w.addAt(0, 0, 120); w.hour(1, () => 0)
w.addAt(0, 0, 120); w.hour(2, () => 0)
w.addAt(0, 0, 120); assert.equal(w.hour(60, () => 0)!.kind, 'scout')
// spawn 60-90 m away
const sp = s.spawnFor(p, Math.random)
const dist = Math.hypot(sp.x - p.x, sp.z - p.z)
assert.ok(dist >= 60 - 1e-9 && dist <= 90 + 1e-9)

// save / load
const re = HeatMap.load(JSON.parse(JSON.stringify(s.save())))
assert.ok(Math.abs(re.heatAt(100, 100) - s.heatAt(100, 100)) < 0.01)
assert.equal(HeatMap.load('junk').cells.size, 0)
console.log('heat ok')
