import assert from 'node:assert/strict'
import { CAMPAIGN } from './campaign.ts'
import { NIGHT } from './night.ts'
import { FOGLIGHT, wallAt, roundStrength, standWall, standDawn, smallHoursFog, dawnFog, beamGain, beamFade } from './foglight.ts'

const W = FOGLIGHT.wall, T = CAMPAIGN.nightSec
// the wall: nothing before it starts or after it has settled; rolls from far out to the wire, always closer
{
  assert.equal(wallAt(-1).alpha, 0)
  assert.equal(wallAt(W.rollSec + W.settleSec + 0.1).alpha, 0)
  assert.equal(wallAt(0).z, W.from)
  assert.ok(Math.abs(wallAt(W.rollSec).z - W.to) < 1e-9)
  let z = -Infinity
  for (let t = 0; t <= W.rollSec + W.settleSec; t += 0.25) { const w = wallAt(t); assert.ok(w.z >= z - 1e-9); z = w.z }
  // seen while rolling, thins once there, no jumps second by second
  assert.ok(wallAt(W.rollSec * 0.5).alpha > 0.9)
  assert.ok(wallAt(W.rollSec + W.settleSec * 0.75).alpha < wallAt(W.rollSec).alpha)
  for (let t = 0; t < W.rollSec + W.settleSec; t += 0.1) {
    assert.ok(Math.abs(wallAt(t + 0.1).alpha - wallAt(t).alpha) < 0.1, `alpha jump at ${t}`)
    assert.ok(Math.abs(wallAt(t + 0.1).density - wallAt(t).density) < 0.02, `density jump at ${t}`)
  }
  // the fog is thickest as it arrives, and back to normal after
  assert.ok(wallAt(W.rollSec).density > 0.8 * W.density)
  assert.equal(wallAt(W.rollSec + W.settleSec + 1).density, 0)
  // strength scales it
  assert.ok(wallAt(5, 1.4).alpha > wallAt(5, 0.7).alpha)
}
// rounds: thicker later, capped
{
  assert.equal(roundStrength(1), W.weak)
  assert.ok(roundStrength(6) > roundStrength(2))
  assert.equal(roundStrength(W.rounds), W.strong)
  assert.equal(roundStrength(40), W.strong)
}
// Last Stand: a wall at dusk and a thicker one in the small hours; the small hours keep the fog thicker until dawn
{
  const at = FOGLIGHT.stand.at
  assert.ok(standWall(at[0] * T + 5).alpha > 0)
  assert.equal(standWall(T * 0.35).alpha, 0) // the middle of the night: settled
  const small = standWall(at[1] * T + W.rollSec * 0.6)
  assert.ok(small.alpha > standWall(at[0] * T + W.rollSec * 0.6).alpha)
  assert.equal(smallHoursFog(T * 0.3), 1)
  assert.ok(smallHoursFog(T * (NIGHT.phases.smallHours + NIGHT.blend.small + 0.02)) > 1.15)
  assert.ok(Math.abs(smallHoursFog(T) - 1) < 1e-9)
}
// dawn: 0 before the last minute, 1 at the end; the fog lifts and the bank rises
{
  assert.equal(standDawn(T * 0.5), 0)
  assert.equal(standDawn(T), 1)
  assert.equal(dawnFog(0).mul, 1)
  assert.ok(Math.abs(dawnFog(1).mul - (1 - FOGLIGHT.dawn.lift)) < 1e-9)
  assert.ok(dawnFog(1, true).mul < dawnFog(1).mul)
  assert.ok(dawnFog(0.5).alpha > 0.5 && dawnFog(1).alpha === 0 && dawnFog(0).alpha === 0)
  assert.equal(dawnFog(1).rise, FOGLIGHT.dawn.rise)
}
// beams: brighter in thicker fog (capped both ways), and they fade rather than flash
{
  assert.equal(beamGain(FOGLIGHT.beams.ref), 1)
  assert.ok(beamGain(0.02) > beamGain(0.013))
  assert.equal(beamGain(0), FOGLIGHT.beams.min)
  assert.equal(beamGain(1), FOGLIGHT.beams.max)
  let l = 0
  l = beamFade(l, 1, 1 / 60)
  assert.ok(l > 0 && l < 0.1)
  for (let i = 0; i < 120; i++) l = beamFade(l, 1, 1 / 60)
  assert.equal(l, 1)
  l = beamFade(l, 0, 1 / 60)
  assert.ok(l > 0.9)
}
