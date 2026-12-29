import assert from 'node:assert/strict'
import { CALLS, PACE, makeRadio, makeSpotter, makeVoice, type Callout, type Contact, type Scene } from './callouts.ts'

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
  const spot = makeSpotter<string>()
  assert.deepEqual(spot(scene([]), dt), { cues: [], calm: true, front: false, empty: false })
  assert.deepEqual(spot(scene([zombie(4)]), dt), { cues: [], calm: false, front: false, empty: false }, 'nothing said about what is behind')
  assert.deepEqual(spot(scene([zombie(1)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-20)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, ['ahead'])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, [], 'called once')
  // The zombie accelerates through the charge threshold.
  assert.deepEqual(spot(scene([zombie(-6 + 2.6 * dt)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6 + 6.2 * dt)]), dt).cues, ['running'])
  assert.deepEqual(spot(scene([zombie(-1)]), dt).cues, ['close'])
  assert.deepEqual(spot(scene([zombie(-1, { alive: false })]), dt), { cues: ['down'], calm: true, front: false, empty: false })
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

// A charge occupies the radio while the fight changes. Check what actually
// airs once the gap elapses, including the trial's longest frame.
for (const dt of [1 / 120, 1 / 30, 0.075]) {
  function afterCharge(queued: Scene<string>, current: Scene<string>, knockedDown = false) {
    const radio = makeRadio<string>(() => 0)
    radio(scene([zombie(-3)], { time: 1 }), dt)
    assert.equal(radio(scene([zombie(-3 + 3.6 * dt)]), dt), words('running')[0])
    assert.equal(radio(queued, dt), undefined)
    if (knockedDown) radio(null, dt)
    const heard: string[] = []
    for (let t = 0; t < PACE.stale; t += dt) {
      const line = radio(current, dt)
      if (line) heard.push(line)
    }
    return heard
  }
  const close = scene([zombie(-1)])
  const dead = scene([zombie(-1, { alive: false })])
  assert.deepEqual(afterCharge(close, dead), [words('down')[0]])
  assert.deepEqual(afterCharge(close, close), [words('close')[0]])
  const second = zombie(-1, { id: 'b' })
  assert.deepEqual(afterCharge(close, scene([...dead.contacts, second])), [words('close')[0]])
  assert.deepEqual(afterCharge(close, dead, true), [])
  assert.deepEqual(afterCharge(dead, dead, true), [])
  const radio = makeRadio<string>(() => 0)
  assert.equal(radio(close, dt), words('close')[0])
  radio(scene([zombie(-4)]), dt)
  radio(scene([zombie(-4 + 3.6 * dt)]), dt)
  for (let t = 0; t < PACE.stale; t += dt) {
    assert.equal(radio(scene([zombie(-4)]), dt), undefined, 'the charge stopped')
  }
  const dry = scene([], { ammo: 0 })
  const loading = scene([zombie(-4)], { ammo: 0, reloading: true })
  assert.deepEqual(afterCharge(dry, dry), [words('dry')[0]])
  assert.deepEqual(afterCharge(dry, scene([], { ammo: 0, reloading: true })), [])
  assert.deepEqual(afterCharge(loading, scene([zombie(-4)])), [])
  const front = scene([zombie(-6, { id: 'b' })])
  assert.deepEqual(afterCharge(front, front), [words('ahead')[0]])
  assert.deepEqual(afterCharge(front, scene([zombie(6, { id: 'b' })])), [])
}
console.log('bodycam trial callouts tests passed')
