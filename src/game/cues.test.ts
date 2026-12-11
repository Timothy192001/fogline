import assert from 'node:assert/strict'
import { EventBus } from './events.ts'
import { CUES, wireCues, type CueOpts } from './cues.ts'

const bus = new EventBus()
const heard: [string, CueOpts][] = []
let t = 0, orders = true
const queued: (() => void)[] = []
const stop = wireCues(bus, (n, o) => heard.push([n, o]), { ordersToday: () => orders }, () => t, (fn) => queued.push(fn))
const at = { x: 1, y: 2, z: 3 }

// a purchase chimes; Pay earned doesn't
bus.emit('pay', { amount: 25, total: 525, why: 'kill' })
assert.equal(heard.length, 0)
bus.emit('pay', { amount: -500, total: 25, why: 'gate' })
assert.deepEqual(heard.map((h) => h[0]), [CUES.buy.sound])
assert.equal(heard[0][1].group, 'effects') // flat
// two buys in the same instant: one chime
bus.emit('pay', { amount: -10, total: 15, why: 'x' })
assert.equal(heard.length, 1)
t = 1
bus.emit('pay', { amount: -10, total: 5, why: 'x' })
assert.equal(heard.length, 2)

// a Gasbag bursting is a 3D sound where it burst
bus.emit('gasBurst', { at })
assert.equal(heard[2][0], 'burst')
assert.deepEqual(heard[2][1].at, at)
assert.equal(heard[2][1].ref, CUES.gasBurst.ref)

// drops, the charge, building and defences
bus.emit('dropTaken', { kind: 'resupply', at })
bus.emit('chargePlanted', { nest: 'n1' })
bus.emit('built', { slot: 0, facility: 'aid', level: 1 })
bus.emit('built', { slot: 1, facility: 'kitchen', level: 1 }) // same dawn: one sound
bus.emit('defencePlaced', { kind: 'wire', socket: 2, repair: false })
assert.deepEqual(heard.slice(3).map((h) => h[0]), ['pickup', 'fuse', 'build', 'build'])

// the telephone rings a moment after dawn, only if HQ has orders
bus.emit('dawn', { night: 2, lost: 0, kills: 9 })
assert.equal(queued.length, 1)
const n = heard.length
queued.shift()!()
assert.equal(heard[n][0], 'ring')
t = 100; orders = false
bus.emit('dawn', { night: 3, lost: 0, kills: 9 })
queued.shift()!()
assert.equal(heard.length, n + 1)

// stops listening
stop()
bus.emit('pay', { amount: -10, total: 0, why: 'x' })
assert.equal(heard.length, n + 1)
console.log('cues ok')
