import assert from 'node:assert/strict'
import type { KV } from '../save.ts'
import { SafeStore } from '../save.ts'
import { startStock } from './supplies.ts'
import { newBase } from '../base.ts'
import { CAMPAIGN, CampaignStore, newCampaign, nightDone, nightWave, flowGap, flowBatch, nightDark, clock, migrateCampaign } from './campaign.ts'

const mem = (): KV => {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }
}

// night count and the dead carry over
{
  let c = newCampaign()
  assert.equal(c.night, 1)
  c = nightDone(c, [3, 7], 40)
  assert.equal(c.night, 2); assert.deepEqual(c.dead, [3, 7]); assert.equal(c.kills, 40)
  c = nightDone(c, [7, 1], 25)
  assert.equal(c.night, 3); assert.deepEqual(c.dead, [1, 3, 7]); assert.equal(c.kills, 65)
}
// save round trip, its own key, wipe
{
  const kv = mem(), s = new CampaignStore(kv)
  assert.equal(s.load(), null)
  const c = nightDone(newCampaign(), [2], 12)
  s.save(c)
  assert.ok(kv.getItem(CAMPAIGN.key))
  assert.deepEqual(new CampaignStore(kv).load(), c)
  s.wipe(); assert.equal(s.load(), null)
}
// broken or odd saves: nothing, or cleaned up; blocked storage never throws
{
  const kv = mem(); kv.setItem(CAMPAIGN.key, '{bad'); assert.equal(new CampaignStore(kv).load(), null)
  assert.equal(migrateCampaign({ night: 0 }), null)
  assert.deepEqual(migrateCampaign({ night: 4.7, dead: [5, 5, -1, 'x', 2], kills: -3 }), { version: CAMPAIGN.version, night: 4, dead: [2, 5], kills: 0, inv: null, supplies: startStock(), short: [], store: null, base: newBase(), health: [], gear: null, wounds: [], rot: -1, needs: null, nerve: -1, people: [], me: null, fallen: [], defences: [], raids: [], raidsDone: 0, nests: [], orders: [], medals: 0, hqNote: [], hqGun: null })
  const blocked: KV = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }
  const st = new CampaignStore(new SafeStore(blocked)); st.save(newCampaign()); assert.equal(st.load()?.night, 1)
}
// the flow: calm at first, quickest near the peak, nothing at dawn
{
  const T = CAMPAIGN.nightSec
  assert.equal(flowGap(5), Infinity)
  assert.equal(flowGap(T - 10), Infinity)
  const dusk = flowGap(CAMPAIGN.calm + 1), peak = flowGap(T * CAMPAIGN.peakAt)
  assert.ok(Math.abs(peak - CAMPAIGN.gap.busy) < 0.01)
  assert.ok(dusk > peak * 2)
  // roughly how many come in a night: enough to fight, not a flood
  let n = 0, next = 0
  for (let t = 0; t < T; t += 0.1) if (t >= next) { const g = flowGap(t); if (g < Infinity) { n++; next = t + g } }
  assert.ok(n > 150 && n < 350, `zombies in a night: ${n}`)
}
// later nights are tougher; batches are real kinds
{
  assert.equal(nightWave(1), 1)
  assert.ok(nightWave(10) > nightWave(5))
  const kinds = new Set(['shambler', 'runner', 'crawler', 'tank', 'howler', 'gasbag', 'stalker'])
  for (const k of flowBatch(8)) assert.ok(kinds.has(k))
  assert.ok(flowBatch(1).length > 0)
}
// light and clock
{
  assert.equal(nightDark(0), 0); assert.equal(nightDark(CAMPAIGN.nightSec / 2), 1); assert.equal(nightDark(CAMPAIGN.nightSec), 0)
  assert.equal(clock(0), '12:00'); assert.equal(clock(CAMPAIGN.nightSec - 61), '1:01')
}
console.log('campaign tests passed')
// Step 63: the dump's store survives a save round trip
{
  const c = newCampaign(); c.store = { stacks: [{ id: 'cloth', n: 3 }], pack: 'none' }
  assert.deepEqual(migrateCampaign(JSON.parse(JSON.stringify(c)))!.store, c.store)
}
