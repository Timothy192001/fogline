import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JELLO, advanceBuzz, knock, makeBuzz, rowThrow, visible } from './jello.ts'
import { SHUTTER } from './rollingShutter.ts'

const rows = Array.from({ length: 201 }, (_, i) => i / 200)
const hit = (amount = JELLO.shot, phase = 2.4) => {
  const buzz = makeBuzz()
  knock(buzz, amount, phase)
  return buzz
}
const size = ({ now, next }: { now: number; next: number }) => Math.hypot(now, next)

// Nothing to draw until something lands.
assert.equal(visible(makeBuzz()), false)
assert.ok(visible(hit()))

// Each row is where the buzz had got to when it was read, against the middle one.
{
  const film = (seconds: number) => { // the same swing without its decay
    const { across } = hit(), a = 2 * Math.PI * JELLO.across * seconds
    return across.now * Math.cos(a) + across.next * Math.sin(a)
  }
  const { across } = hit()
  for (const v of rows) {
    const read = (0.5 - v) * SHUTTER.readout
    assert.ok(Math.abs(rowThrow(across, JELLO.across, v) - (film(read) - film(0))) < 1e-12)
  }
}

// Whatever the shot, straight edges bend more than once, the point of aim does
// not move, no row leaves by more than twice the limit, and rows keep their order.
for (let shot = 1; shot <= 60; shot++) {
  const { across, along } = hit(JELLO.shot, 2.39996 * shot)
  assert.ok(Math.abs(rowThrow(across, JELLO.across, 0.5)) + Math.abs(rowThrow(along, JELLO.along, 0.5)) === 0)
  const x = rows.map(v => rowThrow(across, JELLO.across, v))
  const bends = x.filter((value, i) => i > 0 && i < 200 && (value - x[i - 1]) * (x[i + 1] - value) < 0).length
  assert.ok(bends >= 3, `${bends} bends on shot ${shot}`)
  assert.ok(Math.max(...x) - Math.min(...x) > 1.5 * JELLO.shot)
}
for (const amount of [JELLO.shot, JELLO.blow, JELLO.ground, 5]) {
  const buzz = makeBuzz()
  for (let i = 0; i < 12; i++) knock(buzz, amount, i)
  assert.ok(size(buzz.across) <= JELLO.most + 1e-12 && size(buzz.along) <= JELLO.most + 1e-12)
  const from = rows.map(v => v - rowThrow(buzz.along, JELLO.along, v))
  assert.ok(from.every((v, i) => !i || v > from[i - 1]), 'the picture never folds over')
}

// It rings down the same at any frame rate, and is over before the next aimed shot.
const at = (rate: number, seconds: number) => {
  const buzz = hit()
  for (let i = 0; i < Math.round(seconds * rate); i++) advanceBuzz(buzz, 1 / rate)
  return buzz
}
for (const rate of [20, 30, 60, 144, 240]) {
  const buzz = at(rate, 0.05), fine = at(1000, 0.05)
  if (Number.isInteger(0.05 * rate)) {
    assert.ok(Math.abs(buzz.across.now - fine.across.now) < 1e-9 && Math.abs(buzz.along.next - fine.along.next) < 1e-9)
  }
  assert.ok(visible(at(rate, 0.1)))
  assert.equal(visible(at(rate, 0.25)), false)
}
const paused = hit(), before = structuredClone(paused)
advanceBuzz(paused, 0)
assert.deepEqual(paused, before)

// Two shots in a row never draw the same ripple.
const first = hit(JELLO.shot, 2.39996), second = hit(JELLO.shot, 2 * 2.39996)
assert.ok(Math.hypot(first.across.now - second.across.now, first.across.next - second.across.next) > JELLO.shot)

// The shader throws rows by the same sum, and draws between the lens and the recording.
const source = readFileSync('src/modes/bodycam-trial/modules/jello.ts', 'utf8')
assert.match(source, /swing\.x \* \(cos\(a\) - 1\.0\) \+ swing\.y \* sin\(a\)/)
const order = (file: string) => Number(/order: (-?\d+)/.exec(readFileSync(`src/modes/bodycam-trial/modules/${file}.ts`, 'utf8'))?.[1])
assert.ok(order('camera') < order('jello') && order('jello') < order('recording'))
