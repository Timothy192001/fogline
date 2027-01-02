import assert from 'node:assert/strict'
import { BUZZ, FLIES, Swarm, drawnLength, fright, streak, wingbeats, type Point } from './flies.ts'

const chest = { x: 0.4, y: 1.25, z: -3 }
const from = (s: Swarm, p: Point) => s.flies.map(f => Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z))
const mean = (d: number[]) => d.reduce((a, b) => a + b, 0) / d.length
const top = (d: number[]) => Math.max(...d)

function settled(seed = 1, fps = 60, gentle = false) {
  const s = new Swarm(seed, FLIES.count, gentle)
  for (let i = 0; i < 2 * fps; i++) s.advance(1 / fps, chest, 0)
  return s
}

// Already round the zombie on the first frame it is seen.
{
  const s = new Swarm(7, FLIES.count)
  s.advance(0, chest, 0)
  assert.ok(top(from(s, chest)) < FLIES.roam + 0.1)
  assert.ok(new Set(s.flies.map(f => f.x)).size === FLIES.count, 'not in one spot')
}

// They stay close and keep moving, at any frame rate.
for (const fps of [13, 30, 60, 144]) {
  const s = settled(3, fps)
  let away = 0, speed = 0, n = 0
  for (let i = 0; i < 20 * fps; i++) {
    s.advance(1 / fps, chest, 0)
    away = Math.max(away, top(from(s, chest)))
    for (const f of s.flies) { speed += Math.hypot(f.vx, f.vy, f.vz); n++ }
  }
  assert.ok(away < 0.85, `${fps} fps strayed ${away}`)
  assert.ok(speed / n > 0.5 && speed / n < 1.2, `${fps} fps flew at ${speed / n}`)
}

// A shot clears them off the body at once, and they are back soon after.
{
  const s = settled(), before = mean(from(s, chest))
  s.startle(1)
  let widest = 0
  for (let i = 0; i < 30; i++) {
    s.advance(1 / 60, chest, 0)
    widest = Math.max(widest, mean(from(s, chest)))
  }
  assert.ok(widest > 1.6 * before, `${before} to ${widest}`)
  assert.ok(widest < 2, 'but not down the hall')
  for (let i = 0; i < 180; i++) s.advance(1 / 60, chest, 0)
  assert.ok(s.fright < 0.01 && top(from(s, chest)) < 0.85)
  // A lesser fright does not calm a greater one, and nothing frightens an empty hall.
  s.startle(1); s.startle(0.2)
  assert.equal(s.fright, 1)
  const unseen = new Swarm(2, 3)
  unseen.startle(1)
  assert.equal(unseen.fright, 0)
}
assert.ok(fright(0) === 1 && fright(1.5) === 1 && fright(FLIES.earshot) === 0 && fright(20) === 0)
assert.ok(fright(4) > fright(6))

// A charge leaves them trailing behind, never lost and never dragged along rigidly.
{
  const s = settled(5), host = { ...chest }
  let behind = 0
  for (let i = 0; i < 90; i++) {
    host.z += 3.7 / 60
    s.advance(1 / 60, host, 0)
    behind = mean(s.flies.map(f => host.z - f.z))
    assert.ok(top(from(s, host)) < 3)
  }
  assert.ok(behind > 0.3, `trailing by ${behind}`)
}

// Over a body on the floor they stay above the tiles.
{
  const s = settled(9), body = { x: 0.4, y: 0.16, z: -3 }
  s.startle(1)
  for (let i = 0; i < 600; i++) {
    s.advance(1 / 60, body, 0)
    for (const f of s.flies) assert.ok(f.y >= 0.02)
  }
  assert.ok(top(from(s, body)) < 0.95)
}

// The next zombie walks in with its own, not with a line of them across the hall.
{
  const s = settled(), next = { x: -0.5, y: 1.25, z: 4 }
  s.startle(1)
  s.advance(1 / 60, next, 0)
  assert.ok(top(from(s, next)) < FLIES.roam + 0.1 && s.fright < 0.01)
}

// Reduced motion: slower, and no bursts.
{
  const s = settled(4, 60, true)
  s.startle(1)
  assert.equal(s.fright, 0)
  let fastest = 0
  for (let i = 0; i < 300; i++) {
    s.advance(1 / 60, chest, 0)
    fastest = Math.max(fastest, ...s.flies.map(f => Math.hypot(f.vx, f.vy, f.vz)))
  }
  assert.ok(fastest <= 0.55 * FLIES.cruise + 1e-6)
}

// Drawn at its own size when still, longer and thinner at speed.
assert.deepEqual(streak(0, 1 / 48), { long: 1, thin: 1 })
{
  const fast = streak(FLIES.startled, 1 / 48)
  assert.ok(fast.long > 2 && fast.long <= 2.4 && fast.thin < 0.75)
}
// True to size up close, a few pixels further off, and gone before it fills the lens.
{
  const full = 2 * Math.tan(47.5 * Math.PI / 180) / 1080, phone = 3 * full
  assert.equal(drawnLength(0.1, full), 0)
  assert.ok(drawnLength(0.3, full) > 0 && drawnLength(0.3, full) < FLIES.length)
  for (const pixel of [full, phone]) {
    assert.equal(drawnLength(0.5, pixel), FLIES.length)
    assert.ok(drawnLength(30, pixel) <= 2.2 * FLIES.length)
  }
  assert.ok(drawnLength(2, phone) / (2 * phone) > 2.5)
}

// The buzz loops without a click, and is pitched where a fly's wings are.
for (const sr of [44100, 48000]) {
  const d = wingbeats(sr, 71)
  assert.equal(d.length, sr * BUZZ.loop)
  assert.ok(d.every(v => Math.abs(v) <= 0.801))
  let step = 0
  for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
  assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step)
}
console.log('bodycam flies: ok')
