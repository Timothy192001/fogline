import assert from 'node:assert/strict'
import { DOORS, HALL, buildAsylum } from './asylum.ts'
import { POUND, SHUT, doorHit, doorThud, hinge, knock, makePounder, rattle, type Blow } from './doorPound.ts'
import { seeded } from './foley.ts'

// Only leaves the player can reach that are shut. The boarded one is loosest.
assert.deepEqual(SHUT.map(d => d.at), [-0.1, 0.7, 3.55])
assert.equal(Math.max(...SHUT.map(d => d.slack)), SHUT.find(d => DOORS[d.door].boarded)!.slack)

// The layout marks each leaf's own vertices: all of the leaf, and no frame,
// wall or plank. Everything marked turns about the hinge without passing it.
const set = buildAsylum()
for (const shut of SHUT) {
  const { x, z } = hinge(shut)
  let count = 0
  for (const [name, s] of set) {
    for (const { from, to } of (s.leaves ?? []).filter(l => l.door === shut.door)) {
      assert.ok(['wood', 'iron', 'glass'].includes(name))
      count += to - from
      for (let i = from; i < to; i++) {
        const [px, py, pz] = s.position.slice(i * 3, i * 3 + 3)
        assert.ok(Math.abs(px - x) < 0.09 && py > 0 && py < shut.height, `${name} ${px} ${py}`)
        assert.ok(pz > z - 1e-6 && pz < z + shut.width)
      }
      // Whole solids only: no triangle joins a leaf to anything else.
      for (let i = 0; i < s.index.length; i += 3) {
        const inside = s.index.slice(i, i + 3).filter(k => k >= from && k < to).length
        assert.ok(inside === 0 || inside === 3)
      }
    }
  }
  assert.ok(count > 200)
}
assert.equal(new Set(set.get('wood')!.leaves!.map(l => l.door)).size, DOORS.length)

// A blow opens the leaf into the room, never the hall, and it settles shut.
for (const { slack } of SHUT) {
  const ends: number[] = []
  for (const fps of [20, 60, 144]) {
    const leaf = { angle: 0, speed: 0 }
    knock(leaf, slack, 1)
    let widest = 0, at = 0
    for (let t = 0; t < 1.5; t += 1 / fps) {
      rattle(leaf, slack, 1 / fps)
      assert.ok(leaf.angle >= 0 && leaf.angle <= slack)
      widest = Math.max(widest, leaf.angle)
      if (leaf.angle || leaf.speed) at = t
    }
    assert.ok(widest > slack * 0.6)
    assert.deepEqual(leaf, { angle: 0, speed: 0 })
    ends.push(at)
  }
  assert.ok(Math.max(...ends) < 1.2 && Math.max(...ends) - Math.min(...ends) < 0.12)
  const soft = { angle: 0, speed: 0 }
  knock(soft, slack, 0.3)
  let widest = 0
  for (let i = 0; i < 60; i++) { rattle(soft, slack, 1 / 60); widest = Math.max(widest, soft.angle) }
  assert.ok(widest > 0 && widest < slack * 0.4)
}

function listen(seconds: number, player: { x: number; z: number }, busy: (t: number) => boolean, seed = 5) {
  const pounder = makePounder(seeded(seed)), heard: (Blow & { t: number })[] = []
  for (let i = 0; i < seconds * 60; i++) {
    const blow = pounder.step(1 / 60, player, busy(i / 60))
    if (blow) heard.push({ ...blow, t: i / 60 })
  }
  return { heard, pounder }
}

// It opens on the boarded door, works itself up and ends with its full weight.
for (let seed = 1; seed < 40; seed++) {
  const { heard } = listen(240, { x: 0, z: 0 }, () => false, seed)
  assert.ok(Math.abs(heard[0].t - POUND.first) < 0.05 && DOORS[heard[0].shut.door].boarded)
  let bouts = 0
  heard.forEach((b, i) => {
    assert.ok(b.force > 0.3 && b.force <= 1)
    if (b.last) {
      bouts++
      assert.ok(b.force === 1 && b.count + 1 >= POUND.blows[0] && b.count < POUND.blows[1])
      if (heard[i + 1]) {
        assert.ok(heard[i + 1].t - b.t >= POUND.rest[0] && heard[i + 1].count === 0)
        assert.notEqual(heard[i + 1].shut, b.shut)
      }
    } else if (heard[i + 1]) {
      assert.ok(heard[i + 1].t - b.t < 1.7 && heard[i + 1].t - b.t > 0.3 && heard[i + 1].shut === b.shut)
    }
  })
  assert.ok(bouts >= 4 && bouts <= 10)
}

// A fight holds it off without losing its place, and never cuts a bout short.
{
  const { heard } = listen(60, { x: 0, z: 0 }, t => t < 20 || t > 20.1)
  assert.ok(heard[0].t >= 20 && heard.at(-1)!.last)
}
// Nothing pounds out of earshot, or on the door the player is pressed against.
assert.equal(listen(120, { x: 0, z: -7.2 }, () => false).heard.length, 0)
assert.ok(listen(300, { x: 1.68, z: 0.7 }, () => false).heard.every(b => !DOORS[b.shut.door].boarded))

// A round stops the bout it goes through, and only that one.
{
  const pounder = makePounder(seeded(9))
  let blow: Blow | undefined
  while (!blow) blow = pounder.step(1 / 60, { x: 0, z: 0 }, false)
  assert.equal(pounder.hush(SHUT.find(d => d !== blow!.shut)!), false)
  assert.equal(pounder.hush(blow.shut), true)
  assert.equal(pounder.hush(blow.shut), false)
  let quiet = 0
  while (!pounder.step(1 / 60, { x: 0, z: 0 }, false)) quiet += 1 / 60
  assert.ok(quiet >= POUND.hush[0] - 0.1)
}

// Aim: through the leaf, over it, beside it, down the hall and the other way.
const boarded = SHUT.find(d => DOORS[d.door].boarded)!
assert.equal(doorHit([0, 1.4, 0.7], [1, 0, 0])?.shut, boarded)
assert.equal(doorHit([0, 1.4, 0.7], [1, 0, 0])?.distance, HALL.wall)
assert.equal(doorHit([0, 1.4, 0.7], [0.8, 0.6, 0]), undefined)
assert.equal(doorHit([0, 1.4, 1.5], [1, 0, 0]), undefined)
assert.equal(doorHit([0, 1.4, 0.7], [0, 0, -1]), undefined)
assert.notEqual(doorHit([0, 1.4, 0], [-1, 0, 0])?.shut, boarded)

// Heavy, unclipped, and rattling on after the thump.
for (const rate of [44100, 48000]) {
  const d = doorThud(rate, 31), energy = (a: number, b: number) => d.subarray(a * rate, b * rate).reduce((s, x) => s + x * x, 0)
  assert.deepEqual(doorThud(rate, 31), d)
  assert.ok(d.every(x => Math.abs(x) <= 0.89))
  assert.ok(energy(0, 0.1) > 20 * energy(0.3, 0.4) && energy(0.1, 0.4) > 0.5)
  assert.ok(Math.abs(d[d.length - 1]) < 1e-4)
}
