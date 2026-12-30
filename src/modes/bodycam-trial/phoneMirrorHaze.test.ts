import assert from 'node:assert/strict'
import { createRegistry } from './lifecycle.ts'
import { registerBodycamModule } from './modules/phoneMirrorHaze.ts'
import type { BodycamContext } from './registry.ts'

function torch(visible = true) {
  const haze = { name: 'Partner flashlight haze', isInstancedMesh: true, visible }
  const solid = { name: haze.name, isMesh: true, visible: true }
  const dust = { ...haze, name: 'Dust' }
  const lamp = { name: 'Partner flashlight', isSpotLight: true, visible: true, children: [solid, dust, haze] }
  return { lamp, haze, solid, dust }
}

// Use the real hook scheduler, including its per-entry exception handling.
// The only scene data needed is the streamed floor and the live light list.
function fixture(coarse = true, puddles = true) {
  const mirror = { value: puddles ? {} as object | null : null }
  const uniforms = { mirror, mirrorLevel: { value: 0 } }
  const scene = { children: [] as object[] }
  const hall = { name: 'Asylum corridor', parent: scene, children: [] as object[] }
  hall.children.push({ name: 'Asylum floor', parent: hall, material: { userData: { mirror: uniforms } } })
  scene.children.push(hall)
  const lights: object[] = []
  const ctx = { scene, state: { lights } } as unknown as BodycamContext
  const errors: unknown[] = []
  const hooks = { mirror() {}, beforeMain() {}, main() {} }
  const registry = createRegistry(ctx, {
    './modules/phoneMirrorHaze.ts': { registerBodycamModule: api => registerBodycamModule(api, coarse) },
    './modules/puddles.ts': { registerBodycamModule: () => ({
      order: 95, onBeforeRender: () => hooks.mirror(),
      dispose() { mirror.value = null },
    }) },
    './modules/postfx.ts': { registerBodycamModule: () => ({
      order: 96, onBeforeRender: () => hooks.beforeMain(), onRender: () => hooks.main(),
    }) },
  }, puddles ? '' : '?skip=puddles', (_, error) => errors.push(error))
  registry.init()
  return { ...registry, lights, hooks, errors, mirror, draw: () => registry.render(() => hooks.main()) }
}

{
  const trial = fixture()
  const { lamp, haze, solid, dust } = torch()
  const other = torch()
  other.lamp.name = 'Body flashlight'
  const impostor = torch()
  impostor.lamp.isSpotLight = false
  trial.lights.push(other.lamp, impostor.lamp)
  const frames: boolean[][] = []
  trial.hooks.mirror = () => frames.push([haze.visible, lamp.visible, solid.visible, dust.visible,
    other.haze.visible, impostor.haze.visible])
  trial.hooks.beforeMain = () => frames.push([haze.visible])
  trial.hooks.main = () => frames.push([haze.visible])
  trial.draw()
  trial.lights.push(lamp)
  trial.draw()
  haze.visible = false
  trial.draw()
  haze.visible = true
  trial.draw()
  assert.deepEqual(frames, [
    [true, true, true, true, true, true], [true], [true],
    [false, true, true, true, true, true], [true], [true],
    [false, true, true, true, true, true], [false], [false],
    [false, true, true, true, true, true], [true], [true],
  ])
  assert.deepEqual(trial.errors, [])
  trial.dispose()
}

for (const [coarse, puddles] of [[false, true], [true, false]]) {
  const trial = fixture(coarse, puddles)
  const { lamp, haze } = torch()
  trial.lights.push(lamp)
  // Catch even a transient write on desktop or when puddles is skipped.
  Object.freeze(haze)
  trial.draw()
  trial.dispose()
  assert.deepEqual(trial.errors, [])
}

{
  const trial = fixture()
  const first = torch(), next = torch(false)
  trial.lights.push(first.lamp)
  const failure = new Error('reflection failed')
  const seen: boolean[] = []
  trial.hooks.mirror = () => {
    seen.push(first.haze.visible)
    trial.lights[0] = next.lamp
    throw failure
  }
  trial.hooks.beforeMain = () => seen.push(first.haze.visible, next.haze.visible)
  trial.hooks.main = () => seen.push(first.haze.visible, next.haze.visible)
  trial.draw()
  assert.deepEqual(seen, [false, true, false, true, false])
  assert.deepEqual(trial.errors, [failure])
  // The failed pass has been retired and its mirror unbound.
  next.haze.visible = true
  Object.freeze(next.haze)
  trial.draw()
  trial.dispose()
  assert.deepEqual(trial.errors, [failure])
}

{
  const trial = fixture()
  const { lamp, haze } = torch()
  trial.lights.push(lamp)
  const seen: boolean[] = []
  trial.hooks.mirror = () => {
    seen.push(haze.visible)
    trial.dispose()
    seen.push(haze.visible)
    haze.visible = false
    trial.dispose()
  }
  trial.render(() => seen.push(haze.visible))
  assert.deepEqual(seen, [false, true, false])
  assert.deepEqual(trial.errors, [])
}
