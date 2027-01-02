import assert from 'node:assert/strict'
import { IRON_RUST as R, returned, rustIron } from './ironRust.ts'

// The bed frame faces the lamp square on. Bare iron at its old finish sent
// back more light than the plaster round it, though its colour is far darker.
{
  const iron = 0.075, plaster = 0.1
  const wall = returned(plaster, 0.95, 0)
  assert.ok(returned(iron, 0.55, 0.35) > 1.4 * wall)
  for (const [finish, tone, metal] of [[R.paint, R.paintTone, R.metalness], [R.rust, R.rustTone, 0]] as const) {
    const back = returned(iron * tone[0], finish, metal)
    assert.ok(back < wall, `${back} against plaster's ${wall}`)
    assert.ok(back > 0.4 * wall, 'still there in the beam')
  }
  assert.ok(R.rustTone[0] > R.rustTone[1] && R.rustTone[1] > R.rustTone[2])
}

const chunks = ['common', 'begin_vertex', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment']
  .map(name => `#include <${name}>`)
const plain = {
  vertexShader: chunks.slice(0, 2).join('\n'),
  fragmentShader: [chunks[0], ...chunks.slice(2)].join('\n'),
}
const shader = { ...plain }
rustIron(shader)

// wardGenerator.ts replaces these same includes afterwards, so they must survive.
for (const stage of ['vertexShader', 'fragmentShader'] as const) {
  for (const include of plain[stage].split('\n')) assert.ok(shader[stage].includes(include), include)
  // With IRON_RUST undefined the preprocessor leaves the stock shader.
  const without = shader[stage].replace(/#ifdef IRON_RUST[\s\S]*?#endif/g, '').split('\n').map(l => l.trim()).filter(Boolean)
  assert.deepEqual(without, plain[stage].split('\n'))
}
console.log('ironRust: ok')
