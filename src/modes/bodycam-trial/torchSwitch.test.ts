import assert from 'node:assert/strict'
import { registerBodycamModule } from './modules/torchSwitch.ts'
import { registerModules, type BodycamContext, type BodycamExports } from './registry.ts'
import { SWITCH, makeSwitch, tailCap } from './torchSwitch.ts'
import { advance, makeZombie, place, hearShot, type Viewer } from './zombieBrain.ts'

// Starts on, and hammering it cannot strobe the hall.
const quick = makeSwitch()
assert.equal(quick.on, true)
let lit = 0
for (let t = 0; t < 10; t += 1 / 144) if (quick.press(t) && quick.on) lit++
assert.ok(lit >= 15 && lit <= 20, `${lit} flashes in 10 s`)

// A short, clean click that does not end on a step.
for (const sr of [44100, 48000]) {
  const d = tailCap(sr, 31)
  assert.ok(d.every(v => Number.isFinite(v) && Math.abs(v) <= 0.8001))
  assert.ok(Math.max(...d.map(Math.abs)) > 0.79 && Math.abs(d.at(-1)!) < 1e-3)
}

// A sleeper wakes to the beam, not to someone standing in the dark. Coming too
// close or firing still wakes it.
function wakes(viewer: Viewer, before?: (o: ReturnType<typeof makeZombie>) => void) {
  const o = makeZombie(101)
  place(o, 0, -6.3, 2.75, 'lurk')
  before?.(o)
  for (let t = 0; t < 12; t += 1 / 60) {
    advance(o, viewer, [], 1 / 60)
    if (o.mode !== 'lurk') return true
  }
  return false
}
const ahead: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
assert.ok(wakes(ahead))
assert.ok(!wakes({ ...ahead, dark: true }))
assert.ok(wakes({ ...ahead, z: -3.6, dark: true }))
assert.ok(wakes({ ...ahead, dark: true }, hearShot))

// In the mode. Stand-ins for the page and the scene.
class Element extends EventTarget {
  hidden = false; textContent = ''; style = { cssText: '' }; attributes: Record<string, string> = {}; removed = false
  setAttribute(name: string, value: string) { this.attributes[name] = value }
  remove() { this.removed = true }
}
const page = new EventTarget(), heard: boolean[] = []
let button!: Element
Object.assign(globalThis, {
  window: page, matchMedia: () => ({ matches: false }),
  document: { createElement: () => (button = new Element()) },
})
page.addEventListener('bodycam:torch', e => heard.push((e as CustomEvent).detail.on))

function key(code: string, more = {}) { page.dispatchEvent(Object.assign(new Event('keydown'), { code, ...more })) }
const lights = [
  { name: 'Body flashlight', intensity: 148 }, { name: 'Flashlight bounce', intensity: 4 },
  { name: 'Bounce off a close body', intensity: 0.4 }, { name: 'Muzzle flash', intensity: 70 },
  { name: 'Partner torch', intensity: 90 },
]
const air = [{ name: 'Flashlight haze', visible: true }, { name: 'Suspended dust', visible: true }, { name: 'Gun smoke', visible: true }]
class Color {
  r: number; g: number; b: number
  constructor(r: number, g: number, b: number) { this.r = r; this.g = g; this.b = b }
  setRGB(r: number, g: number, b: number) { Object.assign(this, { r, g, b }) }
}
const fill = new Color(1, 1.2, 1.4), drawn = new Color(1, 1.2, 1.4)
const state = { time: 0, lights, player: { down: false }, torch: undefined as boolean | undefined }
const canvas = new EventTarget()
// Another module that dims the beam for a draw, on either side of this one.
function dimmer(order: number): BodycamExports {
  let was = 0
  return {
    registerBodycamModule: api => api.register({
      order,
      onBeforeRender() { was = lights[0].intensity; lights[0].intensity *= 0.5 },
      onAfterRender() { lights[0].intensity = was },
    }),
  }
}
const start = (extra: Record<string, BodycamExports> = {}, keys = {}) => {
  const trial = registerModules({
    state, canvas, settings: { keys }, ui: { append() {} }, scene: { children: air },
    camera: { children: [{ name: 'Bodycam viewmodel', userData: { bounce: { fill, drawn } } }] },
  } as unknown as BodycamContext, '', { './modules/torchSwitch.ts': { registerBodycamModule }, ...extra },
  (path, error) => { throw new Error(`${path}: ${error}`) })
  trial.init()
  return trial
}
const look = () => ({ lights: lights.map(o => o.intensity), air: air.map(o => o.visible), hands: [drawn.r, drawn.g, drawn.b] })
const before = look()
function draw(trial: ReturnType<typeof start>) {
  let seen = before
  state.time += 1
  trial.render(() => { seen = look() })
  assert.deepEqual(look(), before, 'everything is given back after the draw')
  return seen
}

const trial = start()
assert.equal(button.hidden, true)
assert.deepEqual(draw(trial), before)
key('KeyF')
assert.equal(state.torch, false)
assert.equal(button.attributes['aria-pressed'], 'false')
const dark = draw(trial)
assert.deepEqual(dark.lights, [0, 0, 0, 70, 90])
assert.deepEqual(dark.air, [false, false, true])
dark.hands.forEach((v, i) => assert.ok(Math.abs(v - SWITCH.hands * before.hands[i]) < 1e-9))

// A muzzle flash still lights the hands in the dark.
drawn.setRGB(11, 7.2, 4.4)
let flash = 0
trial.render(() => { flash = drawn.r })
assert.ok(Math.abs(flash - 10.1) < 1e-9)
assert.equal(drawn.r, 11)
drawn.setRGB(fill.r, fill.g, fill.b)

// Held keys, shortcuts and a wearer on the floor do nothing.
key('KeyF', { repeat: true })
key('KeyF', { ctrlKey: true })
state.player.down = true
key('KeyF')
state.player.down = false
assert.equal(state.torch, false)
// The button shows itself at the first touch, and does the same as the key.
canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'mouse' }))
assert.equal(button.hidden, true)
canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'touch' }))
assert.equal(button.hidden, false)
button.dispatchEvent(new Event('click'))
assert.equal(state.torch, true)
assert.deepEqual(draw(trial), before)
assert.deepEqual(heard, [false, true])

// Leaving in the middle of a dark draw puts everything back, and stops listening.
key('KeyF')
trial.render(() => trial.dispose())
assert.deepEqual(look(), before)
assert.equal(state.torch, undefined)
assert.ok(button.removed)
state.time += 1
key('KeyF')
assert.equal(state.torch, undefined)

// Shares the beam with a module that dims it first, and follows a changed key.
const shared = start({ './modules/knock.ts': dimmer(62) }, { use: 'KeyL' })
assert.equal(draw(shared).lights[0], 74)
key('KeyL')
assert.equal(draw(shared).lights[0], 0)
shared.dispose()
console.log('Bodycam torch switch tests passed')
