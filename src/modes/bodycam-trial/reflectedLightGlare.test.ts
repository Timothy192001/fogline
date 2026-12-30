import assert from 'node:assert/strict'
import { BOUNCE, bounceFrom } from './bounce.ts'
import { dazzle } from './glare.ts'
import { createRegistry } from './lifecycle.ts'
import { registerBodycamModule, type ReflectedLightHooks } from './modules/reflectedLightGlare.ts'
import type { BodycamContext } from './registry.ts'

const bounce = () => ({ name: 'Flashlight bounce', isSpotLight: true, visible: true, intensity: BOUNCE.limit })
const wall = bounce()
const hidden = { ...bounce(), visible: false }
const other = { ...bounce(), name: 'Flashlight bounce test' }
const point = { ...bounce(), isSpotLight: false }
const partner = { ...bounce(), name: 'Partner flashlight', intensity: 42 }
const body = { ...bounce(), name: 'Body flashlight', intensity: 90 }
const lights = [body, wall, hidden, other, point]
const state = { lights }
const ctx = { state } as unknown as BodycamContext

// A real return from the closed side door clears glare's cutoff on its own.
// Stress the competition with a saturated return and a more distant torch.
const lens = [0, 1.46, -0.1] as const
const door = bounceFrom(lens, [-1, 0, 0])
const distance = Math.hypot(...door.position.map((x, i) => x - lens[i]))
assert.ok(dazzle(door.intensity, distance, 0, Math.PI / 2) > 0.004)
assert.ok(dazzle(wall.intensity, 1.25, 0, Math.PI / 2) > dazzle(partner.intensity, 4, 0, 0.31))

// Run the real registry. Sample all candidates, including another spot and
// a non-spot with the exact name, on both sides of glare and at draw time.
const flags = () => lights.map(light => light.visible)
const samples = new Map<number, boolean[]>()
const registry = createRegistry(ctx, {
  './modules/reflectedLightGlare.ts': { registerBodycamModule },
  './modules/observers.ts': {
    registerBodycamModule({ register }) {
      for (const order of [49.99, 50, 50.01, 60, 95, 901]) {
        register({ order, onBeforeRender() { samples.set(order, flags()) } })
      }
    },
  },
}, '', (_, error) => { throw error })

function frame(atGlare: boolean[]) {
  const original = flags()
  const list = lights.slice()
  samples.clear()
  registry.update(1 / 60)
  assert.deepEqual(flags(), original)
  registry.render(() => assert.deepEqual(flags(), original))
  for (const order of [49.99, 50.01, 60, 95, 901]) assert.deepEqual(samples.get(order), original)
  assert.deepEqual(samples.get(50), atGlare)
  assert.equal(state.lights, lights)
  list.forEach((light, i) => assert.equal(lights[i], light))
  assert.equal(wall.intensity, BOUNCE.limit)
}
registry.init()
frame([true, false, false, true, true])
lights.unshift(partner) // arrives after the corridor
frame([true, true, false, false, true, true])
lights.splice(2, 2) // no bounce
frame([true, true, true, true])
lights.length = 0
frame([])
registry.dispose()

// With no glare hook, or a glare failure that retires it mid-frame,
// the renderer must still see the original bounce on every frame.
for (const search of ['?skip=glare', '']) {
  lights.splice(0, lights.length, wall, hidden)
  const failures: string[] = []
  const run = createRegistry(ctx, {
    './modules/reflectedLightGlare.ts': { registerBodycamModule },
    './modules/glare.ts': {
      registerBodycamModule() {
        return { order: 50, onBeforeRender() { throw new Error('sightline failed') } }
      },
    },
  }, search, path => failures.push(path))
  run.init()
  for (let i = 0; i < 2; i++) run.render(() => assert.deepEqual(flags(), [true, false]))
  assert.deepEqual(failures, search ? [] : ['./modules/glare.ts'])
  run.dispose()
}

// Stop between the hooks, including after a light has left the list.
// Either entry may be disposed first if the registry retires just one.
for (const first of [0, 1]) {
  const hooks: ReflectedLightHooks[] = []
  registerBodycamModule({ register(hook) { hooks.push(hook) } })
  const [start, end] = hooks.sort((a, b) => a.order - b.order)
  const replacement = bounce()
  start.onBeforeRender({ lights: [wall, hidden] })
  assert.equal(wall.visible, false)
  start.onBeforeRender({ lights: [hidden, replacement, replacement] })
  assert.equal(wall.visible, true)
  assert.equal(replacement.visible, false)
  hooks[first].dispose()
  assert.equal(replacement.visible, true)
  assert.equal(hidden.visible, false)
  replacement.visible = false
  start.onBeforeRender({ lights: [wall] })
  end.onBeforeRender({ lights: [] })
  start.dispose()
  end.dispose()
  assert.equal(wall.visible, true)
  assert.equal(replacement.visible, false)
}
