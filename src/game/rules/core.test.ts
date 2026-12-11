// The rules core (Step 33): zombies, squad, guns, pay, player numbers, and the simulator built on them.
import assert from 'node:assert/strict'
import { ZOMBIES, zombieSpeed, blowDamage, afterHit } from './zombies.ts'
import { SQUAD, squadHitChance, squadHitPart, squadDamage } from './squad.ts'
import { GUNS } from './guns.ts'
import { PAY, killPay } from './pay.ts'
import { PLAYER, DOWN } from './player.ts'
import { WAVES } from './waves.ts'
import { playGame } from '../../../tools/sim.ts'

// zombies
assert.equal(ZOMBIES.hp.tank, 420)
assert.ok(zombieSpeed('runner', 0) > zombieSpeed('shambler', 1), 'runners outpace shamblers')
assert.equal(zombieSpeed('shambler', 0), ZOMBIES.speed.shambler[0])
assert.equal(blowDamage('tank', false), ZOMBIES.hit.tank)
assert.equal(blowDamage('shambler', true), ZOMBIES.hit.shambler * ZOMBIES.crawlHit)
assert.equal(afterHit(150, 'head', 1), 0)
assert.equal(afterHit(150, 'body', 110), 40)
assert.equal(afterHit(150, 'limb', 100), 150 - 100 * ZOMBIES.limbShare)
// a rifle body hit doesn't drop a shambler; two do
assert.ok(afterHit(ZOMBIES.hp.shambler, 'body', GUNS.rifle.damage.torso) > 0)
assert.ok(afterHit(afterHit(ZOMBIES.hp.shambler, 'body', GUNS.rifle.damage.torso), 'body', GUNS.rifle.damage.torso) <= 0)

// squad
assert.equal(squadHitChance(0, 10, false), SQUAD.maxHit) // capped
assert.equal(squadHitChance(200, 1, false), SQUAD.minHit) // floor
assert.ok(squadHitChance(20, 1, true) < squadHitChance(20, 1, false), 'crawlers are harder to hit')
assert.equal(squadHitPart(0), 'head')
assert.equal(squadHitPart(0.5), 'torso')
assert.equal(squadHitPart(0.7), 'pelvis')
assert.equal(squadHitPart(0.9), 'limb')
assert.equal(squadDamage('head'), 999)
assert.equal(squadDamage('torso'), SQUAD.body)
assert.equal(squadDamage('limb'), SQUAD.limb)

// guns: every gun has sane numbers
for (const g of Object.values(GUNS)) {
  assert.ok(g.mag > 0 && g.spare >= 0 && g.interval > 0 && g.reload > 0, g.id)
  assert.ok(g.damage.head >= g.damage.torso && g.damage.torso >= g.damage.limb, g.id)
}

// pay
assert.equal(killPay({ weapon: 'rifle', part: 'head', head: true }), PAY.headKill)
assert.equal(killPay({ weapon: 'rifle', part: 'torso', head: false }), PAY.bodyKill)
assert.equal(killPay({ weapon: 'melee', part: 'torso', head: false }), PAY.meleeKill)
assert.equal(killPay({ weapon: 'mine', part: 'torso', head: false }), PAY.explosiveKill)
assert.equal(killPay({ weapon: 'rifle', part: 'thigh_l', head: false }), PAY.limbKill)

// player and waves
assert.ok(PLAYER.hp > 0 && PLAYER.regen > 0 && DOWN.reviveHp < PLAYER.hp)
assert.ok(WAVES.spawnGap[0] <= WAVES.spawnGap[1] && WAVES.maxAlive.low <= WAVES.maxAlive.high)

// the simulator: a player who fires lasts longer than one who never does
let idle = 0, steady = 0
for (let i = 0; i < 6; i++) { idle += playGame('idle').wave; steady += playGame('steady').wave }
assert.ok(steady > idle, `steady ${steady} > idle ${idle}`)
assert.ok(idle / 6 >= 2 && idle / 6 <= 12, `idle falls early (${idle / 6})`)
console.log('rules core tests passed')
