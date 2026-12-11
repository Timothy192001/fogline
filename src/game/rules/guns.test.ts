import assert from 'node:assert/strict'
import { AMMO, GUNS, falloffAt, gunDamage, type GunDef } from './guns.ts'
import { RACKS, ammoPrice } from './racks.ts'
import { CRATE } from './crate.ts'

// every gun has every field, with sane numbers
const keys: (keyof GunDef)[] = ['id', 'name', 'mag', 'spare', 'interval', 'auto', 'damage', 'hipSpread', 'adsSpread', 'kick', 'adsFov', 'reload', 'sound', 'range', 'ammo', 'price', 'crate', 'falloff', 'pen', 'mobility', 'noise', 'moveSpread', 'fx']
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
const want = { rifle: 'rifle', pistol: 'pistol', shotgun: 'shell', mg: 'drum' } as const
for (const [id, fam] of Object.entries(want)) assert.equal(GUNS[id as keyof typeof want].ammo, fam, id)
assert.deepEqual(CRATE.table.map((e) => [e.gun, e.w]).sort(), Object.values(GUNS).filter((g) => g.crate > 0).map((g) => [g.id, g.crate]).sort())
// the same as before Step 36: old rack prices and Crate odds
assert.deepEqual({ ...RACKS.price }, { pistol: 500, rifle: 600, shotgun: 1200, mg: 1800 })
assert.deepEqual(Object.fromEntries(CRATE.table.map((e) => [e.gun, e.w])), { pistol: 22, rifle: 18, shotgun: 32, mg: 28 })

// falloff
const f = { ...GUNS.rifle, falloff: { start: 20, end: 60, min: 0.5 } }
assert.equal(falloffAt(f, 10), 1)
assert.equal(falloffAt(f, 40), 0.75)
assert.equal(falloffAt(f, 100), 0.5)
assert.equal(gunDamage(f, 'head', 100), f.damage.head)
assert.equal(gunDamage(f, 'torso', 100), f.damage.torso * 0.5)
assert.equal(gunDamage(f, 'pelvis', 0), f.damage.torso)
assert.equal(gunDamage(f, 'leftArm', 0), f.damage.limb)
// the shipped guns have no falloff inside their range yet (behave as before)
for (const g of Object.values(GUNS)) assert.equal(falloffAt(g, g.range), 1, g.id)

console.log('guns ok')
