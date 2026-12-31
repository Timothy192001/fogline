import assert from 'node:assert/strict'
import { GRIP, gripPose, haul, letGo, makeVest, take, tension, type Holder } from './vestGrip.ts'
import { ZOMBIE, advance, makeZombie, place } from './zombieBrain.ts'

const walk = 1.85, sprint = 3.6
const RATES = [1 / 144, 1 / 60, 1 / 30, 0.075]
const near = (a: number, b: number, slop: number, what: string) => assert.ok(Math.abs(a - b) <= slop, `${what}: ${a} vs ${b}`)

/** Let a real zombie claw a wearer at the origin until a swipe lands, then
 * back straight off it on the host's own legs. */
function retreat(speed: number, dt: number, gripping = true) {
  const mind = makeZombie(11)
  place(mind, 0, -ZOMBIE.hold, 0, 'shamble')
  const zombie: Holder = { alive: true, root: { visible: true, position: mind } }
  const vest = makeVest<Holder>(), at = { x: 0, z: 0 }, v = { x: 0, z: 0 }
  const claw = () => {
    const landed = advance(mind, { ...at, fx: 0, fz: -1 }, [], dt)
    if (landed && gripping) take(vest, [zombie], mind.x, mind.z)
    return landed
  }
  for (let t = 0; !claw(); t += dt) assert.ok(t < 5, 'a swipe should land')
  let torn = Infinity, clear = Infinity, slowest = Infinity, dip = 0
  for (let t = dt; t < 3; t += dt) {
    v.z += (speed - v.z) * (1 - Math.exp(-13 * dt))
    at.z += v.z * dt
    haul(vest, at, v, dt)
    dip = Math.min(dip, gripPose(vest, 0, false).pitch)
    if (t > 0.3 && vest.grips.size) slowest = Math.min(slowest, v.z)
    if (!vest.grips.size) torn = Math.min(torn, t)
    if (Math.hypot(at.x - mind.x, at.z - mind.z) > 1.5) clear = Math.min(clear, t)
    claw()
  }
  return { torn, clear, slowest, dip }
}

// Nothing pulls while the zombie presses in, so standing still is unchanged.
assert.equal(tension(ZOMBIE.hold), 0)
assert.equal(tension(GRIP.taut), 1)
assert.ok(GRIP.free > sprint && GRIP.reach < ZOMBIE.touch)

// A hold costs the wearer time, but walking or running always gets them out,
// and about as fast at any frame rate.
for (const speed of [walk, sprint]) {
  const reference = retreat(speed, 1 / 240)
  for (const dt of RATES) {
    const held = retreat(speed, dt), loose = retreat(speed, dt, false)
    const label = `${speed} m/s at ${Math.round(1 / dt)} fps`
    assert.ok(held.clear - loose.clear > 0.3, `${label} is held back: ${held.clear} vs ${loose.clear}`)
    assert.ok(held.clear < 2, `${label} gets away: ${held.clear}`)
    assert.ok(held.slowest < 1.2, `${label} hauls: ${held.slowest}`)
    assert.ok(held.dip < -0.05, `${label} dips the lens: ${held.dip}`)
    near(held.torn, reference.torn, 0.15, `${label} tears`)
  }
}

// Holding back a step never moves the wearer further than the step itself, nor
// takes any speed towards the zombie or around it.
{
  const zombie: Holder = { alive: true, root: { visible: true, position: { x: 0, z: -0.95 } } }
  const grab = () => {
    const vest = makeVest<Holder>()
    take(vest, [zombie], 0, -0.95)
    assert.equal(vest.grips.size, 1)
    return vest
  }
  for (const dt of RATES) {
    const at = { x: 0, z: 0 }, v = { x: 1, z: sprint }
    assert.equal(haul(grab(), at, v, dt), true)
    near(v.x, 1, 1e-9, 'sideways')
    near(v.z, GRIP.hauling, 1e-9, 'away')
    near(at.z, (GRIP.hauling - sprint) * dt, 1e-9, 'undone')
    const into = { x: 0.5, z: -2 }
    assert.equal(haul(grab(), { x: 0, z: 0 }, into, dt), false)
    assert.deepEqual(into, { x: 0.5, z: -2 })
  }

  // Killed, hidden, out of reach or left alone, it lets go.
  const still = () => haul(vest, { x: 0, z: 0 }, { x: 0, z: 0 }, 1 / 60)
  let vest = grab()
  zombie.alive = false
  still()
  assert.equal(vest.grips.size, 0)
  take(vest, [zombie], 0, -0.95)
  assert.equal(vest.grips.size, 0)
  zombie.alive = true
  vest = grab()
  zombie.root.visible = false
  still()
  assert.equal(vest.grips.size, 0)
  zombie.root.visible = true
  vest = grab()
  haul(vest, { x: 0, z: GRIP.reach }, { x: 0, z: 0 }, 1 / 60)
  assert.equal(vest.grips.size, 0)
  vest = grab()
  for (let t = 0; t < GRIP.lasts - 0.1; t += 1 / 60) still()
  assert.equal(vest.grips.size, 1)
  for (let t = 0; t < 0.2; t += 1 / 60) still()
  assert.equal(vest.grips.size, 0)
  take(vest, [zombie], 3, 3) // somebody else's swipe
  assert.equal(vest.grips.size, 0)

  // A paused frame changes nothing.
  vest = grab()
  const v = { x: 0, z: sprint }
  assert.equal(haul(vest, { x: 0, z: 0 }, v, 0), false)
  assert.equal(v.z, sprint)
}

// The lens goes to whoever is pulling, swings past centre when they let go and
// then settles. Reduced motion keeps a fraction, with no shaking.
{
  const pulled = (x: number, z: number, yaw: number, reduced = false) => {
    const zombie: Holder = { alive: true, root: { visible: true, position: { x, z } } }
    const vest = makeVest<Holder>()
    take(vest, [zombie], x, z)
    for (let i = 0; i < 40; i++) haul(vest, { x: 0, z: 0 }, { x: 0, z: 0 }, 1 / 60)
    return { vest, zombie, pose: gripPose(vest, yaw, reduced) }
  }
  assert.ok(pulled(0, -1, 0).pose.pitch < -0.1 && pulled(0, -1, 0).pose.z < 0) // in front
  assert.ok(pulled(0, 1, 0).pose.pitch > 0.1 && pulled(0, 1, 0).pose.z > 0) // behind
  assert.ok(pulled(0, -1, Math.PI).pose.pitch > 0.1) // the same, after turning round
  assert.ok(pulled(1, 0, 0).pose.roll < -0.12 && pulled(-1, 0, 0).pose.roll > 0.12)
  near(pulled(0, -1, 0, true).pose.pitch, 0.16 * pulled(0, -1, 0).pose.pitch, 1e-9, 'reduced')

  const { vest, zombie } = pulled(0, -1, 0)
  zombie.alive = false
  let past = 0
  for (let i = 0; i < 90; i++) {
    haul(vest, { x: 0, z: 0 }, { x: 0, z: 0 }, 1 / 60)
    past = Math.max(past, gripPose(vest, 0, false).pitch)
  }
  assert.ok(past > 0.015 && past < 0.05, `swings back ${past}`)
  for (const value of Object.values(gripPose(vest, 0, false))) near(value, 0, 1e-3, 'settled')

  // Two at once pull harder than one, but never without limit.
  const crowd = makeVest<Holder>()
  const both = [-0.4, 0.4].map(x => ({ alive: true, root: { visible: true, position: { x, z: -0.95 } } }))
  for (const { root: { position: p } } of both) take(crowd, both, p.x, p.z)
  assert.equal(crowd.grips.size, 2)
  for (let i = 0; i < 40; i++) haul(crowd, { x: 0, z: 0 }, { x: 0, z: 0 }, 1 / 60)
  assert.ok(Math.hypot(crowd.lean.x, crowd.lean.z) < 1.45)
  letGo(crowd)
  assert.equal(crowd.grips.size, 0)
  for (const value of Object.values(gripPose(crowd, 1, false))) near(value, 0, 1e-12, 'let go')
}

console.log('bodycam vest grip tests passed')
