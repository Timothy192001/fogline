import assert from 'node:assert/strict'
import { EventBus, gunNoise, NOISE } from './events.ts'

const b = new EventBus()
const got: number[] = []
const off = b.on('waveStart', (e) => got.push(e.n))
b.emit('waveStart', { n: 1, big: false })
b.emit('waveEnd', { n: 1, breakSec: 14 })
off()
b.emit('waveStart', { n: 2, big: false })
assert.deepEqual(got, [1], 'off() stops the handler')
// a handler removing itself mid-emit doesn't skip others
const order: string[] = []
const h1 = () => { order.push('a'); b.off('playerHurt', h1) }
b.on('playerHurt', h1); b.on('playerHurt', () => order.push('b'))
b.emit('playerHurt', { dmg: 5, hp: 95 }); b.emit('playerHurt', { dmg: 5, hp: 90 })
assert.deepEqual(order, ['a', 'b', 'b'])
// recent keeps the last 5
for (let i = 0; i < 8; i++) b.emit('waveStart', { n: i, big: false })
assert.equal(b.recent.length, 5)
assert.equal((b.recent[4].e as { n: number }).n, 7)
// onAny hears everything
let n = 0; b.onAny(() => n++); b.emit('noise', gunNoise('rifle', { x: 0, y: 0, z: 0 })); assert.equal(n, 1)
// noise table
assert.equal(gunNoise('rifle', { x: 1, y: 2, z: 3 }).radius, NOISE.gun.rifle[0])
assert.ok(gunNoise('pistol', { x: 0, y: 0, z: 0 }).radius < gunNoise('rifle', { x: 0, y: 0, z: 0 }).radius, 'a rifle carries further than a pistol')
assert.equal(gunNoise('unknown', { x: 0, y: 0, z: 0 }).radius, NOISE.gunDefault[0])
console.log('events tests passed')
