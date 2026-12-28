import assert from 'node:assert/strict'
import { CALLS, PACE, makeSpotter, makeVoice, type Callout, type Contact, type Scene } from './callouts.ts'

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
  assert.deepEqual(spot(scene([]), dt), { cues: [], calm: true })
  assert.deepEqual(spot(scene([zombie(4)]), dt), { cues: [], calm: false }, 'nothing said about what is behind')
  assert.deepEqual(spot(scene([zombie(1)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-20)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, ['ahead'])
  assert.deepEqual(spot(scene([zombie(-6)]), dt).cues, [], 'called once')
  // Closing at a shamble while the player walks up to it, then at a run.
  assert.deepEqual(spot(scene([zombie(-6 + 2.6 * dt)]), dt).cues, [])
  assert.deepEqual(spot(scene([zombie(-6 + 6.2 * dt)]), dt).cues, ['running'])
  assert.deepEqual(spot(scene([zombie(-1)]), dt).cues, ['close'])
  assert.deepEqual(spot(scene([zombie(-1, { alive: false })]), dt), { cues: ['down'], calm: true })
  assert.deepEqual(spot(scene([zombie(-1, { alive: false })]), dt).cues, [], 'and once dead')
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
