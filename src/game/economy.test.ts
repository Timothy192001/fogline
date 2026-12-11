import assert from 'node:assert/strict'
import { EventBus } from './events.ts'
import { PAY, Wallet, killPay, wirePay } from './economy.ts'

const at = { x: 0, y: 0, z: 0 }
// kill pay by how
assert.equal(killPay({ weapon: 'rifle', part: 'head', head: true }), PAY.headKill)
assert.equal(killPay({ weapon: 'rifle', part: 'torso', head: false }), PAY.bodyKill)
assert.equal(killPay({ weapon: 'rifle', part: 'legL', head: false }), PAY.limbKill)
assert.equal(killPay({ weapon: 'melee', part: 'head', head: true }), PAY.meleeKill)
assert.equal(killPay({ weapon: 'grenade', part: 'torso', head: false }), PAY.explosiveKill)

// spending
const w = new Wallet()
assert.equal(w.pay, 500)
assert.equal(w.spend(950, 'gate'), false)
assert.equal(w.pay, 500) // nothing taken
assert.equal(w.spend(500, 'rack'), true)
assert.equal(w.pay, 0)
assert.equal(w.spend(1, 'x'), false)
assert.ok(w.pay >= 0)
w.earn(-50, 'bad') // never negative earnings
assert.equal(w.pay, 0)

// from the bus: own hits and kills only, a shotgun blast pays one hit
const bus = new EventBus()
const v = new Wallet(0)
const log: number[] = []
v.onChange = (n) => log.push(n)
wirePay(bus, v)
bus.emit('shotFired', { gun: 'shotgun', at, mounted: false })
for (let i = 0; i < 6; i++) bus.emit('zombieHit', { kind: 'shambler', part: 'torso', weapon: 'shotgun', by: 'player', result: 'hit', at })
assert.equal(v.pay, PAY.hit)
bus.emit('shotFired', { gun: 'rifle', at, mounted: false })
bus.emit('zombieHit', { kind: 'shambler', part: 'head', weapon: 'rifle', by: 'player', result: 'head', at })
bus.emit('zombieKilled', { kind: 'shambler', part: 'head', weapon: 'rifle', by: 'player', head: true, at })
assert.equal(v.pay, PAY.hit + PAY.headKill) // a killing hit pays the kill, not the hit as well
bus.emit('zombieHit', { kind: 'shambler', part: 'torso', weapon: 'rifle', by: 'squad', result: 'hit', at })
bus.emit('zombieKilled', { kind: 'shambler', part: 'torso', weapon: 'rifle', by: 'squad', head: false, at })
assert.equal(v.pay, PAY.hit + PAY.headKill) // the squad earns nothing for you
bus.emit('zombieHit', { kind: 'shambler', part: 'torso', weapon: 'melee', by: 'player', result: 'hit', at })
bus.emit('zombieHit', { kind: 'shambler', part: 'torso', weapon: 'melee', by: 'player', result: 'hit', at })
assert.equal(v.pay, PAY.hit * 3 + PAY.headKill) // each blow pays
assert.equal(v.earned, v.pay)
assert.deepEqual(log, [10, 100, 10, 10])
console.log('economy tests passed')
{
  // Double Pay: kills and hits count twice; a drop's own Pay doesn't
  const w = new Wallet(0)
  w.bonus = 2
  w.earn(60, 'kill')
  w.earn(400, 'drop barrage')
  assert.equal(w.pay, 520)
  console.log('double pay ok')
}
{
  // Step 37: a round through several zombies pays once each, three at most
  const b = new EventBus(), w = new Wallet(0)
  wirePay(b, w)
  b.emit('shotFired', { gun: 'rifle', at, mounted: false })
  for (const t of [7, 7, 8, 9, 10]) b.emit('zombieHit', { kind: 'shambler', part: 'torso', weapon: 'rifle', by: 'player', result: 'hit', at, target: t })
  assert.equal(w.pay, PAY.hit * 3)
  b.emit('shotFired', { gun: 'rifle', at, mounted: false })
  b.emit('zombieHit', { kind: 'shambler', part: 'torso', weapon: 'rifle', by: 'player', result: 'hit', at, target: 7 })
  assert.equal(w.pay, PAY.hit * 4) // a new shot pays again
  console.log('shot pay ok')
}
