import assert from 'node:assert/strict'
import { HALL, buildAsylum, generator } from './asylum.ts'
import { STEAM, Steam, glowAt, pressure, puffOpacity, puffRadius, steamHiss, type Glow, type Mover } from './steam.ts'

// The joint is on a pipe that is really there, clear of the plaster.
{
  const { position } = buildAsylum().get('iron')!
  const { x, y, z } = STEAM.leak
  let before = false, after = false
  for (let i = 0; i < position.length; i += 3) {
    if (Math.hypot(position[i] - x, position[i + 1] - y) > 0.06) continue
    before ||= position[i + 2] < z
    after ||= position[i + 2] > z
  }
  assert.ok(before && after, 'a pipe runs past the leak')
  assert.ok(x < HALL.wall && STEAM.jet.x < 0, 'it blows into the hall')
}

// Shut, sudden, then dying away to nothing.
assert.equal(pressure(-0.1), 0)
assert.equal(pressure(0), 0)
assert.ok(pressure(0.15) > 0.8)
assert.ok(pressure(3) < 0.1)
assert.equal(pressure(STEAM.burst), 0)
for (let t = 0; t < STEAM.burst; t += 0.01) assert.ok(pressure(t) >= 0 && pressure(t) <= 1)

const play = (fps: number, seconds: number, movers: Mover[] = [], share = 1, each?: (s: Steam, t: number) => void) => {
  const steam = new Steam(generator(5), share), bursts: number[] = []
  for (let i = 1; i <= Math.round(seconds * fps); i++) {
    if (steam.update(1 / fps, movers)) bursts.push(i / fps)
    each?.(steam, i / fps)
  }
  return { steam, bursts }
}

// Bursts come one at a time, with quiet between, at any frame rate. Nothing
// ever leaves the hall, and there is always room for every puff.
const limit = Math.ceil(STEAM.rate * STEAM.life * 1.25)
for (const fps of [13.4, 30, 60, 144]) {
  const { bursts } = play(fps, 90, [], 1, ({ puffs }) => {
    assert.ok(puffs.length <= limit)
    for (const p of puffs) {
      assert.ok(Math.abs(p.x) < HALL.wall && p.y > 0 && p.y < HALL.height && p.z > HALL.far && p.z < HALL.near)
      assert.ok(puffOpacity(p) >= 0 && puffOpacity(p) <= 1 && puffRadius(p) <= STEAM.radius[1])
    }
  })
  assert.ok(Math.abs(bursts[0] - STEAM.first) < 0.1)
  assert.ok(bursts.length >= 4)
  bursts.slice(1).forEach((t, i) => {
    const gap = t - bursts[i] - STEAM.burst
    assert.ok(gap > STEAM.quiet[0] - 0.1 && gap < STEAM.quiet[1] + 0.2, `${gap} s of quiet`)
  })
}

// The same cloud on a slow phone as on a fast screen.
const weigh = (fps: number, movers: Mover[] = [], share = 1) => {
  const { puffs } = play(fps, STEAM.first + 2, movers, share).steam
  const total = puffs.reduce((n, p) => n + puffOpacity(p), 0)
  const middle = (k: 'x' | 'y' | 'z') => puffs.reduce((n, p) => n + p[k] * puffOpacity(p), 0) / total
  return { total, count: puffs.length, x: middle('x'), y: middle('y'), z: middle('z') }
}
const fast = weigh(144), slow = weigh(15)
assert.ok(Math.abs(fast.total - slow.total) < 0.15 * fast.total)
for (const k of ['x', 'y', 'z'] as const) assert.ok(Math.abs(fast[k] - slow[k]) < 0.15, `${k}: ${fast[k]} ${slow[k]}`)
// It reaches out from the wall and down to where the beam is.
assert.ok(fast.x < 1.5 && fast.y < 2.4)
// Half the puffs on Low still make most of the cloud.
const low = weigh(60, [], 0.5)
assert.ok(low.count < 0.6 * fast.count && low.total > 0.6 * fast.total)

// Somebody running through takes steam with them. Standing in it does not.
const at = { x: 1, z: STEAM.leak.z }
const still = weigh(60)
assert.ok(weigh(60, [{ ...at, vx: 0, vz: 3.5 }]).z > still.z + 0.1)
assert.equal(weigh(60, [{ ...at, vx: 0, vz: 0 }]).z, still.z)

// A paused game holds it still.
{
  const { steam } = play(60, 5)
  const before = JSON.stringify(steam.puffs)
  assert.equal(steam.update(0, []), false)
  assert.equal(JSON.stringify(steam.puffs), before)
}

// Lamps fall off and point the way the renderer's do.
{
  const shine = (g: Partial<Glow>, x: number, y = 0, z = 0) => {
    const into: [number, number, number] = [0, 0, 0]
    glowAt(into, x, y, z, { x: 0, y: 0, z: 0, r: 4, g: 2, b: 1, range: 0, decay: 2, ...g })
    return into
  }
  assert.deepEqual(shine({}, 2), [1, 0.5, 0.25])
  assert.equal(shine({ range: 2 }, 2)[0], 0)
  const cone = { x: 1, y: 0, z: 0, outer: Math.cos(0.4), inner: Math.cos(0.1) }
  assert.equal(shine({ cone }, 2)[0], 1)
  assert.equal(shine({ cone }, 0, 2)[0], 0)
  assert.equal(shine({ cone }, -2)[0], 0)
  assert.ok(shine({}, 0).every(Number.isFinite))
}

// Heard for as long as it is seen, without clipping or a click at either end.
for (const rate of [24000, 48000]) {
  const hiss = steamHiss(rate, 31)
  assert.equal(hiss.length, Math.floor(rate * STEAM.burst))
  let peak = 0
  for (const v of hiss) peak = Math.max(peak, Math.abs(v))
  assert.ok(peak > 0.3 && peak < 1, `peak ${peak}`)
  assert.ok(Math.abs(hiss[0]) < 0.01 && Math.abs(hiss[hiss.length - 1]) < 0.01)
}
