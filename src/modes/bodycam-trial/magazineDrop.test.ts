import assert from 'node:assert/strict'
import { magazineImpacts, takeMagazineImpact } from './magazineImpact.ts'
import { reloadCues, seeded } from './foley.ts'
import { DROP, fall, flatness, reach, release, type Quat, type Spent, type Vec } from './magazineDrop.ts'
import { pistolAction } from './pistolMotion.ts'

// The well empties as the pistol lets go, and the swap to the next magazine
// happens while the hand holding it is at the bottom of its reach.
const RELOAD = 1.25
const magazineAt = (t: number) =>
  pistolAction({ ammo: 0, reloadTime: RELOAD, reloadRemaining: (1 - t) * RELOAD }, Infinity).magazine
assert.equal(magazineAt(DROP.release), 0)
assert.ok(magazineAt(DROP.release + 0.02) > 0)
assert.equal(magazineAt(DROP.fresh), 375)

// Raked as it sits in the grip, at the height the raised pistol holds it.
const HELD: Vec = [0.1, 1.22, -0.4]
const RAKED: Quat = [Math.sin(-0.1), 0, 0, Math.cos(-0.1)]
const still = { x: 0, z: 0 }, ahead = { x: 0, z: -1 }
const drop = (seed: number, carried = still, floor = 0, at = HELD) =>
  release([at[0], at[1] + floor, at[2]], RAKED, carried, ahead, floor, seeded(seed))

function settle(o: Spent, dt = 1 / 60) {
  for (let t = 0; t < 4 && !o.resting; t += dt) {
    fall(o, dt)
    assert.ok([...o.at, ...o.turn].every(Number.isFinite))
    assert.ok(o.at[1] >= o.floor + reach(o.turn) - 1e-3, 'never sinks into the tiles')
    assert.ok(Math.abs(o.at[0]) <= DROP.wall && o.at[2] >= DROP.far && o.at[2] <= DROP.near)
  }
  return o
}

const landings: number[] = [], places: Vec[] = []
for (let seed = 1; seed <= 60; seed++) {
  const o = settle(drop(seed))
  assert.ok(o.resting, 'comes to rest')
  assert.ok(o.age < 2.5)
  // Flat on a broad side, not balanced on an edge.
  assert.ok(flatness(o.turn) > 0.9999)
  assert.ok(Math.abs(o.at[1] - DROP.half[0]) < 1e-3)
  // Ahead of the boots, and still close to the player.
  assert.ok(o.at[2] < HELD[2] - 0.1 && o.at[2] > -2, `${o.at}`)
  landings.push(o.landed!)
  places.push(o.at)
  const before = structuredClone(o)
  fall(o, 1)
  assert.deepEqual(o, before)
}

// Reloading on the spot scatters them.
for (const [axis, spread] of [[0, 0.25], [2, 0.35]]) {
  const along = places.map(p => p[axis])
  assert.ok(Math.max(...along) - Math.min(...along) > spread)
}

// Without physics, the timed fallback approximates a standing drop.
const heard = (at: number) => reloadCues(at - 1e-6, at + 1e-6, false).includes('clatter')
const cue = Array.from({ length: 1000 }, (_, i) => i / 1000).find(heard)!
for (const landed of landings) {
  assert.ok(Math.abs(DROP.release * RELOAD + landed - cue * RELOAD) < 0.045, `${landed}`)
}

// A running reload crosses the first bounce mid-frame. The sound stays
// at that tile, even when a single update also includes the entire slide.
{
  const carried = { x: 1.1, z: -3.4 }
  const reference = drop(7, carried, 1.5)
  while (reference.landed === null && reference.age < 2) fall(reference, 1 / 240)
  const landed = reference.landed
  if (landed === null) throw new Error('Expected a floor contact')
  const expected = [reference.at[0], reference.floor, reference.at[2]]
  for (const dt of [1 / 144, 1 / 30, 0.075, 3]) {
    const body = drop(7, carried, 1.5)
    const hits = []
    for (let t = 0; t < 4; t += dt) {
      const hit = fall(body, dt)
      if (hit) {
        assert.ok(t <= landed && t + dt >= landed - 1e-9)
        hits.push(hit)
      }
    }
    assert.deepEqual(hits, [expected])
  }
}

// Consuming the impact must keep the timed cue suppressed until disposal.
{
  const camera = {}, hit: Vec = [0.2, 0, -1.1]
  magazineImpacts.set(camera, hit)
  assert.equal(takeMagazineImpact({}), undefined)
  assert.equal(takeMagazineImpact(camera), hit)
  assert.equal(takeMagazineImpact(camera), null)
  assert.ok(magazineImpacts.has(camera))
  magazineImpacts.delete(camera)
  assert.equal(takeMagazineImpact(camera), undefined)
}

// The same fall at any frame rate, whatever the floor's height.
const [slow, fast] = [1 / 20, 1 / 144].map(dt => settle(drop(7), dt))
slow.at.forEach((v, i) => assert.ok(Math.abs(v - fast.at[i]) < 1e-9))
const raised = settle(drop(7, still, 1.5))
assert.ok(Math.abs(raised.at[1] - 1.5 - fast.at[1]) < 1e-3)

// A reload on the run carries it along. A wall sends it back.
const run = settle(drop(7, { x: 0, z: -3.6 }))
assert.ok(run.at[2] < fast.at[2] - 1)
settle(drop(7, { x: 3.6, z: 0 }, 0, [1.9, 1.22, 0]))
settle(drop(7, { x: 0, z: -3.6 }, 0, [0, 1.22, -7.6]))

const held = drop(3), same = structuredClone(held)
fall(held, 0)
assert.deepEqual(held, same)
console.log(`bodycam magazine drop tests passed (first touch ${Math.min(...landings).toFixed(3)} to ${Math.max(...landings).toFixed(3)} s)`)
