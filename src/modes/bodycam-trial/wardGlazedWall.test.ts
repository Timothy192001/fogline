import assert from 'node:assert/strict'
import { BAY, COURSE as c, glaze } from './wardGlazedWall.ts'
import { registerBodycamModule } from './modules/wardGlazedWall.ts'
import type { BodycamContext, BodycamModule } from './registry.ts'

// Scalar probes of the shader's mask, running bond and separable filter.
// Hold the layout to the actual hall dimensions, including the hidden cuts.
function inside(x: number, y: number, z: number, nx: number) {
  return Math.abs(x - BAY.x) < BAY.tolerance && nx < BAY.inward &&
    y > BAY.bottom && y <= BAY.top && z >= BAY.far && z <= BAY.near
}
for (const z of [-6.8, -4.55, -3.25, -2.35]) {
  assert.ok(inside(2.25, 2.13, z, -1))
  assert.ok(!inside(-2.25, 2.13, z, -1))
  assert.ok(!inside(2.37, 2.13, z, -1))
  for (const nx of [-0.7, 0, 1]) assert.ok(!inside(2.25, 2.13, z, nx))
  for (const y of [0.02, 1.12, 3.51]) assert.ok(!inside(2.25, y, z, -1))
}
for (const z of [-6.801, -2.349]) assert.ok(!inside(2.25, 2.13, z, -1))

function headJoint(z: number, y: number) {
  const row = Math.floor((y - BAY.bottom) / c.height)
  const grid = (z - BAY.far) / c.width + row % 2 * c.offset
  return Math.abs(grid - Math.round(grid)) * c.width <= c.halfJoint
}
for (let row = 0; row < 23; row++) {
  const y = BAY.bottom + (row + 0.5) * c.height
  for (let tile = 1; tile <= 22; tile++) {
    const z = BAY.far + tile * c.width
    assert.equal(headJoint(z, y), row % 2 === 0)
    assert.equal(headJoint(z + c.width / 2, y), row % 2 === 1)
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function strip(d: number, pixel: number) {
  const r = pixel * c.filterRadius
  return smooth(-r, r, d + c.halfJoint) - smooth(-r, r, d - c.halfJoint)
}
const metre = 2 * Math.tan(34 * Math.PI / 180) / 560
assert.equal(strip(0, metre), 1)
assert.ok(strip(0, 5 * metre) < 0.6 && strip(0, 5 * metre) > 0.3)
assert.ok(metre < c.fullDetail && 5 * metre < c.noDetail && 10 * metre > c.noDetail)
// Integrate across the joint at several subpixel phases. It must not
// disappear between scanlines, or grow into a dark band as we back away.
for (const pixel of [metre, 5 * metre, 8 * metre]) {
  for (let phase = 0; phase < 1; phase += 0.0625) {
    let area = 0
    for (let i = -4; i <= 4; i++) area += pixel * strip((i + phase) * pixel, pixel)
    assert.ok(Math.abs(area / (2 * c.halfJoint) - 1) < 0.12)
  }
}

// Simulate Asylum's asynchronous insertion, a missing wall, removal and
// re-entry. No renderer or three runtime needed to exercise both hooks.
type Shader = { vertexShader: string; fragmentShader: string }
const base = {
  vertexShader: '#include <begin_vertex>',
  fragmentShader: 'diffuseColor.rgb *= tone;\nfloat roughnessFactor = rough;\nwardSpot();',
}
const unsupported = { ...base, fragmentShader: 'missing plaster' }
glaze(unsupported)
assert.equal(unsupported.vertexShader, base.vertexShader)
assert.equal(unsupported.fragmentShader, 'missing plaster')

const renderer = {}
function previous(this: { name: string }, shader: Shader, r: object) {
  assert.equal(this.name, 'wall')
  assert.equal(r, renderer)
  shader.fragmentShader = base.fragmentShader + '\napplyBracketShadow();'
}
const key = () => 'asylum-wall-bracket'
const material = { name: 'wall', isMeshStandardMaterial: true, needsUpdate: false,
  onBeforeCompile: previous, customProgramCacheKey: key }
const wall = { isMesh: true, material }
let present = false
const hall = { name: 'Asylum corridor', getObjectByName: (name: string) =>
  present && name === 'Asylum wall' ? wall : undefined }
type Listener = (event: { child: typeof hall }) => void
const listeners = new Map<string, Listener>()
const scene = {
  children: [hall],
  addEventListener(name: string, fn: Listener) { listeners.set(name, fn) },
  removeEventListener(name: string, fn: Listener) { if (listeners.get(name) === fn) listeners.delete(name) },
}
const ctx = { scene } as unknown as BodycamContext
let hooks: BodycamModule = {}
registerBodycamModule({ ...ctx, register(m) { hooks = m } })
hooks.onInit!(ctx)
assert.equal(material.onBeforeCompile, previous)
scene.children.pop()
listeners.get('childremoved')!({ child: hall })
present = true
for (const teardown of [false, true]) {
  scene.children.push(hall)
  listeners.get('childadded')!({ child: hall })
  assert.ok(material.needsUpdate)
  assert.ok(material.customProgramCacheKey().startsWith(key() + ':'))
  const shader = { ...base, fragmentShader: '' }
  material.onBeforeCompile(shader, renderer)
  assert.ok(shader.vertexShader.includes('vec4(position, normal.x)'))
  const fragment = shader.fragmentShader
  assert.ok(fragment.includes('mod(floor(grid.y), 2.0) * 0.5'))
  assert.ok(fragment.includes('fwidth(wardUV)'))
  assert.ok(fragment.indexOf('fwidth(') < fragment.indexOf('fract(grid)'))
  assert.ok(fragment.includes('tone = mix(cream, mortar, joint)'))
  assert.ok(fragment.endsWith('wardSpot();\napplyBracketShadow();'))
  material.needsUpdate = false
  if (teardown) hooks.dispose!()
  else {
    scene.children.pop()
    listeners.get('childremoved')!({ child: hall })
  }
  assert.equal(material.onBeforeCompile, previous)
  assert.equal(material.customProgramCacheKey, key)
  assert.ok(material.needsUpdate)
}
assert.equal(listeners.size, 0)
