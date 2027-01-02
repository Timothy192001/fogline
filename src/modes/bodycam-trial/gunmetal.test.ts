import assert from 'node:assert/strict'
import { BARE, GUNMETAL, WEAR, gunColour, gunReflection, gunRoughness, gunSheen, worn } from './gunmetal.ts'

const { oxide, polymer } = GUNMETAL
// The slide has to read as metal beside its own frame, and the frame must not shine.
assert.ok(oxide.rough < polymer.rough && oxide.sheen > 2 * polymer.sheen && oxide.rim > polymer.rim)
assert.ok(polymer.sheen <= 0.05)
assert.ok(BARE.sheen > oxide.sheen, 'bare metal returns more than the finish over it')

// The finish goes at the corners and never from a flat face, whatever the patch.
const bevel = [Math.SQRT1_2, Math.SQRT1_2, 0] as const
for (let patch = 0; patch <= 1; patch += 0.05) {
  assert.ok(worn([0, 1, 0], patch, 1) < 0.02, `flat at ${patch}`)
  assert.ok(worn(bevel, patch, 1) >= worn([0, 1, 0], patch, 1))
  assert.equal(worn(bevel, patch, polymer.wear), 0, 'polymer has nothing under it')
}
// In patches, not as an even outline.
assert.ok(worn(bevel, 0.9, 1) > 0.9)
assert.ok(worn(bevel, 0.1, 1) < 0.1)
// Which way a corner points makes no difference.
assert.equal(worn([-Math.SQRT1_2, 0, -Math.SQRT1_2], 0.5, 1), worn(bevel, 0.5, 1))

for (const metal of [oxide, polymer]) {
  const shader = [gunColour(metal), gunRoughness(metal), gunSheen(metal), gunReflection(metal, 'vmFill')].join('')
  assert.ok(!/undefined|NaN|\[object/.test(shader), 'nothing missing was pasted into the shader')
  assert.ok(shader.includes(`smoothstep(${WEAR.from.toFixed(4)}, ${WEAR.to.toFixed(4)}`), 'the shader wears as worn() does')
}
console.log('bodycam gunmetal: ok')
