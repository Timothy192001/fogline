// Step 50: mail (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { MAIL, ringsPerMetre } from './mail.ts'
import { TEXTURE_SETS } from './textures.ts'

assert.ok('mail' in TEXTURE_SETS)
for (const tier of ['low', 'medium', 'high']) for (const k of ['col', 'nrm', 'orm']) for (const ext of ['ktx2', 'webp'])
  assert.ok(existsSync(`public/blight/textures/${tier}/mail_${k}.${ext}`), `${tier} mail_${k}.${ext}`)
// rings 8-10 mm, real scale: the tile the shader assumes is the one mail.py wrote (when its sources are here)
assert.ok(MAIL.ring >= 0.008 && MAIL.ring <= 0.01)
assert.ok(ringsPerMetre() > 100 && ringsPerMetre() < 125)
if (existsSync('tools/blight/src-textures/mail/tile.txt')) {
  const [w, h] = readFileSync('tools/blight/src-textures/mail/tile.txt', 'utf8').trim().split(/\s+/).map(Number)
  assert.ok(Math.abs(w - MAIL.tile[0]) < 1e-4 && Math.abs(h - MAIL.tile[1]) < 1e-4, 'MAIL.tile matches mail.py')
}
// no stretch: one repeat is (nearly) square in metres, as the texture is square
assert.ok(Math.abs(MAIL.tile[0] / MAIL.tile[1] - 1) < 0.06)
// the rings fade to solid steel before they get smaller than a pixel; phones sooner
for (const [tier, [n, f]] of Object.entries(MAIL.fade)) assert.ok(n > 0 && f > n, tier)
assert.ok(MAIL.fade.medium[1] <= MAIL.fade.ultra[1])
assert.ok(MAIL.fade.ultra[0] >= 1, 'Ultra still shows rings at 1 m')
assert.ok(MAIL.fade.ultra[1] <= 10, 'solid by 10 m: no shimmer')
assert.equal(MAIL.coverFar, 1)
console.log('mail tests passed')
