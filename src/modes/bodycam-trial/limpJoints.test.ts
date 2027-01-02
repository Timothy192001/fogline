import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JOINTS, LIMP, LimpBody, RADII, nearest, waist, type Stick, type Vec } from './limpJoints.ts'

// The points and sticks belong to the engine, which needs three. Read them from
// its source, so a change over there shows up here.
const engine = readFileSync('src/engine/ragdoll.ts', 'utf8')
const table = (name: string) => [...engine.slice(engine.indexOf(`const ${name}`)).split('\n]')[0].matchAll(/\['([^']+)', ([^\]]+)\]/g)]
const points = table('PTS').map(m => [m[1], Number(m[2])] as const), index = new Map(points.map(([name], i) => [name, i]))
assert.deepEqual(points.map(p => p[1]), [...RADII])
const sticks = table('STICKS').map(([, a, rest]): Stick => {
  const [b, stiffness, mode] = rest.split(', ')
  return [index.get(a)!, index.get(b.slice(1, -1))!, Number(stiffness), Number(mode)]
})
assert.equal(sticks.length, engine.slice(engine.indexOf('const STICKS')).split('\n]')[0].match(/\['/g)!.length)
const named: Record<string, string[]> = { pelvis: ['pelvis', 'spine_03'], spine_03: ['spine_03', 'neck_01'] }
for (const { bone, at } of JOINTS) {
  const part = points[at][0], side = bone.slice(-2)
  assert.ok(named[bone]?.includes(part) || (bone === 'pelvis' && part.startsWith('thigh'))
    || part === (bone.startsWith('thigh') ? 'calf' : 'lowerarm') + side, `${bone} holds ${part}`)
}

assert.equal(nearest(1, 0, 2.4), 1)
assert.equal(nearest(-0.4, 0, 2.4), 0)
assert.equal(nearest(-3, 0, 2.4), 2.4, 'folded right through is nearer shut than straight')

// Standing in a hunch, facing +Z, knees and elbows a little bent.
const standing: Record<string, Vec> = {
  pelvis: [0, 0.95, 0], spine_03: [0, 1.25, 0.08], neck_01: [0, 1.45, 0.16], '#headTop': [0, 1.68, 0.3],
  upperarm_l: [0.19, 1.4, 0.13], lowerarm_l: [0.27, 1.13, 0.1], hand_l: [0.28, 0.92, 0.25],
  upperarm_r: [-0.19, 1.4, 0.13], lowerarm_r: [-0.27, 1.13, 0.1], hand_r: [-0.28, 0.92, 0.25],
  thigh_l: [0.1, 0.9, 0], calf_l: [0.12, 0.5, 0.12], foot_l: [0.12, 0.1, 0.02], ball_l: [0.13, 0.03, 0.15],
  thigh_r: [-0.1, 0.9, 0], calf_r: [-0.12, 0.5, 0.12], foot_r: [-0.12, 0.1, 0.02], ball_r: [-0.13, 0.03, 0.15],
}
const start = Float32Array.from(points.flatMap(([name]) => standing[name]))
const forward: Vec = [0, 0, 1], back: Vec = [0, 0, -1]
const folds = new Map<string, Vec>([
  ['pelvis', forward], ['spine_03', forward], ['thigh_l', back], ['thigh_r', back], ['upperarm_l', forward], ['upperarm_r', forward],
])
const lengths = sticks.map(([a, b]) => Math.hypot(...[0, 1, 2].map(k => start[a * 3 + k] - start[b * 3 + k])))
const world = { gravity: 9.8, damp: 0.985, shortest: 0.45 }

function fall(push: Vec, spin: number, floor = 0, seconds = 3.2) {
  const now = start.slice(), last = start.slice()
  for (let j = 0; j < now.length; j++) {
    if (j % 3 === 1) now[j] += floor
    const upper = Math.floor(j / 3) < 10 ? 1 : 0.35, x = start[j - j % 3]
    last[j] = now[j] - (push[j % 3] * upper + (j % 3 === 2 ? spin * x : 0)) / 60
  }
  const body = new LimpBody(now, folds)
  assert.ok(Math.max(...body.strain(now)) < 1e-6, 'nothing to put right in the pose it starts from')
  let moved = 0, peak = 0
  const steps = Math.round(seconds * 60)
  for (let i = 0; i < steps; i++) {
    moved = body.step(now, last, sticks, lengths, 1 / 60, () => floor, world)
    assert.ok(now.every(Number.isFinite))
    RADII.forEach((radius, n) => assert.ok(now[n * 3 + 1] > floor + radius - 1e-4, `${points[n][0]} in the floor`))
    if (i > 60) peak = Math.max(peak, now[1] - floor)
  }
  return { now, moved, peak, body }
}

// Shot from every side, square on and off centre, on a floor at any height.
let flat = 0, falls = 0
for (let k = 0; k < 12; k++) {
  for (const [speed, spin] of [[1.1, 0], [1.9, 0], [1.9, 3], [3.5, -3]]) {
    const a = k * Math.PI / 6, { now, moved, peak, body } = fall([speed * Math.sin(a), 0.25, speed * Math.cos(a)], spin, k % 3 - 1)
    const name = `pushed ${speed} m/s toward ${k * 30} degrees, spun ${spin}`
    assert.ok(Math.max(...body.strain(now)) < 0.3, `${name}: a joint is out by ${Math.max(...body.strain(now)).toFixed(2)}`)
    assert.ok(Math.abs(waist(now)) < LIMP.twist + 0.2, `${name}: wrung at the waist`)
    assert.ok(peak < 0.6, `${name}: hopped to ${peak.toFixed(2)} m`)
    assert.ok(moved < 0.0015, `${name}: still moving`)
    falls++
    if (now[1] - (k % 3 - 1) < 0.25) flat++
  }
}
assert.ok(flat > 0.75 * falls, `only ${flat} of ${falls} ended up lying down`)

// In mid-air, joints only work one part of a body against another.
{
  const now = start.map((v, j) => v + (j % 3 === 1 ? 50 : 0)), last = now.slice()
  const body = new LimpBody(now, folds)
  // Kick both shins forward, through the knees' stops.
  for (const p of [12, 13, 16, 17]) last[p * 3 + 2] -= 0.09
  const middle = () => [0, 2].map(k => now.reduce((sum, v, j) => sum + (j % 3 === k ? v : 0), 0) / 18)
  const [x, z] = middle()
  for (let i = 0; i < 30; i++) body.step(now, last, sticks, lengths, 1 / 60, () => 0, world)
  const [x1, z1] = middle(), kick = 0.09 * 4 / 18 * 30
  assert.ok(Math.abs(x1 - x) < 1e-3 && z1 - z > 0 && z1 - z <= kick + 1e-3, 'joints threw the whole body')
  assert.ok(Math.max(...body.strain(now)) < 0.05, 'a knee went through its stop')
}

console.log(`bodycam trial limp joints: ${falls} falls, ${flat} flat`)
