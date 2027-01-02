import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { WetStep, waterUnderfoot, zombieSplash } from './zombieSplash.ts'

const map = { data: decayNoise(), width: 256 }
assert.equal(waterUnderfoot(map, -1, -5), 1)
assert.equal(waterUnderfoot(map, 0, -4), 0)
const edge = waterUnderfoot(map, 0.5, -2)
assert.ok(edge > 0.6 && edge < 0.62)
assert.ok(Math.abs(waterUnderfoot(map, 0.5, -2 - 1 / 0.13) - edge) < 1e-10)

// A wet toe and a dry heel. Use the lowest contact on either boot.
const toe = { x: -1, y: 0.01, z: -5 }, heel = { x: 0, y: 0.2, z: -4 }
const bones = new Map([['ball_l', toe], ['foot_r', heel]])
type Update = Parameters<WetStep['update']>
const root = {
  visible: true, position: { y: 0 },
  getObjectByName(name: string) {
    const p = bones.get(name)
    if (p) return { getWorldPosition: (at: object) => Object.assign(at, p) }
  },
} as unknown as ConstructorParameters<typeof WetStep>[0]
const hall = { name: 'Asylum corridor', visible: true, userData: { waterMap: map } }
const scene = { children: [hall] } as unknown as Update[3]
const at = { set(x: number, y: number, z: number) { return { x, y, z } } } as unknown as Update[4]
const step = new WetStep(root)
const hits: { volume: number; rate: number }[] = []
function tick(cue?: Update[1], dt = 1 / 60, alive = true) {
  step.update(dt, cue, { root, alive }, scene, at, (point, sound, mix) => {
    assert.deepEqual(point, { x: toe.x, y: 0.02, z: toe.z })
    assert.equal(sound, 'zombieSplash')
    hits.push(mix)
  })
}

tick('drag')
tick('step')
tick('run')
tick()
tick('fall')
tick('groan')
assert.equal(hits.length, 3)
assert.ok(hits[0].volume < hits[1].volume && hits[1].volume < hits[2].volume)
assert.ok(hits[0].rate < hits[1].rate && hits[1].rate < hits[2].rate)
heel.y = 0.1
tick('step')
heel.y = 0.2
tick()
assert.equal(hits.length, 3, 'a dry contact consumes the step')

for (const hz of [15, 30, 60, 120]) {
  hits.length = 0
  toe.y = 0.12
  tick('run')
  assert.equal(hits.length, 0)
  toe.y = 0.01
  tick(undefined, 1 / hz)
  tick()
  assert.equal(hits.length, 1, 'land once after the cue')
}
hits.length = 0
for (const cancel of ['timeout', 'death', 'hidden', 'scaffold']) {
  toe.y = 0.12
  tick('run')
  root.visible = cancel !== 'hidden'
  hall.visible = cancel !== 'scaffold'
  toe.y = 0.01
  tick(undefined, cancel === 'timeout' ? 0.11 : 0.016, cancel !== 'death')
  hall.visible = root.visible = true
  tick()
}
assert.equal(hits.length, 0)

for (const sr of [22050, 44100, 48000, 96000]) {
  const d = zombieSplash(sr, 31)
  assert.deepEqual(d, zombieSplash(sr, 31))
  assert.ok(zombieSplash(sr, 48).some((x, i) => x !== d[i]))
  assert.ok(d.every(x => Math.abs(x) < 0.75))
  const energy = (from: number, to: number) => d.subarray(from * sr, to * sr).reduce((sum, x) => sum + x * x, 0)
  assert.ok(energy(0, 0.04) > energy(0.09, 0.19))
  assert.ok(energy(0.09, 0.19) > 0.01)
  assert.equal(d[0], 0)
  assert.ok(d.at(-1) === 0)
}
