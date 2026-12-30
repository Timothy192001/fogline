import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jambShaders, jambTransmission } from './partnerJamb.ts'
import { registerBodycamModule } from './modules/partnerJamb.ts'
import type { BodycamAPI, BodycamModule } from './registry.ts'

const point = (x: number, z: number, y = 1.4) => ({ x, y, z })
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)

// At z=-7 the torch is closer to the partition than the far sample.
// Even a sample on the hall centreline can be in the shadow of a jamb.
for (const side of [-1, 1]) {
  const torch = point(side * 1.4, -7)
  assert.equal(jambTransmission(torch, point(0, -11)), 0)
  assert.equal(jambTransmission(torch, point(-side * 1.4, -11)), 1)
  assert.equal(jambTransmission(torch, point(side * 1.8, -7.99)), 1)
  assert.equal(jambTransmission(torch, point(side * 1.8, -8)), 1)
  assert.equal(jambTransmission(torch, point(side * 1.8, -8.01)), 0)

  // Sweep out, then back across the same edge. A centimetre of motion
  // at the opening corresponds to four at the sample, with no history.
  const at = (x: number) => jambTransmission(torch, point(side * (1.4 + 4 * (x - 1.4)), -11))
  const ramp = [1, 0.84375, 0.5, 0.15625, 0]
  for (const i of [0, 1, 2, 3, 4, 3, 2, 1, 0]) close(at(0.82 + i * 0.01), ramp[i])
  close(at(0.859), 0.00184375)
  assert.equal(at(0.861), 0)
}

// Height is measured where the ray crosses, including rays travelling
// back towards the corridor. The floor closes the bottom of the rectangle.
const low = point(0, -6)
for (const [height, expected] of [[-0.1, 0], [0.02, 0.5], [2.6, 1], [2.74, 0.5], [2.76, 0], [3, 0]]) {
  const high = point(0, -10, 2 * height - low.y)
  close(jambTransmission(low, high), expected)
  close(jambTransmission(high, low), expected)
}

// Parallel axis, coplanar endpoints and a grazing ray diverging from the
// axis. The centre of this disc stays lit while the outer rim is blocked.
for (const z of [-7.999, -8, -8.001]) {
  const torch = point(-1.7, z)
  assert.equal(jambTransmission(torch, point(1.7, z)), 1)
  assert.equal(jambTransmission(torch, torch), 1)
}
assert.equal(jambTransmission(point(-1.7, -7.999), point(1.7, -8.02)), 0)

// Use the real shader strings as data, without loading the rendering library.
const source = readFileSync(new URL('./partnerHaze.ts', import.meta.url).pathname, 'utf8')
const vertexShader = /vertexShader: \/\* glsl \*\/ `([\s\S]*?)`/.exec(source)![1]
const fragmentShader = /fragmentShader: \/\* glsl \*\/ `([\s\S]*?)`/.exec(source)![1]
const patched = jambShaders(vertexShader, fragmentShader)
if (!patched) throw new Error('Partner haze shader no longer matches')
assert.ok(patched.vertexShader.includes('wardRay = mat3(modelMatrix) * local;'))
assert.ok(patched.fragmentShader.includes('if (!shadowed)'))
assert.ok(patched.fragmentShader.includes('gl_FragColor.a *= smoothstep'))
assert.ok(patched.fragmentShader.includes(fragmentShader.slice(0, fragmentShader.indexOf('#include <tonemapping_fragment>')).trim()))
assert.equal(jambShaders(patched.vertexShader, patched.fragmentShader), null)
assert.equal(jambShaders('', fragmentShader), null)
assert.equal(jambShaders(vertexShader, ''), null)

// Exercise the registry hook with plain records. The two siblings can
// arrive in either order, go away, or leave a stale light in the list.
const hall = { name: 'Asylum corridor' }
const scene = { children: [{ name: 'Trial corridor' }] }
const uniforms = { shadowed: { value: false } }
const material = { isShaderMaterial: true, uniforms, vertexShader, fragmentShader, needsUpdate: false }
const mesh = { name: 'Partner flashlight haze', isInstancedMesh: true, material }
const torch: { parent: typeof scene | null } = { parent: scene }
const beam = {
  name: 'Partner flashlight', isSpotLight: true, parent: torch, children: [mesh],
  castShadow: false, shadow: { map: null as object | null },
}
const state = { lights: [] as typeof beam[] }
const renderer = { shadowMap: { enabled: true } }
let hooks: BodycamModule = {}
registerBodycamModule({
  scene, renderer, state, register(module: BodycamModule) { hooks = module },
} as unknown as BodycamAPI)
const draw = () => hooks.onBeforeRender!(state as unknown as BodycamAPI['state'])
function check(installed: boolean) {
  assert.equal(mesh.material, material)
  assert.equal(material.uniforms, uniforms)
  assert.equal(material.vertexShader, installed ? patched!.vertexShader : vertexShader)
  assert.equal(material.fragmentShader, installed ? patched!.fragmentShader : fragmentShader)
}

draw()
scene.children.push(hall)
draw()
scene.children.pop()
state.lights.push(beam)
draw()
check(false)
assert.equal(material.needsUpdate, false)
scene.children.push(hall)
draw()
check(true)
assert.ok(material.needsUpdate)
material.needsUpdate = false
draw()
assert.equal(material.needsUpdate, false)
scene.children.pop()
draw()
check(false)
assert.ok(material.needsUpdate)
scene.children.push(hall)
draw()
check(true)
state.lights.pop()
draw()
check(false)
state.lights.push(beam)
beam.children.pop()
draw()
check(false)
beam.children.push(mesh)
draw()
check(true)
torch.parent = null
draw()
check(false)
torch.parent = scene
beam.castShadow = true
draw()
check(true) // map not allocated yet, the draw-time shadowed uniform has final say
beam.shadow.map = {}
draw()
check(false)
renderer.shadowMap.enabled = false
draw()
check(true)
hooks.dispose!()
check(false)
hooks.dispose!()
check(false)
