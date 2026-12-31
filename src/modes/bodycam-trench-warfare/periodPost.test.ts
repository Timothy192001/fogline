// The period arsenal's MG post inside the repeating trench loop: where it
// stands, which section it follows, and how the wearer gets off it.
import assert from 'node:assert/strict'
import { Assault, LANES, PITCH, localX } from './assault.ts'
import { chest } from './infantry.ts'
import { START, STEPS, TRENCH, inside } from './layout.ts'
import { Loadout, MOUNT, mountAt, nearMount, sectionOrigin } from './loadout.ts'

// On the first bay's fire step, its gun over the parapet.
const deck = { x: MOUNT.x + 0.36, z: MOUNT.z }
assert.ok(STEPS.some(r => inside(r, deck.x, deck.z)), 'the platform stands on a fire step')
assert.ok(STEPS.some(r => inside(r, deck.x, deck.z + 0.47) && inside(r, deck.x, deck.z - 0.47)), 'the whole platform fits the step')
assert.ok(MOUNT.y > TRENCH.parapet, 'the pintle head clears the parapet')
// Clear of every squad ladder (0.235 m either side of a lane) and of the start.
for (const lane of LANES) assert.ok(Math.abs(lane - MOUNT.z) > 0.47 + 0.235 + 0.3, `clear of the ladder at ${lane}`)
assert.ok(!nearMount(START.x, START.z), 'the start is not at the post')

// The post follows the wearer's section, as the trench does.
assert.equal(sectionOrigin(0.2), 0)
assert.equal(sectionOrigin(-PITCH + 0.2), -PITCH)
assert.equal(sectionOrigin(-PITCH / 2 + 0.5), 0)
assert.ok(nearMount(0.2, MOUNT.z + 0.4))
assert.ok(nearMount(-PITCH + 0.2, MOUNT.z + 0.4), 'the captured bay has its post too')
assert.ok(!nearMount(-PITCH / 2, MOUNT.z), 'not out in the field')
const at = mountAt(-PITCH + 0.2, { x: 0, y: 0, z: 0 })
assert.equal(at.x, MOUNT.x - PITCH)
assert.ok(Math.abs(localX(at.x) - MOUNT.x) < 1e-9)
assert.equal(at.y, MOUNT.y)
assert.equal(at.z, MOUNT.z)

// Knocked off the gun, at it or half way up, the wearer holds the carried arm again.
const dt = 1 / 60
const run = (l: Loadout, seconds: number) => { for (let t = 0; t < seconds; t += dt) l.step(dt) }
const l = new Loadout()
assert.ok(!l.stand(), 'nothing to leave')
assert.ok(l.select('shotgun'))
run(l, 1)
assert.ok(l.use(0.2, MOUNT.z))
run(l, 0.2)
assert.ok(l.climb > 0 && !l.mounted)
assert.ok(l.stand(), 'off the step mid-climb')
assert.equal(l.active, 'shotgun')
assert.equal(l.climb, 0)
assert.ok(!l.swapping)
assert.ok(l.use(0.2, MOUNT.z))
run(l, 1)
assert.ok(l.mounted)
assert.ok(l.stand())
assert.equal(l.active, 'shotgun')
assert.equal(l.climb, 0)
assert.equal(l.pull(), 'fired', 'the carried gun is ready at once')

// A round scores its wound through the gun's own falloff; the default keeps the rifle's.
const assault = new Assault(() => 0.5)
const guard = assault.guards.find(m => m.hp > 0)!
const aim = chest(guard)
const from = { x: aim.x + 6, y: aim.y, z: aim.z }
const before = guard.hp
const contact = assault.shoot(from, { x: -1, y: 0, z: 0 }, 20, (low, distance) => {
  assert.ok(!low)
  assert.ok(distance > 5 && distance < 6)
  return 7
})
assert.ok(contact && contact.man === guard)
assert.equal(guard.hp, before - 7)
assault.shoot(from, { x: -1, y: 0, z: 0 }, 20)
assert.equal(guard.hp, Math.max(0, before - 7 - 110))

console.log('bodycam trench warfare period post tests passed')
