import assert from 'node:assert/strict'
import { trackZombieEcho } from './zombieEcho.ts'

const panner = { refDistance: 1.3, rolloffFactor: 1.15 }
function send(value: number) {
  const targets: number[][] = []
  return {
    value, targets,
    setTargetAtTime(gain: number, time: number, constant: number) {
      targets.push([gain, time, constant])
    },
  }
}

// One recorded hall send, or the synthesized hall and far wing together.
for (const levels of [[0.3], [0.18, 0.05]]) {
  const sends = levels.map(send)
  const update = trackZombieEcho(panner, ...sends)
  update(11, 0)
  const distant = sends[0].value / levels[0]
  assert.ok(distant > 0.3 && distant < 0.35)
  update(11.01, 0.01)
  for (const [i, s] of sends.entries()) {
    assert.ok(Math.abs(s.value / levels[i] - distant) < 1e-6)
    assert.equal(s.targets.length, 0) // no full-strength onset or ramp for tiny sway
  }

  update(5, 1)
  update(1.305, 2)
  update(1.3, 3)
  update(0, 4)
  update(11, 5)
  for (const [i, s] of sends.entries()) {
    const [middle, near, close, retreat] = s.targets
    assert.deepEqual(s.targets.map(t => t[1]), [1, 2, 3, 5])
    assert.ok(s.value < middle[0] && middle[0] < near[0] && near[0] < close[0])
    assert.ok(middle[2] > 0 && middle[2] < 0.05)
    assert.equal(close[0], levels[i])
    assert.equal(retreat[0], s.value) // no compounding across repeated approaches
  }
}
