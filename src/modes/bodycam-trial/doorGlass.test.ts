import assert from 'node:assert/strict'
import { buildAsylum } from './asylum.ts'
import { GLAZING, glassHelpers, glassSurface, glassUv } from './doorGlass.ts'

const { across, up, pane, bar, apart } = GLAZING
const close = (a: number, b: number, within: number, what: string) =>
  assert.ok(Math.abs(a - b) <= within, `${what}: ${a}, not ${b}`)

assert.deepEqual(glassUv([1, 2, 0], [1, 2, 0], [2, 4, 1], 0), [0.5, 0.5])
assert.deepEqual(glassUv([0, 0, 0], [1, 2, 0], [2, 4, 1], 24), [apart, 0])

// Three pairs of double doors and the boarded side door, one box to a leaf.
const { uv, position } = buildAsylum().get('glass')!
const leaves = position.length / 3 / 24
assert.equal(leaves, 7)
for (let leaf = 0; leaf < leaves; leaf++) {
  // The two large faces come last, after the edges buried in the frame.
  const face = Array.from({ length: 8 }, (_, i) => leaf * 24 + 16 + i)
  const range = (list: number[], stride: number, k: number) => {
    const all = face.map(i => list[i * stride + k])
    return [Math.min(...all), Math.max(...all)]
  }
  // Every leaf's panes fill its glass, and no two leaves share their dirt.
  const [u0, u1] = range(uv, 2, 0), [v0, v1] = range(uv, 2, 1)
  close(u0, leaf * apart, 1e-9, 'left')
  close(u1, leaf * apart + 1, 1e-9, 'right')
  close(v0, 0, 1e-9, 'bottom')
  close(v1, 1, 1e-9, 'top')
  // The nominal pane is near enough the real one that nothing looks stretched.
  const [y0, y1] = range(position, 3, 1), [x0, x1] = range(position, 3, 0), [z0, z1] = range(position, 3, 2)
  close((y1 - y0) / up, pane[1], 0.1, 'pane height')
  close(Math.hypot(x1 - x0, z1 - z0) / across, pane[0], 0.06, 'pane width')
}
assert.ok(bar < Math.min(...pane) / 10)

// The patch slots into asylumMaterials.ts's surface(), which reads these.
for (const name of ['float rough ', 'vec2 relief ', 'float flat_ ', 'diffuseColor.rgb *=']) {
  assert.equal(glassSurface.split(name).length, 2, name)
}
assert.ok(!/NaN|undefined|Infinity/.test(glassHelpers + glassSurface))
console.log('door glass: ok')
