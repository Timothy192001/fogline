import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ERAS, WW1, ERA_PAY, repairCap, doorCost, downedLoss, todos, type EraPack } from './eras.ts'
import { GUNS, type GunId } from '../game/rules/guns.ts'
import { RACKS } from '../game/rules/racks.ts'
import { CRATE } from '../game/rules/crate.ts'
import { TONICS, type TonicId } from '../game/rules/tonics.ts'
import { ARMOURER } from '../game/rules/armourer.ts'
import { ZOMBIES } from '../game/rules/zombies.ts'

// WW1 equals Fogline's tables, number by number
assert.equal(WW1.weapons.length, Object.keys(GUNS).length)
for (const w of WW1.weapons) { const g = GUNS[w.id as GunId]; assert.ok(g, w.id); assert.equal(w.name, g.name); assert.equal(w.mag, g.mag); assert.equal(w.spare, g.spare); assert.equal(w.like, g.id) }
assert.deepEqual(WW1.wallBuys, RACKS.spots.map((s) => ({ weapon: s.gun, cost: GUNS[s.gun].price })))
for (const b of WW1.wallBuys) assert.equal(b.cost, RACKS.price[b.weapon as GunId])
assert.deepEqual(WW1.boxPool, CRATE.table.map((e) => ({ weapon: e.gun, weight: e.w })))
assert.equal(WW1.perks.length, Object.keys(TONICS.list).length)
for (const p of WW1.perks) { const t = TONICS.list[p.id as TonicId]; assert.equal(p.name, t.name); assert.equal(p.cost, t.cost) }
assert.equal(WW1.upgradeCost, ARMOURER.cost)
assert.equal(WW1.reupgradeCost, null, 'the bench is once per gun')
for (const k of WW1.zombieKinds) assert.equal(k.hp, ZOMBIES.hp[k.logic])
assert.equal(todos(WW1).length, 0, 'ww1 has no placeholders')

// every pack's shape; placeholders only while their step is not done
const progress = (() => { try { return readFileSync('GENRE_PROGRESS.md', 'utf8') } catch { return '' } })()
const stepDone = (id: string) => new RegExp(`^\\| ${id} \\|[^|]*\\| (DONE|NEEDS PHONE TEST)`, 'm').test(progress)
const minimum = (p: EraPack) => {
  assert.ok(p.weapons.length >= 6, `${p.id} weapons`); assert.ok(p.perks.length >= 4, `${p.id} perks`)
  assert.ok(p.zombieKinds.length >= 3, `${p.id} kinds`); assert.ok(p.specials.length >= 2, `${p.id} specials`); assert.ok(p.boss, `${p.id} boss`)
  const ids = new Set(p.weapons.map((w) => w.id))
  for (const b of [...p.wallBuys, ...p.boxPool]) assert.ok(ids.has(b.weapon), `${p.id}: ${b.weapon} is one of its weapons`)
  assert.equal(ids.size, p.weapons.length, `${p.id}: weapon ids unique`)
}
for (const p of Object.values(ERAS)) {
  for (const t of todos(p)) assert.ok(!stepDone(t), `${p.id} still has a ${t} placeholder but Step ${t} is marked done`)
  if (p.id === 'medieval' && todos(p).includes('E9')) continue // names only until Step E9 (allowed)
  minimum(p)
  if (p.id !== 'ww1') {
    for (const k of p.perks) assert.ok(k.cost === 500 || k.cost === 1500 || (k.cost >= ERA_PAY.perkMin && k.cost <= ERA_PAY.perkMax), `${p.id} ${k.id} cost`)
    assert.equal(p.upgradeCost, ERA_PAY.upgrade); assert.equal(p.reupgradeCost, ERA_PAY.reupgrade)
  }
}
assert.deepEqual(Object.keys(ERAS).sort(), ['medieval', 'modern', 'ww1', 'ww2'])

// shared Pay rules
assert.deepEqual([ERA_PAY.hit, ERA_PAY.kill, ERA_PAY.limbKill, ERA_PAY.headKill, ERA_PAY.meleeKill, ERA_PAY.box], [10, 60, 50, 100, 130, 950])
assert.equal(repairCap(1), 40); assert.equal(repairCap(2), 90); assert.equal(repairCap(10), 490); assert.equal(repairCap(30), 490)
assert.equal(doorCost(0), 750); assert.equal(doorCost(1), 1500); assert.equal(doorCost(0.5), 1150); assert.equal(doorCost(9), 1500)
assert.equal(downedLoss(2000), 100); assert.equal(downedLoss(-5), 0)
console.log('genre era pack tests passed')

// C14: the modern pack is filled in, its guns' numbers read from the modern gun table
{
  const { MODERN } = await import('./eras.ts')
  const { modernGun } = await import('../eras/modern/arms.ts')
  assert.equal(todos(MODERN).length, 0, 'modern has no placeholders after C14')
  for (const w of MODERN.weapons.filter((x) => x.kind === 'gun' || x.kind === 'tool')) assert.equal(w.mag, modernGun(w.id as 'pistol').mag, w.id)
  console.log('eras modern ok')
}
