import assert from 'node:assert/strict'
import { pickTier, lowerTier, SlowWatch, TIERS } from './tiers.ts'

const phone = { quality: 'auto' as const, phone: true, maxTexture: 8192 }
assert.equal(pickTier(phone), 'medium')
assert.equal(pickTier({ ...phone, memoryGB: 2 }), 'low')
assert.equal(pickTier({ ...phone, quality: 'high' }), 'medium') // phones never above Medium
assert.equal(pickTier({ ...phone, forced: 'ultra' }), 'medium')
assert.equal(pickTier({ ...phone, forced: 'low' }), 'low')
const pc = { quality: 'auto' as const, phone: false, maxTexture: 16384, gpu: 'NVIDIA GeForce RTX 3060' }
assert.equal(pickTier(pc), 'high') // Ultra is opt-in
assert.equal(pickTier({ ...pc, forced: 'ultra' }), 'ultra')
assert.equal(pickTier({ ...pc, gpu: 'Google SwiftShader' }), 'medium')
assert.equal(lowerTier('high'), 'medium')
assert.equal(lowerTier('low'), null)
assert.ok(TIERS.ultra.shadowMap > TIERS.high.shadowMap)

const w = new SlowWatch()
let fired = 0
for (let i = 0; i < 60 * 4; i++) if (w.frame(50, 1 / 60)) fired++
assert.equal(fired, 0) // 4 s slow: not yet
for (let i = 0; i < 60 * 1.2; i++) if (w.frame(50, 1 / 60)) fired++
assert.equal(fired, 1)
console.log('tiers tests passed')
