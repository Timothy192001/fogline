import assert from 'node:assert/strict'
import { makePartnerBreath } from './partnerBreath.ts'
import { PartnerRadio } from './partnerRadio.ts'

for (const hz of [15, 30, 60, 120, 144]) {
  const dt = 1 / hz
  const short = makePartnerBreath()
  // A few hurried steps between formation slots never become audible.
  for (let i = 0; i < hz * 12; i++) assert.equal(short(dt, i < hz / 2), 0)

  const exhale = makePartnerBreath()
  const breaths: { time: number; effort: number }[] = []
  for (let i = 0; i < hz * 16; i++) {
    const effort = exhale(dt, i < hz * 6)
    if (effort) breaths.push({ time: (i + 1) * dt, effort })
    assert.equal(exhale(0, true), 0)
  }
  // The jog builds to a faster, stronger breath, then the last few
  // exhales become quieter and further apart after the partner stops.
  assert.equal(breaths.length, 7)
  assert.ok(breaths[0].time >= 0.7 && breaths[0].time < 0.8)
  assert.ok(breaths[3].effort > 0.9 && breaths[3].time < 6)
  assert.ok(breaths[4].time > 6 && breaths[6].time < 9.1)
  const gap = (i: number) => breaths[i].time - breaths[i - 1].time
  assert.ok(gap(1) > gap(2) && gap(2) > gap(3))
  assert.ok(gap(6) > gap(5))
  for (let i = 4; i < breaths.length; i++) assert.ok(breaths[i].effort < breaths[i - 1].effort)

  // A second call extends the pause. No queued breaths on release.
  const radio = new PartnerRadio(), moving = makePartnerBreath()
  const corner = radio.say('corner', 0, 'left')!, rear = radio.say('behind', 1)!
  const until = 1 + rear.duration + 0.2
  let heard = 0
  for (let i = 0; i < hz * 4; i++) {
    const call = i === 0 ? corner : i === hz ? rear : undefined
    if (moving(dt, true, call?.duration)) {
      assert.ok((i + 1) * dt >= until - 1e-8)
      heard++
    }
  }
  assert.equal(heard, 1)
}
