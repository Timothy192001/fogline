import assert from 'node:assert/strict'
import { FOOTPRINT, buildAsylum } from './asylum.ts'
import { HALL, LANE, ZOMBIE, advance, makeZombie, place, strike, type Viewer, type Zombie } from './zombieBrain.ts'
import { ROUTES, clearLine, concealed, entrance } from './zombieDoors.ts'

const view = (x: number, z: number, yaw = 0): Viewer => ({ x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw) })
const enter = (seed: number, route: typeof ROUTES[number]) => {
  const o = makeZombie(seed)
  place(o, route[0].x, route[0].z, 0, 'shamble', [...route])
  return o
}

// Against the hall as it is drawn: every triangle up to head height, but for litter.
const faces: number[][][] = []
for (const [name, s] of buildAsylum()) {
  if (name === 'floor' || name === 'ceiling' || name === 'paper') continue
  for (let i = 0; i < s.index.length; i += 3) {
    const t = [0, 1, 2].map(k => s.position.slice(s.index[i + k] * 3, s.index[i + k] * 3 + 3))
    if (Math.max(...t.map(p => p[1])) > 0.12 && Math.min(...t.map(p => p[1])) < 1.9) faces.push(t)
  }
}
const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i])
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function blocked(a: number[], b: number[]) {
  const way = sub(b, a)
  return faces.some(([p, q, r]) => {
    const e = sub(q, p), f = sub(r, p), n = cross(way, f), det = dot(e, n)
    if (Math.abs(det) < 1e-12) return false
    const s = sub(a, p), u = dot(s, n) / det, m = cross(s, e), w = dot(way, m) / det, t = dot(f, m) / det
    return u >= 0 && w >= 0 && u + w <= 1 && t > 0 && t < 1
  })
}

// Wherever a spot counts as concealed, the real walls hide head, hips, shins and elbows.
let hidden = 0
for (const [start] of ROUTES) {
  for (let x = -FOOTPRINT.x; x <= FOOTPRINT.x; x += 0.56) {
    for (let z = FOOTPRINT.far; z <= FOOTPRINT.near; z += 1.14) {
      if (!concealed(start, { x, z })) continue
      hidden++
      for (const [dx, y, dz] of [[0, 1.7, 0], [0.3, 1, 0], [-0.3, 1, 0], [0, 1, 0.3], [0, 1, -0.3], [0, 0.3, 0]]) {
        assert.ok(blocked([x, 1.46, z], [start.x + dx, y, start.z + dz]), `seen from ${x}, ${z}`)
      }
    }
  }
}
assert.ok(hidden > 80, `${hidden} hidden views`)

// The whole lane is clear of the drawn doors, beds and jambs, with room for a body.
for (const route of ROUTES) {
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], length = Math.hypot(b.x - a.x, b.z - a.z)
    const nx = (b.z - a.z) / length, nz = -(b.x - a.x) / length
    for (const side of [-0.2 - LANE, 0, 0.2 + LANE]) {
      for (const y of [0.4, 0.9, 1.5]) {
        assert.ok(!blocked([a.x + side * nx, y, a.z + side * nz], [b.x + side * nx, y, b.z + side * nz]), `leg ${i} at ${side}, ${y}`)
      }
    }
  }
}

// It walks in without a jump, at any frame rate, and then hunts as before.
const player = view(0.6, 1)
for (const route of ROUTES) {
  for (const dt of [1 / 144, 1 / 30, 0.075]) {
    for (let seed = 1; seed <= 30; seed++) {
      const o = enter(seed, route)
      let inside = -1, reached = false
      for (let t = 0; t < 60; t += dt) {
        const { x, z } = o
        advance(o, player, [], dt)
        assert.ok(Math.hypot(o.x - x, o.z - z) < 5 * dt + 1e-6, `jumped at ${o.x}, ${o.z}`)
        if (inside < 0 && !o.route) inside = t
        if (!o.route) assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far)
        reached ||= o.mode === 'claw'
      }
      assert.ok(inside > 0.5 && inside < 25, `${inside} s to come in`)
      assert.ok(reached)
    }
  }
}

// Shot in the doorway it staggers inside the lane, and a dead one stays where it fell.
{
  const o = enter(4, ROUTES[0])
  while (o.z < -8.3) advance(o, player, [], 1 / 60)
  strike(o, 'torso', 1, 0)
  for (let i = 0; i < 20; i++) advance(o, player, [], 1 / 60)
  assert.ok(o.route && Math.abs(o.x + 0.32) < 0.25)
  strike(o, 'head', 0, -1)
  const { x, z } = o
  for (let i = 0; i < 60; i++) advance(o, player, [], 1 / 60)
  assert.deepEqual([o.x, o.z], [x, z])
  place(o, 0, -6, 0, 'shamble')
  assert.equal(o.route, undefined)
}

// A player in the doorway is clawed, not walked through.
{
  const o = enter(8, ROUTES[0]), close = view(-0.3, FOOTPRINT.far)
  for (let i = 0; i < 1800; i++) advance(o, close, [], 1 / 60)
  assert.equal(o.mode, 'claw')
  assert.ok(Math.hypot(o.x - close.x, o.z - close.z) > 0.55)
}

// Never in view, never on top of the player, never two in one spot.
assert.equal(clearLine({ x: 0, z: 0 }, { x: -0.3, z: -9 }), true)
assert.equal(clearLine({ x: 0, z: 0 }, { x: 1.6, z: -9.1 }), false)
assert.equal(clearLine({ x: 1.5, z: -3.9 }, { x: -2.6, z: -3.9 }), true)
for (let z = FOOTPRINT.far; z <= FOOTPRINT.near; z += 0.3) {
  for (let x = -FOOTPRINT.x; x <= FOOTPRINT.x; x += 0.28) {
    for (const pick of [0, 0.99]) {
      const route = entrance(view(x, z), [], () => pick)
      if (!route) continue
      assert.ok(concealed(route[0], { x, z }) && Math.hypot(route[0].x - x, route[0].z - z) >= ZOMBIE.spawnRange)
    }
  }
}
const busy: Zombie[] = ROUTES.map((r, i) => enter(i, r))
assert.ok(entrance(player, [], () => 0))
assert.equal(entrance(player, busy, () => 0), null)
assert.notEqual(entrance(player, [], () => 0), ROUTES[0]) // a copy, since it is used up on the way

console.log('bodycam trial zombie doorway tests passed')
