import assert from 'node:assert/strict'
import { registerBodycamModule } from './modules/shotFlash.ts'
import { shotFlash } from './shotFlash.ts'

const shots = Array.from({ length: 600 }, (_, i) => shotFlash(i + 1))
const strengths = shots.map(s => s.strength)

// Even the weakest lights the hall, and none is far past the old flash.
assert.ok(Math.min(...strengths) > 0.48 && Math.min(...strengths) < 0.52)
assert.ok(Math.max(...strengths) > 1.27 && Math.max(...strengths) < 1.32)
const mean = strengths.reduce((a, b) => a + b) / strengths.length
assert.ok(Math.abs(mean - 0.9) < 0.01)
// Ordinary shots are the common ones.
assert.ok(strengths.filter(s => Math.abs(s - 0.9) < 0.22).length > 400)
// A double tap never shows the same flash twice.
for (let i = 1; i < strengths.length; i++) assert.ok(Math.abs(strengths[i] - strengths[i - 1]) > 0.12)
// The first round is a big one, and asking again gives the same answer.
assert.ok(strengths[0] > 1.1)
assert.deepEqual(shotFlash(37), shotFlash(37))
// A bigger flare is a bigger flame and a paler light.
const ranked = [...shots].sort((a, b) => a.strength - b.strength)
for (let i = 1; i < ranked.length; i++) {
  assert.ok(ranked[i].size >= ranked[i - 1].size)
  assert.ok(ranked[i].color[1] >= ranked[i - 1].color[1] && ranked[i].color[2] >= ranked[i - 1].color[2])
}

// The module, against a light that is set afresh each frame as lighting.ts does.
class Colour {
  r: number
  g: number
  b: number
  constructor(r: number, g: number, b: number) { this.r = r; this.g = g; this.b = b }
  clone() { return new Colour(this.r, this.g, this.b) }
  copy(c: Colour) { return this.setRGB(c.r, c.g, c.b) }
  setRGB(r: number, g: number, b: number) { Object.assign(this, { r, g, b }); return this }
}
function run(reducedMotion: boolean, name = 'Muzzle flash') {
  const light = { name, intensity: 0, color: new Colour(1, 0.5, 0.2) }
  const state = { lights: [light], weapon: { shots: 0 } }
  const added: any[] = []
  registerBodycamModule({ reducedMotion, register: (hooks: any) => added.push(hooks) } as any)
  added.forEach(m => m.onInit({ state }))
  const draw = (intensity: number) => {
    light.intensity = intensity
    added.forEach(m => m.onBeforeRender(state))
    return light.intensity
  }
  const fire = () => {
    state.weapon.shots++
    added.forEach(m => m.onShot(state))
  }
  return { light, added, draw, fire, stop: () => added.forEach(m => m.dispose()) }
}

const live = run(false)
assert.ok(live.added[0].order > 40, 'after the lighting module')
assert.equal(live.draw(0), 0)
for (const shot of shots.slice(0, 12)) {
  live.fire()
  // One strength for the whole of a flash, not compounding from frame to frame.
  assert.equal(live.draw(70), 70 * shot.strength)
  assert.equal(live.draw(20), 20 * shot.strength)
  assert.equal(live.draw(0), 0)
  assert.deepEqual([live.light.color.r, live.light.color.g, live.light.color.b], [...shot.color])
}
live.stop()
assert.deepEqual({ ...live.light.color }, { r: 1, g: 0.5, b: 0.2 })
live.stop()

const calm = run(true)
calm.fire()
assert.equal(calm.draw(70), 70)
assert.deepEqual({ ...calm.light.color }, { r: 1, g: 0.5, b: 0.2 })

// Nothing to do without the lighting module.
const dark = run(false, 'Some other lamp')
dark.fire()
assert.equal(dark.draw(70), 70)
dark.stop()
assert.deepEqual({ ...dark.light.color }, { r: 1, g: 0.5, b: 0.2 })
