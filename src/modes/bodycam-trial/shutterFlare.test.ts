import assert from 'node:assert/strict'
import { barrelNdc } from './cameraMotion.ts'
import { registerBodycamModule } from './modules/shutterFlare.ts'

type Host = Parameters<typeof registerBodycamModule>[0]
type Hooks = Parameters<Host['register']>[0]
const width = 603, height = 280, aspect = width / height
const focal = 1 / Math.tan(95 * Math.PI / 360)

// Translated camera looking down -Z. Change the view in place, as the
// shutter does, so retaining a reference to its old matrix won't work.
function view(lean = 0, stretch = 0) {
  return [1, 0, 0, 0, lean, 1 + stretch, 0, 0, 0, 0, 1, 0,
    -3 - lean * 1.5, -1.5 * (1 + stretch), -4, 1]
}

function fixture(x = -0.24, y = -0.43, reducedMotion = false) {
  const hooks: Hooks[] = []
  const camera = {
    matrixAutoUpdate: true,
    matrixWorldInverse: { elements: new Float64Array(view()) },
    projectionMatrix: { elements: [focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0, -1.001, -1, 0, 0, -0.1, 0] },
  }
  const scene: { children: Host['scene']['children'][number][] } = { children: [] }
  const at = { x, y }
  const uniforms = { at: { value: at }, level: { value: 0.62 }, tint: { value: 0xfff0d4 } }
  const glare = {
    parent: scene, name: 'Lens glare', visible: true, isMesh: true,
    material: { name: 'LensGlare', visible: true, uniforms },
    matrixWorld: { elements: view() }, updateWorldMatrix() {},
  }
  // The real probe is slightly in front of the bulb on the very same ray.
  const dx = x * aspect / focal, dy = y / focal
  const distance = 2 - 0.03 / Math.hypot(dx, dy, 1)
  const position = { x: 3 + distance * dx, y: 1.5 + distance * dy, z: 4 - distance }
  const probe = {
    parent: scene as object | null, name: 'Glare sightline', visible: true, isPoints: true,
    matrixWorld: { elements: new Float64Array(16) },
    updateWorldMatrix() { this.matrixWorld.elements.set([position.x, position.y, position.z, 1], 12) },
  }
  scene.children.push(probe, glare)
  registerBodycamModule({ scene, camera, reducedMotion, register: h => hooks.push(h) })
  function before(lean = 0, stretch = 0) {
    camera.matrixWorldInverse.elements.set(view())
    camera.matrixAutoUpdate = true
    for (const h of hooks) if (h.order < 1000) h.onBeforeRender()
    if (lean || stretch) {
      camera.matrixWorldInverse.elements.set(view(lean, stretch))
      camera.matrixAutoUpdate = false
    }
    for (const h of hooks) if (h.order > 1000) h.onBeforeRender()
  }
  function after() { for (const h of hooks) h.onAfterRender?.() }
  function dispose() { for (const h of hooks.slice().reverse()) h.dispose() }
  return { at, uniforms, position, glare, probe, scene, camera, before, after, dispose }
}

function pixels(a: { x: number; y: number }, b: { x: number; y: number }) {
  const p = barrelNdc(a.x, a.y, aspect), q = barrelNdc(b.x, b.y, aspect)
  return Math.hypot((p.x - q.x) * width / 2, (p.y - q.y) * height / 2)
}

// Low centre (c_032) and low left (c_042–043). The expected displacement
// in pixels before barrel distortion is lean * vertical distance from centre.
for (const [x, y] of [[-0.01, -0.43], [-0.25, -0.16], [-0.20, -0.16]]) {
  const f = fixture(x, y)
  for (const lean of [0.12, -0.12, 0.12]) {
    const target = { x: x + lean * y / aspect, y }
    assert.ok(pixels(f.at, target) > 2)
    f.before(lean)
    assert.ok(pixels(f.at, target) < 2)
    assert.equal(f.uniforms.at.value, f.at)
    assert.equal(f.uniforms.level.value, 0.62)
    assert.equal(f.uniforms.tint.value, 0xfff0d4)
    f.after()
    assert.deepEqual(f.at, { x, y })
  }
}

for (const stretch of [0.09, -0.1]) {
  const f = fixture()
  f.before(0, stretch)
  assert.ok(Math.abs(f.at.y + 0.43 * (1 + stretch)) < 1e-12)
  assert.ok(Math.abs(f.at.x + 0.24) < 1e-12)
  f.dispose() // draw interrupted
  f.dispose()
  assert.deepEqual(f.at, { x: -0.24, y: -0.43 })
  f.before(0.1)
  assert.deepEqual(f.at, { x: -0.24, y: -0.43 })
}

// Lens owns framing. A light inside the original frame may cross the edge
// during readout. Neither clamp its centre nor change its fade.
{
  const f = fixture(0.98, -0.8)
  f.before(-0.12, 0.06)
  assert.ok(Math.abs(f.at.x - (0.98 + 0.096 / aspect)) < 1e-12)
  assert.ok(Math.abs(f.at.y + 0.848) < 1e-12)
  assert.equal(f.uniforms.level.value, 0.62)
  f.after()
  assert.deepEqual(f.at, { x: 0.98, y: -0.8 })
}

// Even a write of the same numbers would throw on these frames.
for (const f of [fixture(0.3, 0), fixture(0.3, -0.5, true), fixture(1.01, -0.5)]) {
  Object.freeze(f.at)
  f.before(0.12, -0.1)
  f.after()
}
{
  const f = fixture()
  f.before(0.12)
  f.before(-0.12) // missed after-render on the previous draw
  assert.ok(Math.abs(f.at.x - (-0.24 + 0.12 * 0.43 / aspect)) < 1e-12)
  f.after()
  assert.deepEqual(f.at, { x: -0.24, y: -0.43 })
}
{
  const f = fixture()
  Object.freeze(f.at)
  f.before() // still or no shutter
  f.after()
}

// A fading veil may still be visible when the last probe is no longer live.
const stale: ((f: ReturnType<typeof fixture>) => void)[] = [
  f => { f.probe.visible = false },
  f => { f.glare.visible = false },
  f => { f.uniforms.level.value = 0 },
  f => { f.probe.parent = null },
  f => { f.scene.children.pop() },
  f => { f.scene.children.shift() },
  f => { f.position.x += 0.01 },
  f => { f.position.y = NaN },
  f => { f.position.z = 4 },
  f => { f.position.z = 5 },
  f => { f.glare.material.name = 'Other' },
]
for (const invalidate of stale) {
  const f = fixture()
  f.before(0.11)
  f.after()
  invalidate(f)
  Object.freeze(f.at)
  f.before(-0.11)
  f.dispose()
}
{
  const f = fixture()
  f.before(0.1, 0.05)
  // A newer owner write must survive cleanup.
  f.at.x = 0.4
  f.at.y = 0.5
  f.after()
  assert.deepEqual(f.at, { x: 0.4, y: 0.5 })
}
