import assert from 'node:assert/strict'
import { WOUNDS, PARTS, Wounds, woundKind, woundPart } from './wounds.ts'

// wound rolls: mostly scratches, some cuts, bites rare; bites likelier later and from Stalkers (10,000 rolls)
{
  const count = (round: number, stalker = false) => {
    const c = { scratch: 0, cut: 0, bite: 0 }
    for (let i = 0; i < 10000; i++) c[woundKind(round, (i + 0.5) / 10000, stalker)]++
    return c
  }
  const r1 = count(1), r20 = count(20), st = count(1, true)
  assert.ok(r1.scratch > r1.cut && r1.cut > r1.bite, JSON.stringify(r1))
  assert.ok(Math.abs(r1.bite / 10000 - WOUNDS.bite) < 0.002)
  assert.ok(Math.abs(r1.cut / 10000 - WOUNDS.cut) < 0.002)
  assert.ok(r20.bite > r1.bite)
  assert.ok(r20.bite / 10000 <= WOUNDS.biteMax + 1e-3, 'capped')
  assert.ok(st.bite >= r1.bite * (WOUNDS.stalkerBite - 0.1))
}
// parts follow their weights, every part reachable
{
  const seen = new Map<string, number>()
  for (let i = 0; i < 1000; i++) { const p = woundPart(i / 1000); seen.set(p, (seen.get(p) ?? 0) + 1) }
  for (const p of PARTS) assert.ok((seen.get(p) ?? 0) > 0, p)
  assert.ok(seen.get('torso')! > seen.get('head')!)
}
// bleed rates: cuts bleed, scratches don't, they add up to a cap; a bandage stops the worst first
{
  const w = new Wounds()
  w.add('armL', 'scratch'); assert.equal(w.bleed, 0); assert.equal(w.bleeding, false)
  w.add('torso', 'cut'); assert.equal(w.bleed, WOUNDS.bleed.cut)
  w.add('legR', 'bite'); assert.equal(w.bleed, WOUNDS.bleed.cut + WOUNDS.bleed.bite)
  for (let i = 0; i < 5; i++) w.add('armR', 'cut')
  assert.equal(w.bleed, WOUNDS.bleedMax)
  const b = w.bandage()!; assert.equal(b.kind, 'cut')
}
{
  const w = new Wounds()
  w.add('torso', 'bite'); w.add('armL', 'cut')
  assert.equal(w.bandage()!.kind, 'cut'); assert.equal(w.bandage()!.kind, 'bite'); assert.equal(w.bleed, 0)
  assert.equal(w.bandage(), null)
}
// time: an open cut clots, scratches and bandaged cuts heal and go, bites stay
{
  const w = new Wounds()
  w.add('armL', 'scratch'); w.add('torso', 'cut'); w.add('legL', 'bite')
  w.update(WOUNDS.clots + 1)
  assert.equal(w.list.find((x) => x.kind === 'cut')!.bandaged, true, 'clotted')
  assert.equal(w.has('scratch'), false)
  w.update(WOUNDS.bandagedHeals + 1)
  assert.deepEqual(w.list.map((x) => x.kind), ['bite'])
}
// dawn keeps only bites; save round trip; too many wounds drop the oldest non-bites
{
  const w = new Wounds()
  w.add('legL', 'bite'); w.add('armL', 'cut'); w.dawn()
  assert.deepEqual(w.toJSON(), [{ part: 'legL', kind: 'bite', age: 0, bandaged: true }])
  const v = new Wounds(); v.load([...w.toJSON(), { part: 'tail', kind: 'cut' }, 'x']); assert.equal(v.list.length, 1); assert.equal(v.list[0].bandaged, true)
  const m = new Wounds(); m.add('head', 'bite'); for (let i = 0; i < 20; i++) m.add('torso', 'scratch')
  assert.equal(m.list.length, WOUNDS.max); assert.ok(m.has('bite'))
}
console.log('wounds ok')
