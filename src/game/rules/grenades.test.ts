import assert from 'node:assert/strict'
import { GRENADES, GrenadeBag, arc, blastDamage, selfDamage, stepGrenade, throwVelocity, type Flying } from './grenades.ts'
import { ZOMBIES } from './zombies.ts'

const F = GRENADES.kinds.frag, S = GRENADES.kinds.stick
// the blast: certain death close in, nothing past the radius, falling between; the stick grenade is bigger
assert.ok(blastDamage(F, 1) > ZOMBIES.hp.tank)
assert.equal(blastDamage(F, F.radius), 0)
assert.ok(blastDamage(F, 3) > blastDamage(F, 5) && blastDamage(F, 5) > 0)
assert.ok(S.radius > F.radius && S.damage > F.damage && S.speed < F.speed)
// five crawlers in a huddle 2 m across all die to one grenade in the middle
for (const d of [0, 1, 1, 1.4, 2]) assert.ok(blastDamage(F, d) >= ZOMBIES.hp.crawler)
assert.ok(selfDamage(0) > 0 && selfDamage(GRENADES.selfRadius) === 0)

// the bag: 2 to start, +2 a round, at most 4
const b = new GrenadeBag()
assert.equal(b.count, 2)
assert.ok(b.take() && b.take() && !b.take())
b.newRound(); assert.equal(b.count, 2)
b.newRound(); b.newRound(); assert.equal(b.count, 4)

// flight over flat ground: lands about where a thrown ball should, bounces lower, comes to rest
const flat = () => 0
const v = throwVelocity(F, { x: 0, y: 0, z: -1 })
assert.ok(v.z < 0 && v.y > 0)
const path = arc({ x: 0, y: 1.5, z: 0 }, v, F, flat)
const land = path[path.length - 1]
const t = (v.y + Math.sqrt(v.y * v.y + 2 * GRENADES.gravity * (1.5 - GRENADES.r))) / GRENADES.gravity
assert.ok(Math.abs(-land.z - -v.z * t) < 1, `lands at ${land.z}`)
const g: Flying = { p: { x: 0, y: 1.5, z: 0 }, v: { ...v }, resting: false }
let peak2 = 0, bounced = false
for (let i = 0; i < 600 && !g.resting; i++) { const vy = g.v.y; stepGrenade(g, F, 1 / 60, flat); if (vy < 0 && g.v.y > 0) bounced = true; if (bounced) peak2 = Math.max(peak2, g.p.y) }
assert.ok(bounced && peak2 < 1.5)
assert.ok(g.resting, 'comes to rest')
assert.ok(Math.abs(g.p.y - GRENADES.r) < 1e-6)

// a wall: thrown at a 2 m step up, it bounces back and never goes through
const step = (_x: number, z: number) => (z < -3 ? 2 : 0)
const w: Flying = { p: { x: 0, y: 0.5, z: 0 }, v: { x: 0, y: 1, z: -8 }, resting: false }
for (let i = 0; i < 300; i++) stepGrenade(w, F, 1 / 60, step)
assert.ok(w.p.z > -3, `stays in the trench (${w.p.z})`)
console.log('grenades ok')
