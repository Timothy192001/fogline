import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { BRASS, advanceCase, chance, eject } from './discharge.ts'
import { FOLEY, footfalls, seeded } from './foley.ts'
import { KICK, Kicks, kick, shoveCase, shoveMagazine, wearerFoot, type Boot, type Push } from './kick.ts'
import { DROP, fall, flatness, reach, release } from './magazineDrop.ts'

const dt = 1 / 60
/** A boot moving down the hall (-Z) at `speed`, its toe at (0, z) by now. */
const boot = (speed: number, z = 0, height = 0.02, step = dt): Boot =>
  ({ from: { x: 0, z: z + speed * step }, to: { x: 0, z }, height })

// A square hit sends it the way the boot was going, no faster than the boot.
const square = kick({ x: 0, z: -0.02 }, 0.025, boot(3), dt)!
assert.ok(square.z < -2 && square.z > -3 && square.y > 0)
assert.ok(Math.abs(square.x) < 1e-9 && Math.abs(square.spin) < 1e-9)

// Off centre it goes out to that side, and turns the matching way. -Z ahead, so +X is right.
const right = kick({ x: 0.05, z: -0.02 }, 0.025, boot(3), dt)!, left = kick({ x: -0.05, z: -0.02 }, 0.025, boot(3), dt)!
assert.ok(right.x > 0.5 && right.z < -0.5 && right.spin < 0)
assert.ok(Math.abs(left.x + right.x) < 1e-9 && Math.abs(left.z - right.z) < 1e-9 && Math.abs(left.spin + right.spin) < 1e-9)
assert.ok(Math.hypot(right.x, right.z) < Math.hypot(square.x, square.z))

// The same in any direction.
for (let a = 0; a < 6.3; a += 0.7) {
  const c = Math.cos(a), s = Math.sin(a), turn = ({ x, z }: { x: number; z: number }) => ({ x: x * c - z * s, z: x * s + z * c })
  const b = boot(3)
  const out = kick(turn({ x: 0.05, z: -0.02 }), 0.025, { from: turn(b.from), to: turn(b.to), height: 0 }, dt)!
  const want = turn(right)
  assert.ok(Math.abs(out.x - want.x) < 1e-9 && Math.abs(out.z - want.z) < 1e-9 && Math.abs(out.spin - right.spin) < 1e-9)
}

// Beside, behind, overhead, standing on it, a body that was moved, and no time at all.
assert.equal(kick({ x: 0.2, z: -0.02 }, 0.025, boot(3), dt), undefined)
assert.equal(kick({ x: 0, z: 0.3 }, 0.025, boot(3), dt), undefined)
assert.equal(kick({ x: 0, z: 0.06 }, 0.025, boot(3), dt), undefined)
assert.equal(kick({ x: 0, z: -0.02 }, 0.025, boot(3, 0, KICK.low + 0.01), dt), undefined)
assert.equal(kick({ x: 0, z: -0.02 }, 0.025, boot(KICK.least / 2), dt), undefined)
assert.equal(kick({ x: 0, z: -0.02 }, 0.025, boot(90), dt), undefined)
assert.equal(kick({ x: 0, z: -0.02 }, 0.025, boot(3), 0), undefined)
// A sprinting zombie's foot does not fire it down the hall like a shot.
const hard = kick({ x: 0, z: -0.02 }, 0.025, boot(9), dt)!
assert.ok(Math.hypot(hard.x, hard.z) <= KICK.most * KICK.pass + 1e-9 && hard.speed > 8.9)

// One foot swinging through one magazine is one kick, at any frame rate.
for (const step of [1 / 144, 1 / 60, 1 / 20]) {
  const kicks = new Kicks<{ x: number; z: number }>(), item = { x: 0.01, z: -0.5 }
  let hits = 0
  for (let z = 0; z > -1.2; z -= 3.5 * step) kicks.step([item], i => i, 0.025, [boot(3.5, z, 0, step)], step, () => hits++)
  assert.equal(hits, 1, `${hits} kicks at ${step}`)
}

// The wearer's boots stand still while planted, land with the footsteps that
// are heard, and swing through at twice their walking speed.
for (const foot of [0, 1] as const) {
  const at = (s: number) => s + wearerFoot(s, foot).ahead
  let still = 0, swinging = 0
  const landed: number[] = [], heard: number[] = []
  let was = false
  const e = 0.001
  for (let i = 0; i < 9000; i++) {
    const s = i * e, moved = (at(s + e) - at(s)) / e
    assert.ok(moved > -1e-6 && moved < 2 + 1e-6)
    const swings = moved > 1
    if (swings) swinging++
    else still++
    if (was && !swings) landed.push(s)
    was = swings
    if (footfalls(s, s + e).includes(foot)) heard.push(s)
  }
  assert.ok(Math.abs(still - swinging) < 0.1 * 9000)
  assert.ok(landed.length >= 4 && landed.length === heard.length)
  landed.forEach((s, i) => assert.ok(Math.abs(s - heard[i]) < 0.01, `${s} ${heard[i]}`))
}
assert.ok(wearerFoot(0, 0).right > 0 && wearerFoot(0, 1).right < 0)
assert.ok(Math.abs(wearerFoot(0.3, 0).ahead - wearerFoot(0.3 + FOLEY.strideLength, 0).ahead) < 1e-9)

/** Walked into and run into, squarely and on either edge of the toecap. */
const pushes: Push[] = [3.7, 9].flatMap(speed => [-0.06, -0.02, 0, 0.05].map(x => kick({ x, z: -0.02 }, 0.025, boot(speed), dt)!))

// A kicked magazine leaves its place, stays in the hall and off the floor's
// underside, and lies flat again. It lands but once, for whoever is listening.
for (const [i, push] of pushes.entries()) {
  const o = release([0.1, 1.22, -0.4], [Math.sin(-0.1), 0, 0, Math.cos(-0.1)], { x: 0, z: 0 }, { x: 0, z: -1 }, 0, seeded(i + 1))
  while (!o.resting) fall(o, dt)
  const [x, , z] = o.at, { landed } = o
  shoveMagazine(o, push)
  assert.equal(o.resting, false)
  let time = 0
  for (; time < 5 && !o.resting; time += dt) {
    fall(o, dt)
    assert.ok(o.at[1] >= reach(o.turn) - 1e-3 && o.at[1] < 0.2)
    assert.ok(Math.abs(o.at[0]) <= DROP.wall && o.at[2] >= DROP.far && o.at[2] <= DROP.near)
  }
  const gone = Math.hypot(o.at[0] - x, o.at[2] - z)
  assert.ok(o.resting && flatness(o.turn) > 0.9999)
  assert.ok(gone > 0.35 && gone < 3.5, `slid ${gone}`)
  assert.equal(o.landed, landed)
}

// Brass goes too, and settles on its side.
const random = chance(3)
for (const push of pushes) {
  const c = eject([0.1, 1.31, -0.4], { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }, { x: 0, z: 0 }, random)
  while (!c.resting) advanceCase(c, 0, dt)
  const [x, , z] = c.at
  shoveCase(c, push)
  for (let t = 0; t < 5 && !c.resting; t += dt) advanceCase(c, 0, dt)
  const gone = Math.hypot(c.at[0] - x, c.at[2] - z)
  assert.ok(c.resting && c.tilt === 0 && c.at[1] === BRASS.radius)
  assert.ok(gone > 0.2 && gone < 2 && Math.abs(c.at[0]) < HALL.wall, `rolled ${gone}`)
}

console.log('bodycam kick tests passed')
