import assert from 'node:assert/strict'
import { CALLS, PACE, inFlashlight, makeSpotter, makeVoice, type Callout, type Contact, type Scene } from './callouts.ts'

const words = (cue: Callout) => CALLS[cue].lines
function talk(voice: ReturnType<typeof makeVoice>, seconds: number, calm = false, dt = 1 / 60) {
  const heard: string[] = []
  for (let t = 0; t < seconds; t += dt) {
    const text = voice.step(dt, calm)
    if (text) heard.push(text)
  }
  return heard
}
const voice = makeVoice(() => 0)
assert.deepEqual(talk(voice, 30), [])
voice.say('ahead')
assert.deepEqual(talk(voice, 0.1), [words('ahead')[0]])
// Urgent calls talk over routine ones. Routine ones wait their turn, or go stale.
voice.say('down')
voice.say('running')
voice.say('dry')
assert.deepEqual(talk(voice, 0.1), [words('running')[0]])
voice.say('dry')
assert.deepEqual(talk(voice, 0.5), [])
assert.deepEqual(talk(voice, 1), [words('dry')[0]])
voice.say('down')
assert.deepEqual(talk(voice, 0.1), [])
voice.say('close')
assert.deepEqual(talk(voice, 3), [words('close')[0]], 'the kill was old news by then')
// Rested, and never the same words twice running.
voice.say('running')
assert.deepEqual(talk(voice, 3), [])
voice.say('running')
assert.deepEqual(talk(voice, 4), [words('running')[1]])
// Small talk only when nothing is about.
assert.deepEqual(talk(voice, 40), [])
assert.deepEqual(talk(voice, 5, true), [words('quiet')[0]])
assert.deepEqual(talk(voice, PACE.silence, true), [])
for (const { lines } of Object.values(CALLS)) {
  assert.ok(lines.length > 1)
  for (const text of lines) assert.ok(text.length <= 32, text)
}

// Spotting. The player is at the origin facing -Z.
const base = { time: 20, player: { x: 0, z: 0, fx: 0, fz: -1 }, ammo: 12, reloading: false }
const zombie = (z: number, o: Partial<Contact<string>> = {}): Contact<string> => ({ id: 'a', alive: true, x: 0, z, ...o })
const scene = (contacts: Contact<string>[], o: Partial<Scene<string>> = {}): Scene<string> => ({ ...base, contacts, ...o })
const dt = 1 / 60
{
  // Aim from an offset mount. The target sets a direction, not the throw.
  const position = { x: 0.15, y: 1.25, z: -0.25 }
  const aim = { ...position, z: -2.25 }
  const lamp = { position, target: { position: aim }, angle: 0.41, distance: 8 }
  const chest = { ...position, z: -5.25 }
  assert.ok(inFlashlight(lamp, chest))
  assert.ok(!inFlashlight(lamp, { ...chest, z: 2 }))
  assert.ok(!inFlashlight(lamp, { ...chest, z: -9 }))
  for (const sign of [-1, 1]) {
    aim.y = position.y + sign * 2 * Math.tan(0.40)
    assert.ok(inFlashlight(lamp, chest))
    aim.y = position.y + sign * 2 * Math.tan(0.42)
    assert.ok(!inFlashlight(lamp, chest))
  }
}
for (const dt of [1 / 120, 1 / 30, 0.075]) {
  const spot = makeSpotter<string>()
  let lit = false
  const frame = (z: number, alive = true) =>
    spot(scene([zombie(z, { alive })], { inLight: () => lit }), dt).cues
  assert.deepEqual(frame(-6), [])
  assert.deepEqual(frame(-6, false), [], 'never saw the kill')
  assert.deepEqual(frame(-5), [])
  lit = true
  assert.deepEqual(frame(-5), ['ahead'], 'looking up did not spend the first sighting')
  lit = false
  assert.deepEqual(frame(-5 + 4 * dt), [], 'charge outside the beam')
  lit = true
  assert.deepEqual(frame(-5 + 4 * dt), [], 'sweeping back cannot invent a charge or repeat contact')
  assert.deepEqual(frame(-5 + 8 * dt), ['running'])
  lit = false
  assert.deepEqual(frame(-1), ['close'], 'immediate danger still gets through')
  assert.deepEqual(frame(-1, false), ['down'])
  assert.deepEqual(spot(scene([zombie(-4)], { inLight: () => false, reloading: true }), dt).cues, ['hurry'])
}
{
  const spot = makeSpotter<string>()
  assert.deepEqual(spot(scene([]), dt), { cues: [], calm: true })
  assert.deepEqual(spot(scene([zombie(4)]), dt), { cues: [], calm: false }, 'nothing said about what is behind')
  assert.deepEqual(spot(scene([zombie(1)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-20)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, ['ahead'])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, [], 'called once')
  // The zombie accelerates through the charge threshold.
  assert.deepEqual(spot(scene([zombie(-6 + 2.6 * dt)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6 + 6.2 * dt)]), dt).cues, ['running'])
  assert.deepEqual(spot(scene([zombie(-1)]), dt).cues, ['close'])
  assert.deepEqual(spot(scene([zombie(-1, { alive: false })]), dt), { cues: ['down'], calm: true })
  assert.deepEqual(spot(scene([zombie(-1, { alive: false })]), dt).cues, [], 'and once dead')
}
// Moving the player must neither invent nor hide a charge. Compare straight
// down the hall and at an angle, including the trial's longest frame.
for (const dt of [1 / 120, 1 / 30, 0.075]) {
  for (const [fx, fz] of [[0, -1], [0.6, -0.8]]) {
    function approach(playerSpeed: number, zombieSpeed: number, across = 0) {
      const spot = makeSpotter<string>()
      function frame(t: number) {
        const range = 5 - zombieSpeed * t
        const target = zombie(fz * range + fx * across * t, { x: fx * range - fz * across * t })
        const player = { fx, fz, x: fx * playerSpeed * t, z: fz * playerSpeed * t }
        return spot(scene([target], { player }), dt).cues
      }
      frame(0)
      return frame(dt)
    }
    assert.deepEqual(approach(3.6, 0), [], 'sprinting toward a lurker')
    assert.deepEqual(approach(3.6, 0.72), [], 'sprinting toward a shambler')
    assert.deepEqual(approach(-3.6, 3.7), ['running'], 'backing away from a charge')
    assert.deepEqual(approach(0, 0, 3.7), [], 'running across the beam')
    assert.deepEqual(approach(0, -3.7), [], 'running away')
  }
}
{
  // One that dies unseen is not remarked on. The HUD handles the first contact.
  const spot = makeSpotter<string>()
  spot(scene([zombie(4)]), dt)
  assert.deepEqual(spot(scene([zombie(4, { alive: false })]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6)], { time: 1 }), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, [])
  assert.equal(spot(scene([], { time: 1 }), dt).calm, false)
}
{
  // An empty magazine is mentioned once, and a reload only when it matters.
  const spot = makeSpotter<string>()
  assert.deepEqual(spot(scene([], { ammo: 0 }), dt).cues, ['dry'])
  assert.deepEqual(spot(scene([], { ammo: 0 }), dt).cues, [])
  assert.deepEqual(spot(scene([], { ammo: 0, reloading: true }), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(3)], { ammo: 0, reloading: true }), dt).cues, ['hurry'])
  spot(scene([]), dt)
  assert.deepEqual(spot(scene([], { ammo: 0 }), dt).cues, ['dry'])
}
console.log('bodycam trial callouts tests passed')
