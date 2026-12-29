import assert from 'node:assert/strict'
import { JOSTLE, Jostle, stagger } from './jostle.ts'
import { Partner } from './partner.ts'
import { ZOMBIE, advance, hearShot, makeZombie, place, spawnPoint, type Bystander } from './zombieBrain.ts'

const step = 1 / 60
const contact = (x: number, z: number) => ({ root: { visible: true, position: { x, y: 0, z } }, alive: true })

// The stagger starts and ends at rest, swings back once, and has no jump in it.
assert.equal(stagger(0), 0)
assert.equal(stagger(JOSTLE.lasts), 0)
assert.equal(stagger(Infinity), 0)
let high = 0, low = 0, last = 0
for (let age = 0; age < JOSTLE.lasts + 0.1; age += 1 / 240) {
  const now = stagger(age)
  assert.ok(Math.abs(now - last) < 0.2, `jump at ${age}`)
  high = Math.max(high, last = now)
  low = Math.min(low, now)
}
assert.ok(high > 0.85 && high < 1.1, `peak ${high}`)
assert.ok(low < -0.02 && low > -0.4, `swing back ${low}`)

/** Runs a body past a partner standing at the origin. */
function pass(x: number, speed: number, dt = step) {
  const jostle = new Jostle(), mate = { x: 0, z: 0 }, body = contact(x, -2)
  let barges = 0, thrown
  for (let t = 0; t < 4 / speed; t += dt) {
    body.root.position.z += speed * dt
    const push = jostle.update(dt, mate, [body])
    mate.x += push.x
    mate.z += push.z
    if (jostle.barged) {
      barges++
      thrown = jostle.barged
    }
  }
  return { mate, barges, thrown }
}

// A charge on either side knocks them off its line, once, at any frame rate.
for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
  for (const x of [-0.2, 0.2]) {
    const { mate, barges, thrown } = pass(x, 3.7, dt)
    assert.equal(barges, 1)
    assert.ok(thrown!.force > 0.6 && thrown!.force <= 1)
    assert.ok(Math.abs(Math.hypot(thrown!.x, thrown!.z) - 1) < 1e-9)
    assert.ok(mate.x * -Math.sign(x) > 0.15, `thrown clear, ${mate.x}`)
    assert.ok(Math.hypot(mate.x, mate.z) < 0.9, 'a stagger, not a flight')
  }
}
// A shambler only leans on them. One that keeps its distance is not felt.
assert.equal(pass(0.2, 0.7).barges, 0)
assert.ok(Math.abs(pass(0.2, 0.7).mate.x) > 0.1)
assert.deepEqual(pass(JOSTLE.space + JOSTLE.touch + 0.01, 3.7), { mate: { x: 0, z: 0 }, barges: 0, thrown: undefined })

// Neither the dead, the hidden, nor one that has just been put down there.
for (const change of [{ alive: false }, { hidden: true }, { jump: true }]) {
  const jostle = new Jostle(), body = contact(0, -3)
  body.alive = change.alive ?? true
  body.root.visible = !change.hidden
  jostle.update(step, { x: 0, z: 0 }, [body])
  body.root.position.z = change.jump ? -0.5 : -0.3
  const push = jostle.update(step, { x: 0, z: 0 }, [body])
  assert.equal(jostle.barged, undefined)
  if (!change.jump) assert.deepEqual(push, { x: 0, z: 0 })
}

// The lamp goes the way they were thrown, whichever way they face.
for (const heading of [0, 1.3, Math.PI, -2]) {
  const jostle = new Jostle(), body = contact(-0.9, 0)
  for (let i = 0; i < 12; i++) {
    body.root.position.x += 3.7 * step
    jostle.update(step, { x: 0, z: 0 }, [body])
  }
  const { yaw, lean, x, z } = jostle.pose(heading)
  assert.ok(lean > 0)
  assert.equal(Math.sign(yaw), Math.sign(x * Math.cos(heading) - z * Math.sin(heading)))
}

// Whole encounters: the three zombies, the partner and a player who turns to
// face the nearest. Nobody walks through the partner, and the partner does
// not keep them off the player.
let steps = 0, inside = 0, nearest = Infinity, clawing = 0, barges = 0, crowd = Infinity
for (let seed = 0; seed < 40; seed++) {
  const { random } = makeZombie(9000 + seed)
  const player = { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 }, yaw: 0 }
  const zombies = [0, 1, 2].map(i => makeZombie(101 + 37 * i + 1000 * seed))
  const contacts = zombies.map(() => ({ ...contact(0, 0), alive: false }))
  const mate = new Partner(player)
  place(zombies[0], 0.55, -6.3, 2.75, 'lurk')
  hearShot(zombies[0])
  for (let t = 0; t < 25; t += step) {
    const { position: p } = player
    if (seed % 2) {
      player.velocity.z = -1.4 * Math.sin(0.6 * t)
      p.z += player.velocity.z * step
    }
    const up = zombies.filter(o => o.mode !== 'waiting')
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
    if (up[0]) {
      const turn = Math.atan2(p.x - up[0].x, p.z - up[0].z) - player.yaw
      player.yaw += Math.max(-3 * step, Math.min(3 * step, Math.atan2(Math.sin(turn), Math.cos(turn))))
    }
    const viewer = { ...p, fx: -Math.sin(player.yaw), fz: -Math.cos(player.yaw) }
    const solid: Bystander[] = [...zombies, { x: mate.x, z: mate.z, mode: 'shamble' }]
    zombies.forEach((o, i) => {
      const spot = o.mode === 'waiting' && t > [0, 6, 14][i] && spawnPoint(viewer, random)
      if (spot) place(o, spot.x, spot.z, Math.atan2(p.x - spot.x, p.z - spot.z), 'shamble')
      advance(o, viewer, solid, step)
      contacts[i].alive = o.mode !== 'waiting'
      Object.assign(contacts[i].root.position, { x: o.x, z: o.z })
    })
    mate.update(step, player, contacts, t)
    if (mate.jostle.barged) barges++
    crowd = Math.min(crowd, Math.hypot(mate.x - p.x, mate.z - p.z))
    if (zombies.some(o => o.mode === 'claw')) clawing += step
    for (const o of zombies) {
      if (o.mode === 'waiting') continue
      const gap = Math.hypot(o.x - mate.x, o.z - mate.z)
      steps++
      nearest = Math.min(nearest, gap)
      if (gap < 0.45) inside++
    }
  }
}
assert.ok(inside / steps < 0.0005, `inside the partner ${inside} of ${steps}`)
assert.ok(nearest > 0.3, `nearest ${nearest}`)
assert.ok(crowd > 0.7, `partner pushed into the player, ${crowd}`)
assert.ok(barges > 5, `barges ${barges}`)
assert.ok(clawing / 40 > 15, `zombies held off the player, ${clawing / 40}`)
assert.ok(ZOMBIE.space === JOSTLE.space)

console.log('bodycam partner jostle tests passed')
