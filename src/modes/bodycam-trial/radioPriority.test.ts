import assert from 'node:assert/strict'
import { CALLS } from './callouts.ts'
import { radioOpacity, transmit } from './hud.ts'
import { PartnerRadio } from './partnerRadio.ts'
import { makeRadioPriority } from './radioPriority.ts'

const rear = Object.freeze(new PartnerRadio().say('behind', 31)!)
const routine = Object.freeze(new PartnerRadio().say('moving', 31)!)
const empty = Object.freeze({ text: CALLS.dry.lines[0], live: true })

for (const order of [
  [rear, empty, routine], [rear, routine, empty],
  [empty, rear, routine], [empty, routine, rear],
  [routine, rear, empty], [routine, empty, rear],
]) {
  const radio = makeRadioPriority()
  for (const detail of order) assert.equal(radio.capture(detail, false), true)
  const winner = radio.take(false, false)
  assert.equal(winner, rear, order.map(d => d.text).join(' / '))
  assert.equal(radio.take(false, false), undefined, 'no runner-up next frame')

  // Exercise the HUD clock without a renderer. Only the previous line and
  // the new, fully visible warning should be on screen during the turn.
  const prior = transmit([], 30, 'Watch the landing.')
  const lines = transmit(prior, 31, rear.text, rear.duration, rear.live)
  assert.deepEqual(lines.map(line => line.text), ['>> Watch the landing.', '>> ' + rear.text])
  assert.equal(radioOpacity(lines[1], 31), 1)
  assert.equal(lines[1].end, 31 + rear.duration)
}

// Either sender can be installed alone. Preserve the original detail,
// including duration, across all partner kinds and spotter word choices.
const solo = makeRadioPriority()
for (const kind of ['behind', 'contact', 'corner', 'waiting', 'moving'] as const) {
  const detail = new PartnerRadio().say(kind, 12, 'left')!
  assert.equal(solo.capture(detail, false), true)
  assert.equal(solo.take(false, false), detail)
}
for (const call of Object.values(CALLS)) {
  for (const text of call.lines) {
    const detail = { text, live: true }
    assert.equal(solo.capture(detail, false), true)
    assert.equal(solo.take(false, false), detail)
  }
}

for (const order of [[routine, empty], [empty, routine]]) {
  const radio = makeRadioPriority()
  for (const detail of order) radio.capture(detail, false)
  assert.equal(radio.take(false, false), empty)
  for (const detail of order) radio.capture(detail, false)
  radio.reload()
  assert.equal(radio.take(false, false), routine, 'reload onset cancels only the dry call')
  assert.equal(radio.take(false, false), undefined)
}

{
  const radio = makeRadioPriority()
  for (const text of CALLS.dry.lines) {
    radio.capture({ text, live: true }, false)
    assert.equal(radio.take(false, true), undefined, 'late report during reload')
  }
  const hurry = { text: CALLS.hurry.lines[0], live: true }
  radio.capture(empty, false)
  radio.capture(hurry, false)
  assert.equal(radio.take(false, true), hurry)
  radio.capture(rear, false)
  radio.reload()
  assert.equal(radio.take(false, true), rear)
}

{
  const radio = makeRadioPriority()
  radio.capture(rear, false)
  assert.equal(radio.take(true, false), undefined, 'cut to black before draw')
  assert.equal(radio.capture(empty, true), true, 'suppress live calls in the dark')
  assert.equal(radio.take(false, false), undefined, 'no stale call on waking')
  radio.capture(routine, false)
  radio.capture(empty, false)
  radio.clear()
  assert.equal(radio.take(false, false), undefined)
  assert.equal(radio.take(false, true), undefined)
}

{
  const radio = makeRadioPriority()
  for (const detail of [
    null, undefined, rear.text, { text: 'Officer down! Officer down!' },
    { text: empty.text }, { ...rear, live: false }, { live: true, text: 'Unlisted transmission.' },
    { ...empty, kind: 'unknown' }, { ...rear, kind: 'constructor' },
    { ...rear, text: ' ' }, { ...rear, text: 'One.\nTwo.' }, { ...empty, live: 1 },
  ]) {
    assert.equal(radio.capture(detail, false), false)
    assert.equal(radio.capture(detail, true), false)
  }
  assert.equal(radio.take(false, false), undefined)
}

console.log('bodycam trial radio priority tests passed')
