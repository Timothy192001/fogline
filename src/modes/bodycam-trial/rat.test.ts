import assert from 'node:assert/strict'
import { FOOTPRINT, buildAsylum, generator } from './asylum.ts'
import { PATHS, RAT, aimedAt, inSight, makeRat, onPath, startleRat, stepRat, type Rat, type Watcher } from './rat.ts'
import { clawPatter, squeal } from './ratFoley.ts'
import { poseRat, ratEyes, ratMesh } from './ratModel.ts'
import { buildWardGenerator } from './wardGenerator.ts'

const look = (x: number, z: number, yaw: number): Watcher => ({ x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), pitch: 0 })
const start = look(0, 0, 0)

/** Put one straight out into the hall. */
function out(seed: number, from = start): Rat {
  const o = makeRat(generator(seed))
  o.timer = 0
  stepRat(o, from, true, 1 / 60)
  assert.equal(o.mode, 'forage')
  return o
}

// Every run is clear of the building and its furniture, but for loose plaster.
{
  const sheets: { position: number[]; index: number[] }[] = [buildWardGenerator().body]
  for (const [name, sheet] of buildAsylum()) if (name !== 'floor') sheets.push(sheet)
  for (const path of PATHS) {
    assert.ok(path.length > 5 && path.length < 14, `${path.length} m`)
    for (const { position: p, index } of sheets) {
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
        const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1])
        if (y1 < 0.055 || y0 > 0.08) continue
        const x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c])
        const z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2])
        for (let k = 0; k < path.x.length; k++) {
          const gap = Math.hypot(Math.max(x0 - path.x[k], 0, path.x[k] - x1), Math.max(z0 - path.z[k], 0, path.z[k] - z1))
          if (gap >= 0.035) continue
          // A slanting leaf only fills part of its box: measure to its edges.
          const near = [[a, b], [b, c], [c, a]].some(([m, n]) => {
            const ex = p[n] - p[m], ez = p[n + 2] - p[m + 2], l = ex * ex + ez * ez
            const t = l ? Math.min(1, Math.max(0, ((path.x[k] - p[m]) * ex + (path.z[k] - p[m + 2]) * ez) / l)) : 0
            return Math.hypot(p[m] + t * ex - path.x[k], p[m + 2] + t * ez - path.z[k]) < 0.035
          })
          assert.ok(!near, `blocked at ${path.x[k].toFixed(2)}, ${path.z[k].toFixed(2)}`)
        }
      }
    }
    // Both ends are out of sight from the start and most of the hall.
    for (const s of [0, path.length]) assert.ok(!inSight(onPath(path, s), start))
  }
}

// Sight goes through the two openings and nowhere else.
assert.ok(inSight({ x: 1, z: -6 }, start))
assert.ok(inSight({ x: -3.2, z: -3.9 }, look(0, -3.9, 0)))
assert.ok(!inSight({ x: -3.2, z: -2.95 }, look(-1.6, 0, 0)))
assert.ok(inSight({ x: 0, z: -12 }, start) && !inSight({ x: -1.7, z: -9.1 }, start))

// The beam meets the floor some way off, sooner when it is tipped down.
assert.ok(aimedAt({ x: 0, z: -7 }, start) > 0.98 && aimedAt({ x: 0, z: -1.5 }, start) < 0.8)
assert.ok(aimedAt({ x: 0, z: -1.5 }, { ...start, pitch: -0.7 }) > 0.99)

// Not before its time, not into a fight, and not behind their back.
{
  const o = makeRat(generator(3))
  for (let t = 0; t < RAT.first - 0.1; t += 0.05) stepRat(o, start, true, 0.05)
  assert.equal(o.mode, 'away')
  for (let t = 0; t < 5; t += 0.05) stepRat(o, start, false, 0.05)
  for (let t = 0; t < 5; t += 0.05) stepRat(o, look(0, 0, Math.PI), true, 0.05)
  assert.equal(o.mode, 'away')
  stepRat(o, start, true, 0.05)
  assert.equal(o.mode, 'forage')
}

// Caught in the light it goes still, squeals once and runs for cover.
for (let seed = 1; seed < 9; seed++) {
  const o = out(seed)
  const modes: string[] = []
  let cries = 0, top = 0, still = 0
  for (let t = 0; t < 30 && o.mode !== 'away'; t += 1 / 60) {
    if (stepRat(o, start, true, 1 / 60)) cries++
    if (modes[modes.length - 1] !== o.mode) modes.push(o.mode)
    top = Math.max(top, o.speed)
    if (o.mode === 'freeze' && o.speed === 0) still += 1 / 60
  }
  assert.deepEqual(modes, ['forage', 'freeze', 'bolt', 'away'])
  assert.equal(cries, 1)
  assert.ok(top > 2.7 && top <= RAT.bolt && still > 0.1, `${top} m/s, still for ${still}`)
  assert.ok(o.timer >= RAT.rest[0] && o.timer <= RAT.rest[1])
}

// A shot sends it running at once.
{
  const o = out(4)
  startleRat(o, start)
  assert.equal(o.mode, 'bolt')
}

// However somebody wanders, it never appears or vanishes in view, jumps,
// leaves its tail behind or stays out for good.
{
  const random = generator(91)
  let visits = 0
  for (let walk = 0; walk < 120; walk++) {
    const o = makeRat(generator(walk + 1)), dt = [1 / 120, 1 / 60, 1 / 25, 0.075][walk % 4]
    o.timer = 0
    let x = 3 * random() - 1.5, z = 4 - 9 * random(), yaw = random() - 0.5, aim = 0, gait = 0, spell = 0, age = 0
    for (let t = 0; t < 40; t += dt) {
      if ((spell -= dt) <= 0) {
        spell = 0.5 + 2 * random()
        aim = 2.4 * (random() - 0.5)
        gait = random() < 0.4 ? 0 : 3.6 * (random() - 0.35)
      }
      yaw += aim * dt
      x = Math.min(FOOTPRINT.x, Math.max(-FOOTPRINT.x, x - Math.sin(yaw) * gait * dt))
      z = Math.min(FOOTPRINT.near, Math.max(FOOTPRINT.far, z - Math.cos(yaw) * gait * dt))
      const from = look(x, z, yaw), was = { mode: o.mode, x: o.x, z: o.z, heading: o.heading }
      stepRat(o, from, true, dt)
      const here = o.mode !== 'away', before = was.mode !== 'away'
      if (here !== before) assert.ok(!inSight(o, from), `${here ? 'appeared' : 'vanished'} at ${o.x}, ${o.z}`)
      if (here && !before) visits++
      if (!here) { age = 0; continue }
      age += dt
      // Cornered, it can only wait for them to leave.
      if (inSight(onPath(o.path, 0), from) || inSight(onPath(o.path, o.path.length), from)) age = 0
      assert.ok(age < 25, `still out at ${o.x}, ${o.z}`)
      if (!before) continue
      assert.ok(Math.hypot(o.x - was.x, o.z - was.z) <= RAT.bolt * dt + 0.012, 'jumped')
      const turned = Math.abs(Math.atan2(Math.sin(o.heading - was.heading), Math.cos(o.heading - was.heading)))
      assert.ok(turned <= RAT.turn * dt + 1e-6)
      // Joined to the body, and no link stretched, however it whips round.
      assert.ok(Math.abs(Math.hypot(o.tail[0].x - o.x, o.tail[0].z - o.z) - 0.1) < 1e-6)
      for (let i = 1; i < o.tail.length; i++) {
        assert.ok(Math.abs(Math.hypot(o.tail[i].x - o.tail[i - 1].x, o.tail[i].z - o.tail[i - 1].z) - 0.024) < 1e-6)
      }
    }
  }
  assert.ok(visits > 60, `${visits} visits`)
}

// The body: whole, facing outwards, rat-sized and off the floor in every pose.
{
  const { index, color, position, normal } = ratMesh()
  assert.equal(color.length, position.length)
  assert.equal(Math.max(...index), position.length / 3 - 1)
  assert.ok(index.length / 3 < 600)
  const o = out(2)
  let ran = 0
  for (let t = 0; t < 12 && o.mode !== 'away'; t += 1 / 60) {
    stepRat(o, start, true, 1 / 60)
    poseRat(o, 0, position, normal)
    if (o.mode === 'bolt') ran++
    let low = Infinity, high = -Infinity, reach = 0
    for (let i = 0; i < position.length; i += 3) {
      assert.ok(Number.isFinite(position[i] + position[i + 1] + position[i + 2]))
      assert.ok(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-4)
      low = Math.min(low, position[i + 1])
      high = Math.max(high, position[i + 1])
      reach = Math.max(reach, Math.hypot(position[i] - o.x, position[i + 2] - o.z))
    }
    assert.ok(low > -0.006 && high > 0.06 && high < 0.13, `${low} to ${high}`)
    assert.ok(reach < 0.34, `${reach}`)
    let inside = 0
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => index[i + k] * 3)
      const u = [0, 1, 2].map(k => position[b + k] - position[a + k]), w = [0, 1, 2].map(k => position[c + k] - position[a + k])
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      if (n[0] * normal[a] + n[1] * normal[a + 1] + n[2] * normal[a + 2] >= 0) continue
      inside++
      assert.ok(i / 3 > 160, 'body inside out')
    }
    // A hock folds tightly enough to crease, a millimetre or two across.
    assert.ok(inside <= 24, `${inside} faces inside out`)
  }
  assert.ok(ran > 30)
}

// Frozen in the light, it has turned to face it and an eye catches it.
for (let seed = 1; seed < 7; seed++) {
  const o = out(seed)
  while (o.mode !== 'freeze' || o.timer > 0.1) stepRat(o, start, true, 1 / 60)
  const best = Math.max(...ratEyes(o, 0).map(({ at, way }) => {
    assert.ok(at[1] > 0.03 && at[1] < 0.08 && Math.hypot(at[0] - o.x, at[2] - o.z) < 0.1)
    const dx = -at[0], dz = -at[2]
    return (dx * way[0] + dz * way[1]) / Math.hypot(dx, dz)
  }))
  assert.ok(best > 0.4, `${best}`)
}

// Its sounds are short, clean and centred.
for (const make of [clawPatter, squeal]) {
  for (let seed = 1; seed < 5; seed++) {
    const d = make(48000, seed)
    assert.ok(d.length > 0.15 * 48000 && d.length < 0.4 * 48000)
    assert.ok(d.every(v => Math.abs(v) <= 0.5001))
    assert.ok(Math.abs(d.reduce((sum, v) => sum + v, 0) / d.length) < 0.01)
    assert.equal(d[d.length - 1], 0)
  }
}
