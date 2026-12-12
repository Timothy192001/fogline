// Step 42: marks maths (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CAST } from './cast.ts'
import { MARKS, tangentAxis, markDistance, pickWound, type Mark } from './marks.ts'

// the axis lies in the surface
const a = tangentAxis([0, 1, 1], [0, 0, 1])
assert.ok(Math.abs(a[2]) < 1e-9 && Math.abs(a[1] - 1) < 1e-9)
const b = tangentAxis([0, 0, 1], [0, 0, 1]) // straight into the surface: any line in it
assert.ok(Math.abs(b[2]) < 1e-9 && Math.abs(Math.hypot(...b) - 1) < 1e-9)

// a cut 6 cm long, 2 mm wide, on a surface facing +z
const cut: Pick<Mark, 'kind' | 'centre' | 'axis' | 'normal' | 'half' | 'width'> = { kind: 'cut', centre: [0, 0, 0], axis: [1, 0, 0], normal: [0, 0, 1], half: 0.03, width: 0.002 }
assert.ok(markDistance(cut, [0, 0, 0]).d < 0.01, 'on the line')
assert.ok(markDistance(cut, [0.01, 0.001, 0]).d < 1, 'inside, off centre')
assert.ok(markDistance(cut, [0, 0.004, 0]).d > 1, 'beside it')
assert.ok(markDistance(cut, [0, 0, 0.004]).d < 0.01, 'depth off the surface does not count')
assert.ok(markDistance(cut, [0.028, 0.001, 0]).d > markDistance(cut, [0, 0.001, 0]).d, 'the ends taper')
assert.ok(markDistance(cut, [0.04, 0, 0]).d > 5, 'past the end')
// a bandage is a cylinder round its axis: depth counts
const band = { ...cut, kind: 'bandage' as const, half: 0.04, width: 0.07 }
assert.ok(markDistance(band, [0, 0, 0.05]).d < 1)
assert.ok(markDistance(band, [0, 0, 0.09]).d > 1)

// wounds: the struck side's arm (never the far one), all kinds come up
const parts = new Set<string>(), kinds = new Set<string>()
for (let i = 0; i < 200; i++) {
  const w = pickWound((i * 0.618) % 1, (i * 0.377) % 1, 1)
  assert.ok(!/_r$/.test(w.part), `struck from the left, hit ${w.part}`)
  assert.ok(MARKS.parts[w.part] && MARKS.wound[w.kind])
  parts.add(w.part); kinds.add(w.kind)
}
assert.ok(parts.has('forearm_l') && parts.has('chest'))
assert.equal(kinds.size, 3)
assert.ok(!/_l$/.test(pickWound(0.1, 0.1, -1).part))

// every cast member's scars are the recipe's, and every scar name is placeable
for (const c of CAST) {
  const r = JSON.parse(readFileSync(`recipes/blight/${c.id}.json`, 'utf8'))
  assert.deepEqual(MARKS.cast[c.id] ?? [], r.blight?.scars ?? [], `${c.id} scars`)
  for (const s of r.blight?.scars ?? []) assert.ok(MARKS.scars[s], `scar ${s} has a place`)
}

console.log('marks tests passed')
