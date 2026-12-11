import assert from 'node:assert/strict'
import { DROPS, DROP_KINDS, DropRules, Buffs, pickDrop, dropShow } from './drops.ts'

assert.equal(DROP_KINDS.length, 6)
// the picker covers every kind in proportion
const seen: Record<string, number> = {}
const n = 60000
for (let i = 0; i < n; i++) { const k = pickDrop((i + 0.5) / n); seen[k] = (seen[k] ?? 0) + 1 }
const total = DROP_KINDS.reduce((s, k) => s + DROPS.kinds[k].w, 0)
for (const k of DROP_KINDS) assert.ok(Math.abs(seen[k] / n - DROPS.kinds[k].w / total) < 0.01, k)
// chance, cap per round, gap between
const r = new DropRules()
assert.equal(r.onKill(0, DROPS.chance + 0.001, 0.5), null) // roll too high
assert.ok(r.onKill(0, 0, 0.5)) // drops
assert.equal(r.onKill(DROPS.gap - 1, 0, 0.5), null) // too soon
let t = 0, got = 1
for (let i = 0; i < 20; i++) { t += DROPS.gap; if (r.onKill(t, 0, 0.5)) got++ }
assert.equal(got, DROPS.perRound) // capped
r.newRound()
assert.ok(r.onKill(t + DROPS.gap, 0, 0.5))
// the ruin's bias doubles the chance
const r2 = new DropRules()
assert.equal(r2.onKill(0, DROPS.chance * 1.5, 0.5), null)
assert.ok(r2.onKill(0, DROPS.chance * 1.5, 0.5, 2))
// about the right number over many kills
let drops = 0
const r3 = new DropRules()
let s = 5
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
for (let i = 0; i < 2000; i++) { if (i % 100 === 0) r3.newRound(); if (r3.onKill(i * 2, rnd(), rnd())) drops++ }
assert.ok(drops > 20 && drops <= 80, String(drops))
// timers
const b = new Buffs()
b.start('double'); b.start('resupply')
assert.ok(b.on('double') && !b.on('resupply'))
assert.deepEqual(b.update(10), [])
assert.ok(Math.abs(b.list()[0][1] - 20 / 30) < 1e-9)
assert.deepEqual(b.update(21), ['double'])
assert.ok(!b.on('double'))
// lying there: steady, then blinking, then gone
assert.deepEqual(dropShow(5), { visible: true, gone: false })
const blink = new Set<boolean>()
for (let a = DROPS.flash; a < DROPS.life; a += 0.05) blink.add(dropShow(a).visible)
assert.equal(blink.size, 2)
assert.equal(dropShow(DROPS.life).gone, true)
console.log('drops ok')
