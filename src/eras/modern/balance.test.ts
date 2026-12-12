import assert from 'node:assert/strict'
import { newSim, simSwarm, simCampaign, steadyDay, STEADY } from './balance.ts'
import { Rolls } from './campaign.ts'
import { HOLD } from './swarms.ts'

const r = new Rolls(5).next
const sw = (size: number) => ({ index: 0, day: 4, at: 0, warnAt: 0, sides: ['N' as const], size, final: false })
// a small swarm with ammo is held; a huge one with none breaks the desk
const a = newSim(1, 'hard'); a.save.colony.stock.ammo = 20
assert.equal(simSwarm(a, sw(10), r).held, true)
const b = newSim(1, 'hard'); b.save.colony.stock.ammo = 0
const lost = simSwarm(b, sw(400), r)
assert.equal(lost.held, false); assert.equal(lost.deskHp, 0)
// the steady morning sets jobs and starts building the garden first
const c = newSim(2, 'quiet'); c.save.colony.stock.materials = 30
steadyDay(c, r)
assert.equal(c.save.placed[0]?.id, STEADY.buildOrder[0])
// the same seed plays the same campaign; skill differs between campaigns
assert.deepEqual(simCampaign(3, 'hard'), simCampaign(3, 'hard'))
assert.notEqual(newSim(1, 'hard').skill, newSim(2, 'hard').skill)
assert.ok(HOLD.deskMendPerDay > 0)
console.log('holdfast balance ok')
