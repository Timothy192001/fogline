import assert from 'node:assert/strict'
import { DOORS, HALL, buildAsylum, generator } from './asylum.ts'
import { AIM, SOURCE, STORM, Storm, WINDOW, glow, makeStrike, thunder, thunderclap } from './storm.ts'

// A strike: full strength once, and never more than three flashes a second.
for (let seed = 1; seed < 200; seed++) {
  const strike = makeStrike(generator(seed))
  assert.equal(strike.strokes[0].at, 0)
  assert.ok(strike.strokes.length <= 3 && strike.strokes.every(s => s.peak > 0.25 && s.peak <= 1))
  for (let i = 1; i < strike.strokes.length; i++) {
    assert.ok(strike.strokes[i].at - strike.strokes[i - 1].at >= STORM.spread[0] - 1e-9)
  }
  assert.ok(strike.distance >= STORM.distance[0] && strike.distance <= STORM.distance[1])
  // Every stroke shows at its full strength, however slow the frame it falls in.
  for (const dt of [1 / 144, 1 / 60, 0.075]) {
    let most = 0
    for (let t = 0; t < 2; t += dt) most = Math.max(most, glow(strike, t, t + dt, false))
    assert.ok(Math.abs(most - Math.max(...strike.strokes.map(s => s.peak))) < 1e-9)
  }
  assert.equal(glow(strike, 2, 2.016, false), 0) // right out, so the shadow map can rest
}

// Reduced motion gets one dim swell: no step, and a single peak.
{
  const strike = makeStrike(generator(5)), levels: number[] = []
  for (let t = 0; t < 2; t += 1 / 60) levels.push(glow(strike, t, t + 1 / 60, true))
  let turns = 0
  for (let i = 1; i < levels.length; i++) {
    assert.ok(Math.abs(levels[i] - levels[i - 1]) < 0.02)
    if (i > 1 && levels[i] < levels[i - 1] && levels[i - 1] >= levels[i - 2]) turns++
  }
  assert.equal(turns, 1)
  assert.ok(Math.max(...levels) <= STORM.swellPeak && levels.at(-1) === 0)
}

// The storm: on time, far apart, one clap each, always after the light.
for (const reduced of [false, true]) {
  const storm = new Storm(generator(9), reduced), dt = 1 / 60
  const strikes: number[] = [], claps: number[] = []
  let dark = 9
  for (let t = dt; t < 400; t += dt) {
    const { level, thunder: clap } = storm.advance(dt)
    assert.ok(level >= 0 && level <= 1)
    if (level > 0 && dark > 2) strikes.push(t)
    dark = level > 0 ? 0 : dark + dt
    if (clap) claps.push(t)
  }
  assert.ok(Math.abs(strikes[0] - STORM.first) < 0.1, `first at ${strikes[0]}`)
  assert.ok(strikes.length >= 7)
  for (let i = 1; i < strikes.length; i++) {
    const gap = strikes[i] - strikes[i - 1]
    assert.ok(gap > STORM.gap[0] - 0.1 && gap < STORM.gap[1] + 0.1)
  }
  claps.forEach((at, i) => {
    const late = at - strikes[i]
    assert.ok(late > STORM.distance[0] / STORM.sound - 0.1 && late < STORM.distance[1] / STORM.sound + 0.1)
  })
  assert.ok(strikes.length - claps.length <= 1)
}
// A paused frame neither ages a strike nor repeats its thunder.
{
  const storm = new Storm(generator(2))
  while (!storm.advance(1 / 60).level) { /* wait for it */ }
  const held = storm.advance(0)
  assert.ok(held.level > 0 && !held.thunder)
  assert.equal(storm.advance(0).level, held.level)
}

// The glow fits the panes of the shut doors: on the glass, short of the bars.
{
  const at = (surface: 'glass' | 'wood') => {
    const { position } = buildAsylum().get(surface)!, found: number[][] = []
    for (let i = 0; i < position.length; i += 3) {
      const [x, y, z] = position.slice(i, i + 3)
      if (Math.abs(x) < 0.8 && Math.abs(z - HALL.end) < 0.08 && y > 1.4 && y < 2.63) found.push([x, y, z])
    }
    return found
  }
  const glass = at('glass'), xs = glass.map(p => Math.abs(p[0])), ys = glass.map(p => p[1])
  assert.ok(glass.length > 0)
  assert.ok(Math.abs(Math.min(...xs) - (WINDOW.x - WINDOW.width / 2)) < 0.01)
  assert.ok(Math.abs(Math.max(...xs) - (WINDOW.x + WINDOW.width / 2)) < 0.01)
  assert.ok(Math.abs(Math.min(...ys) - (WINDOW.y - WINDOW.height / 2)) < 0.02)
  assert.ok(Math.abs(Math.max(...ys) - (WINDOW.y + WINDOW.height / 2)) < 0.02)
  assert.ok(WINDOW.z > Math.max(...glass.map(p => p[2])))
  assert.ok(WINDOW.z < Math.max(...at('wood').map(p => p[2])))
}

// The light starts inside the shut doors, and its cone covers the open pair
// and leaves the corners of the hall alone.
assert.ok(SOURCE.z > WINDOW.z && SOURCE.z < Math.min(...DOORS.map(d => d.at)))
{
  const aim = Math.atan2(AIM.y - SOURCE.y, AIM.z - SOURCE.z)
  const off = (x: number, y: number) => {
    const dy = y - SOURCE.y, dz = HALL.far - SOURCE.z
    return Math.acos((dy * Math.sin(aim) + dz * Math.cos(aim)) / Math.hypot(x, dy, dz))
  }
  for (const y of [0.02, 2.7]) assert.ok(off(0.86, y) < STORM.angle * (1 - STORM.penumbra), `doorway at ${y}: ${off(0.86, y)}`)
  for (let y = 0; y <= HALL.height; y += 0.1) assert.ok(off(HALL.wall, y) > STORM.angle, `corner at ${y}: ${off(HALL.wall, y)}`)
  assert.ok(STORM.range > HALL.near - SOURCE.z)
}

// Further off is quieter and lower.
assert.ok(thunderclap(STORM.distance[0]).volume > thunderclap(STORM.distance[1]).volume)
assert.ok(thunderclap(STORM.distance[0]).rate > thunderclap(STORM.distance[1]).rate)
assert.ok(thunderclap(STORM.distance[1]).volume > 0.2)

// The sound: finite, repeatable, varied, unclipped, silent at the end, and it
// rolls: still going well after the first clap, then clearly dying away.
const energy = (d: Float32Array, from = 0, to = d.length) => d.subarray(from, to).reduce((sum, v) => sum + v * v, 0)
for (const rate of [44100, 48000]) {
  const a = thunder(rate, 3), s = (t: number) => Math.floor(rate * t)
  assert.ok(a.every(v => Number.isFinite(v) && Math.abs(v) <= 0.9001))
  assert.ok(Math.abs(a[a.length - 1]) < 1e-3)
  assert.deepEqual(thunder(rate, 3), a)
  for (const seed of [31, 48]) { // the two the game plays
    const d = thunder(rate, seed), all = energy(d)
    assert.ok(energy(d, s(1)) > 0.1 * all, 'rolls')
    assert.ok(energy(d, s(4)) < 0.1 * all, 'dies away')
  }
}
