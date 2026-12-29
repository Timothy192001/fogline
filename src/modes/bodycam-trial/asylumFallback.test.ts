import assert from 'node:assert/strict'
import { fallbackScans, upgradeScan } from './asylumFallback.ts'

const maps = fallbackScans()
assert.deepEqual(maps, fallbackScans())
for (const [color, normal] of [[maps.plaster, maps.plasterNormal], [maps.timber, maps.timberNormal]]) {
  assert.equal(color.length, 64 * 64 * 4)
  assert.equal(normal.length, color.length)
  let total = 0
  for (let i = 0; i < color.length; i += 4) {
    total += color[i]
    assert.equal(color[i + 3], 255)
    const length = Math.hypot(normal[i] - 127.5, normal[i + 1] - 127.5, normal[i + 2] - 127.5)
    assert.ok(normal[i + 2] > 240 && Math.abs(length - 127.5) < 1)
  }
  const mean = total / (color.length / 4)
  assert.ok(mean > 95 && mean < 115)
}

// No network dependency between slots. A failed medium scan can downgrade
// while another is stalled, and late textures are released on exit.
let closed = false
const disposed = () => closed
const events: string[] = []
const texture = { dispose() { events.push('released') } }
const apply = () => events.push('applied')
let release!: () => void
const pending = new Promise<void>(resolve => { release = resolve })
const late = upgradeScan(false, async () => { await pending; return texture }, disposed, apply)
await upgradeScan(false, async tier => {
  events.push(tier)
  if (tier === 'medium') throw new Error('missing scan')
  return texture
}, disposed, apply)
assert.deepEqual(events, ['medium', 'low', 'applied'])
events.length = 0
await upgradeScan(true, async tier => {
  events.push(tier)
  throw new Error('offline')
}, disposed, apply).catch(error => events.push(error.message))
assert.deepEqual(events, ['low', 'offline'])
closed = true
release()
await late
assert.deepEqual(events, ['low', 'offline', 'released'])
