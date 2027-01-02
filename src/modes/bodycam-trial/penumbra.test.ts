import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FLASHLIGHT, lightingBudget } from './lighting.ts'
import { penumbraScale, softenShadows } from './penumbra.ts'

// Project a blocker and a wall independently, using the spotlight's perspective
// matrix. Recover the radius in metres and compare with similar triangles.
const { shadowNear: near, range: far, angle, sourceRadius } = FLASHLIGHT
const depth = (d: number) => far * (d - near) / ((far - near) * d)
const radius = (b: number, d: number) => (depth(d) - depth(b)) * penumbraScale
for (const b of [0.5, 1, 2, 4, 6]) {
  assert.equal(radius(b, b), 0)
  for (const d of [b + 0.05, b * 2, far]) {
    const metres = radius(b, d) * 2 * d * Math.tan(angle)
    assert.ok(Math.abs(metres - sourceRadius * (d - b) / b) < 1e-12)
  }
}
const texels = (b: number) => radius(b, 6) * lightingBudget('high').shadow
assert.ok(texels(5.95) < 0.05 && texels(3) > 0.5 && texels(3) < 1.5 && texels(1) > 2.5)

// Check the actual shader hook against the installed Three version without
// importing the renderer. A changed chunk must leave the stock path intact.
const chunk = readFileSync(new URL('../src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js',
  import.meta.resolve('three')).pathname, 'utf8')
const source = '#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>'
const shader = softenShadows(source, chunk)
assert.match(shader, /wardShadow\( UNROLLED_LOOP_INDEX, spotShadowMap/)
assert.match(shader, /getPointShadow\( pointShadowMap/)
assert.match(shader, /getShadow\( directionalShadowMap/)
assert.match(shader, /index >= NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/)
assert.equal(softenShadows(source, 'other chunk'), source)
assert.equal(softenShadows('#include <lights_fragment_begin>', chunk), '#include <lights_fragment_begin>')
