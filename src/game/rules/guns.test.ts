import assert from 'node:assert/strict'
import { AMMO, GUNS, PEN, falloffAt, gunDamage, passDamage, type GunDef } from './guns.ts'
import { PAY, ShotPay } from './pay.ts'
import { ZOMBIES, afterHit } from './zombies.ts'
import { RACKS, ammoPrice } from './racks.ts'
import { CRATE } from './crate.ts'

// every gun has every field, with sane numbers
const keys: (keyof GunDef)[] = ['id', 'name', 'mag', 'spare', 'interval', 'auto', 'damage', 'hipSpread', 'adsSpread', 'kick', 'adsFov', 'reload', 'sound', 'range', 'ammo', 'hold', 'feed', 'price', 'crate', 'falloff', 'pen', 'mobility', 'noise', 'moveSpread', 'fx']
for (const [id, g] of Object.entries(GUNS)) {
  for (const k of keys) assert.ok(g[k] !== undefined, `${id}.${k}`)
  assert.equal(g.id, id)
  assert.ok(g.mag > 0 && g.spare >= 0 && g.interval > 0 && g.reload > 0 && g.range > 0, id)
  assert.ok(g.damage.head >= g.damage.torso && g.damage.torso >= g.damage.limb, id)
  assert.ok(g.falloff.end >= g.falloff.start && g.falloff.min > 0 && g.falloff.min <= 1, id)
  assert.ok(g.price > 0 && g.crate >= 0 && g.pen >= 0 && g.mobility > 0 && g.mobility <= 1, id)
  assert.ok(g.noise[0] > 0 && g.noise[1] > 0 && g.noise[1] <= 1, id)
  for (const k of ['volume', 'shake', 'flash', 'smoke', 'goreRange'] as const) assert.ok(g.fx[k] >= 0, `${id}.fx.${k}`)
  // ammunition: a known family, and pellets never pass through bodies
  assert.ok(g.ammo in AMMO, `${id} ammo`)
  if ((g.pellets ?? 1) > 1) assert.equal(g.pen, 0, `${id} pellets pierce`)
  // racks and the Crate read the table
  assert.equal(RACKS.price[g.id], g.price)
  assert.equal(ammoPrice(g.id), Math.round(g.price * RACKS.ammoShare))
}
// no gun takes the wrong ammunition
const want = { rifle: 'rifle', pistol: 'pistol', shotgun: 'shell', mg: 'drum', semi: 'pistol', smg: 'pistol', scoped: 'rifle' } as const
for (const [id, fam] of Object.entries(want)) assert.equal(GUNS[id as keyof typeof want].ammo, fam, id)
assert.deepEqual(CRATE.table.map((e) => [e.gun, e.w]).sort(), Object.values(GUNS).filter((g) => g.crate > 0).map((g) => [g.id, g.crate]).sort())
// the same as before Step 36: old rack prices and Crate odds
const old = { pistol: 500, rifle: 600, shotgun: 1200, mg: 1800 }
for (const [id, p] of Object.entries(old)) assert.equal(RACKS.price[id as keyof typeof old], p)
const w = Object.fromEntries(CRATE.table.map((e) => [e.gun, e.w]))
assert.deepEqual([w.pistol, w.rifle, w.shotgun, w.mg], [22, 18, 32, 28])
// Step 38: the self-loading pistol and the submachine gun: on a rack and in the Crate
assert.equal(GUNS.semi.mag, 7)
assert.equal(GUNS.smg.mag, 32)
assert.ok(GUNS.semi.reload < GUNS.pistol.reload && GUNS.semi.noise[0] < GUNS.pistol.noise[0]) // quick reload, quieter
assert.ok(GUNS.smg.interval < GUNS.mg.interval && GUNS.smg.falloff.min < 1) // fast, weak at range
for (const id of ['semi', 'smg'] as const) { assert.ok(RACKS.spots.some((s) => s.gun === id), id); assert.ok(w[id] > 0, id) }

// falloff
const f = { ...GUNS.rifle, falloff: { start: 20, end: 60, min: 0.5 } }
assert.equal(falloffAt(f, 10), 1)
assert.equal(falloffAt(f, 40), 0.75)
assert.equal(falloffAt(f, 100), 0.5)
assert.equal(gunDamage(f, 'head', 100), f.damage.head)
assert.equal(gunDamage(f, 'torso', 100), f.damage.torso * 0.5)
assert.equal(gunDamage(f, 'pelvis', 0), f.damage.torso)
assert.equal(gunDamage(f, 'leftArm', 0), f.damage.limb)
// the Milestone 1 guns have no falloff inside their range (behave as before)
for (const g of [GUNS.rifle, GUNS.pistol, GUNS.shotgun, GUNS.mg]) assert.equal(falloffAt(g, g.range), 1, g.id)

// penetration (Step 37): rifle and LMG 2, revolver 1, pellets 0; 35% less per body passed
assert.deepEqual([GUNS.rifle.pen, GUNS.mg.pen, GUNS.pistol.pen, GUNS.shotgun.pen], [2, 2, 1, 0])
assert.equal(PEN.loss, 0.35)
assert.equal(passDamage(GUNS.rifle, 'torso', 10, 0), 110)
assert.ok(Math.abs(passDamage(GUNS.rifle, 'torso', 10, 1) - 71.5) < 1e-9)
assert.ok(Math.abs(passDamage(GUNS.rifle, 'torso', 10, 2) - 110 * 0.65 * 0.65) < 1e-9)
assert.ok(passDamage(GUNS.rifle, 'head', 10, 2) >= 150 * 1.5) // a head on the third body is still a kill
// a rifle round through a line of three shamblers hurts all three (the first two at least)
const line = [0, 1, 2].map((pass) => afterHit(ZOMBIES.hp.shambler, 'body', passDamage(GUNS.rifle, 'torso', 10, pass)))
assert.ok(line[0] < ZOMBIES.hp.shambler && line[1] < ZOMBIES.hp.shambler && line[2] < ZOMBIES.hp.shambler)

// one trigger pull pays once per zombie, at most PAY.maxHitsPerShot
assert.equal(PAY.maxHitsPerShot, 3)
const sp = new ShotPay()
assert.deepEqual([1, 1, 2, 3, 4, 5].map((t) => sp.award(t)), [true, false, true, true, false, false])
sp.reset()
assert.deepEqual([undefined, undefined].map((t) => sp.award(t)), [true, false]) // no target: all count as one

console.log('guns ok')
