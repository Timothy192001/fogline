import assert from 'node:assert/strict'
import { Assault, PITCH } from './assault.ts'
import { chest } from './infantry.ts'
import { fits, START } from './layout.ts'

// The assault and the firing line share one roster. Exercise both command
// directions, including a recall partway through the climb, on both budgets.
for (const lite of [true, false]) {
  const front = new Assault(() => 0.99, lite)
  const p = { x: Number(START.x), y: 0, z: Number(START.z) }
  const combat = front.combat
  const tick = (seconds: number, dx = 0) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      front.walk(p, dx / 30, 0, 1 / 30)
      front.tick(1 / 30, p, Math.PI / 2, Math.abs(dx))
    }
  }
  assert.equal(combat.men, front.men)
  assert.ok(front.men.every((m, i) => m.id === i))
  combat.command('hold', p)
  tick(5)
  assert.ok(front.squad.every(m => m.stage === 'ready'))
  assert.ok(combat.lift > 0.9)
  for (const seconds of [1, 5]) {
    combat.command('advance', p)
    tick(seconds)
    assert.ok(front.squad.some(m => m.stage === (seconds === 1 ? 'climb' : 'cross')))
    combat.command('hold', p)
    tick(8)
    assert.ok(front.squad.every(m => m.stage === 'ready' && m.speed === 0))
  }
  assert.ok(front.men.some(m => m.role === 'assault' && m.leg >= 2))
  const ally = front.squad[0]
  const from = { ...chest(ally), x: ally.x + 1 }
  const contact = front.shoot(from, { x: -1, y: 0, z: 0 }, 60)
  assert.ok(contact && contact.man === ally)
  assert.equal(ally.hp, 100)

  // Stay in the same lane, with a slow wire belt and a hollow across it.
  // Clear only after landing. No actor or target survives as stale state.
  front.field = {
    height: x => 2 - Math.max(0, 1 - Math.abs(x + 15)),
    slow: x => x < -9 && x > -11 ? 0.4 : 1,
  }
  const slots = front.men.slice()
  for (let i = 1; i <= 5; i++) {
    combat.command('advance', p)
    tick(16, -3.6)
    assert.equal(front.stage, 'clear')
    assert.equal(front.section, i)
    assert.ok(fits(p.x + PITCH, p.z))
    assert.ok(front.guards.some(m => m.stage === 'clear'))
    for (const guard of front.guards) combat.hurt(guard, 100)
    tick(3)
    assert.equal(front.section, i + 1)
    assert.ok(fits(p.x, p.z))
    assert.ok(front.men.every((m, j) => m === slots[j] && !m.target && !m.reload && !m.flinch))
  }
}
console.log('Bodycam Trench Warfare assault and infantry integration passed')
