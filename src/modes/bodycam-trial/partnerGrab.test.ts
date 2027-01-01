import assert from 'node:assert/strict'
import { FOOTPRINT } from './asylum.ts'
import { Partner } from './partner.ts'
import { GRAB, Hunt, Struggle, type Holder, type Mate } from './partnerGrab.ts'
import { ZOMBIE, advance, hearShot, keepOff, makeZombie, place, spawnPoint, strike, type Zombie } from './zombieBrain.ts'

const entry = (x = 0, z = 0): Holder => ({ alive: true, root: { visible: true, position: { x, y: 0, z } } })
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

/** A walker 2 m from the partner, with the player further back. */
function scene(roll = 0) {
  const mind = makeZombie(5)
  place(mind, -1, -4, 0, 'shamble')
  const hunter = { mind, entry: entry(-1, -4) }
  const mate: Mate = { x: -1, z: -2, held: null, struck: 0 }
  const player = { x: 0.3, z: 0.5, down: false }
  return { mind, hunter, mate, player, hunt: new Hunt(() => roll) }
}

// It takes the nearer of the two, and only on a good roll. One roll each approach.
{
  const { hunter, mate, player, hunt } = scene()
  hunt.update(0.02, [hunter], player, undefined)
  assert.equal(hunt.hunter, null, 'no partner has joined')
  hunt.update(0.02, [hunter], { ...player, x: -1, z: -3 }, mate)
  assert.equal(hunt.hunter, null, 'the player is nearer')
  hunt.update(0.02, [hunter], player, mate)
  assert.equal(hunt.hunter, hunter)
  assert.equal(mate.held, null, 'still two metres away')

  const shy = scene(0.99)
  let rolls = 0
  const once = new Hunt(() => (rolls++, 0.99))
  for (let i = 0; i < 50; i++) once.update(0.02, [shy.hunter], shy.player, shy.mate)
  assert.equal(rolls, 1)
  shy.mind.z = -9
  once.update(0.02, [shy.hunter], shy.player, shy.mate)
  shy.mind.z = -4
  once.update(0.02, [shy.hunter], shy.player, shy.mate)
  assert.equal(rolls, 2)
  for (const mode of ['lurk', 'freeze', 'claw', 'stagger', 'dead', 'waiting'] as const) {
    const s = scene()
    s.mind.mode = mode
    s.hunt.update(0.02, [s.hunter], s.player, s.mate)
    assert.equal(s.hunt.hunter, null, mode)
  }
}

/** Runs until it has hold, at any frame rate. */
function pinned(dt = 1 / 60) {
  const s = scene()
  let t = 0
  for (; !s.mate.held && t < GRAB.chase; t += dt) {
    s.hunt.update(dt, [s.hunter], s.player, s.mate)
    advance(s.mind, { x: s.mate.x, z: s.mate.z, fx: 0, fz: -1 }, [s.mind], dt)
  }
  assert.equal(s.mate.held, s.hunter.entry, `never got hold at ${dt}`)
  return { ...s, dt }
}

// A hit of any kind breaks the grip, and so does the wearer going down.
for (const part of ['limb', 'torso', 'head'] as const) {
  const { hunt, mind, hunter, mate, player } = pinned()
  strike(mind, part, 0, -1)
  hunt.update(0.02, [hunter], player, mate)
  assert.equal(mate.held, null)
  assert.equal(hunt.hunter, null)
  // Nothing else has a go straight away.
  const next = { mind: makeZombie(8), entry: entry() }
  place(next.mind, -1, -4, 0, 'shamble')
  for (let t = 0.1; t < GRAB.rest - 0.1; t += 0.1) hunt.update(0.1, [next], player, mate)
  assert.equal(hunt.hunter, null)
  for (let i = 0; i < 4; i++) hunt.update(0.1, [next], player, mate)
  assert.equal(hunt.hunter, next)
}
{
  const { hunt, hunter, mate, player } = pinned()
  hunt.update(0.02, [hunter], { ...player, down: true }, mate)
  assert.equal(mate.held, null)
}

// Left alone, the partner takes blows and then throws it off, whatever the frame rate.
for (const dt of [1 / 144, 1 / 60, 1 / 24, 0.075]) {
  const { hunt, mind, hunter, mate, player } = pinned(dt)
  let t = 0, blows = 0
  while (mate.held && t < 10) {
    t += dt
    hunt.update(dt, [hunter], player, mate)
    if (advance(mind, { x: mate.x, z: mate.z, fx: 0, fz: -1 }, [mind], dt)) blows++
  }
  assert.ok(Math.abs(t - GRAB.holds) < 0.16, `held ${t} s at ${dt}`)
  assert.ok(blows >= 2 && blows <= 6, `${blows} blows`)
  assert.equal(mind.mode, 'stagger')
  const health = mind.health
  for (let s = 0; s < 0.6; s += dt) advance(mind, { x: player.x, z: player.z, fx: 0, fz: -1 }, [mind], dt)
  assert.ok(gap(mind, mate) > 1.05, `only thrown to ${gap(mind, mate)}`)
  assert.equal(mind.health, health, 'the kill is left to the player')
}

// The pose is still at rest, moves without a jump and comes back to rest.
{
  const s = new Struggle(), mate: Pick<Mate, 'held' | 'struck'> = { held: null, struck: 0 }
  s.update(0.02, mate)
  assert.ok(Object.values(s.pose()).every(n => n === 0))
  mate.held = entry()
  let last = s.pose(), wildest = 0
  for (let i = 0; i < 600; i++) {
    if (i === 360) mate.held = null
    s.update(1 / 120, mate)
    const now = s.pose()
    for (const key of ['lean', 'turn', 'roll'] as const) assert.ok(Math.abs(now[key] - last[key]) < 0.06, key)
    wildest = Math.max(wildest, Math.abs(now.lampYaw))
    last = now
  }
  assert.ok(wildest > 0.2 && wildest < 0.45)
  assert.equal(s.weight, 0)
  assert.ok(Object.values(s.pose()).every(n => n === 0))
}

// The partner is rocked back a step, faces it, shouts once, and gets a breath
// back before the thanks. The nearer threat to the player no longer matters.
{
  const player = { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 }, yaw: 0, down: false }
  const mate = new Partner(player), said: string[] = []
  const holder = entry(mate.x, mate.z - 0.72), other = entry(0.2, -1)
  const from = { x: mate.x, z: mate.z }
  let t = 10
  const run = (seconds: number) => {
    for (const end = t + seconds; t < end; t += 1 / 60) {
      mate.update(1 / 60, player, [holder, other], t)
      if (mate.patrol.line) said.push(mate.patrol.line.kind)
    }
  }
  mate.held = holder
  run(3)
  assert.equal(mate.target, holder)
  assert.deepEqual(said, ['grabbed'])
  assert.ok(gap(mate, from) > 0.2 && gap(mate, from) < 0.4)
  assert.ok(Math.cos(mate.aim - Math.atan2(holder.root.position.x - mate.x, holder.root.position.z - mate.z)) > 0.99)
  mate.held = null
  holder.alive = other.alive = false
  run(0.7)
  assert.ok(!said.includes('freed'))
  run(0.6)
  assert.deepEqual(said, ['grabbed', 'freed'])
}

// Whole encounters. The partner is caught now and then, not all the time, the
// player is still the one mostly attacked, and nobody walks through the player.
const dt = 1 / 30, runs = 60, length = 60
let grabs = 0, unhelped = 0, onMate = 0, onPlayer = 0, longest = 0, closest = Infinity
for (let seed = 0; seed < runs; seed++) {
  const { random } = makeZombie(9000 + seed), aim = makeZombie(400 + seed).random
  const player = { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 }, yaw: 0, down: false }
  const minds = [0, 1, 2].map(i => makeZombie(101 + 37 * i + 1000 * seed))
  const hunters: { mind: Zombie; entry: Holder }[] = minds.map(mind => ({ mind, entry: { ...entry(), alive: false } }))
  const mate = new Partner(player), hunt = new Hunt(makeZombie(78 + seed).random)
  place(minds[0], 0.55, -6.3, 2.75, 'lurk')
  hearShot(minds[0])
  let held = 0, trigger = 1
  for (let t = 0; t < length; t += dt) {
    const { position: p } = player
    player.velocity.z = -0.9 * Math.sin(0.35 * t)
    p.z += player.velocity.z * dt
    const near = minds.filter(o => o.mode !== 'waiting' && o.mode !== 'dead').sort((a, b) => gap(a, p) - gap(b, p))[0]
    if (near) {
      const turn = Math.atan2(p.x - near.x, p.z - near.z) - player.yaw
      player.yaw += Math.max(-3 * dt, Math.min(3 * dt, Math.atan2(Math.sin(turn), Math.cos(turn))))
      // Every other player fires now and then and mostly misses.
      if (seed % 2 && (trigger -= dt) < 0) {
        trigger = 0.8 + aim()
        if (aim() < 0.4) strike(near, 'torso', 0, 0)
      }
    }
    const viewer = { ...p, fx: -Math.sin(player.yaw), fz: -Math.cos(player.yaw) }
    const before = mate.held
    hunt.update(dt, hunters, { ...p, down: false }, mate)
    if (mate.held && !before) grabs++
    held = mate.held ? held + dt : 0
    longest = Math.max(longest, held)
    minds.forEach((o, i) => {
      const spot = (o.mode === 'waiting' ? t > [0, 6, 14][i] : o.mode === 'dead' && o.timer > ZOMBIE.corpse) && spawnPoint(viewer, random)
      if (spot) place(o, spot.x, spot.z, Math.atan2(p.x - spot.x, p.z - spot.z), 'shamble')
      const prey = hunt.hunter?.mind === o ? { ...viewer, x: mate.x, z: mate.z } : viewer
      advance(o, prey, minds, dt)
      if (prey !== viewer) {
        keepOff(o, viewer)
        // Against a wall there is only so much room to be kept off into.
        if (Math.abs(o.x) < 1.45 && o.z > -7 && o.z < 4.3) closest = Math.min(closest, gap(o, p))
      }
      Object.assign(hunters[i].entry.root.position, { x: o.x, z: o.z })
      hunters[i].entry.alive = o.mode !== 'waiting' && o.mode !== 'dead'
      if (o.mode === 'claw') prey === viewer ? onPlayer += dt : onMate += dt
    })
    mate.update(dt, player, hunters.map(h => h.entry), t)
    assert.ok(Math.abs(mate.x) <= FOOTPRINT.x && mate.z <= FOOTPRINT.near && mate.z >= FOOTPRINT.far)
    if (before && !mate.held && minds.some(o => o.mode === 'stagger' && o.timer > GRAB.reel - 2 * dt)) unhelped++
  }
}
const perMinute = grabs / runs * 60 / length
console.log(`partner grabbed ${perMinute.toFixed(2)} a minute, ${unhelped}/${grabs} unhelped, clawed ${(onMate / runs).toFixed(1)} s against ${(onPlayer / runs).toFixed(1)} s for the player`)
assert.ok(perMinute > 0.4 && perMinute < 2.5, `grabbed ${perMinute} a minute`)
assert.ok(onMate < onPlayer)
assert.ok(longest < GRAB.holds + 0.1)
assert.ok(closest > ZOMBIE.hold - 0.01, `walked through the player, ${closest}`)
