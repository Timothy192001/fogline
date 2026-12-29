import assert from 'node:assert/strict'
import { JAW, advanceGape, jawWeight, lipHeight, makeGape } from './deadSkin.ts'

// Points read from rb_zombie_2.glb. The lips are two rows that touch.
const LIP = 1.6151
const upper = [[0, 1.6151, 0.132, 0.5, 0.4033], [0.009, 1.6156, 0.131, 0.515, 0.4032], [0.017, 1.6157, 0.127, 0.53, 0.4044]]
const lower = [[0, 1.615, 0.131, 0.5, 0.4037], [0.009, 1.6152, 0.13, 0.515, 0.4039], [0.017, 1.6154, 0.126, 0.53, 0.4049]]
const weight = ([x, y, z, u, v]: number[]) => jawWeight(x, y, z, u, v, LIP)
const near = (a: number, b: number, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`)

{ // the lips part in the middle and stay joined at the corners
  near(weight(upper[0]), 0)
  near(weight(lower[0]), 1)
  const gaps = upper.map((p, i) => weight(lower[i]) - weight(p))
  assert.ok(gaps[0] > gaps[1] && gaps[1] > gaps[2] && gaps[2] > 0.3, `${gaps}`)
  const corner = [JAW.corner, 1.6147, 0.121, 0.54]
  near(weight([...corner, 0.4063]), weight([...corner, 0.4067]), 0.02)
  // and it is the same on both sides
  for (const p of [...upper, ...lower]) near(weight([-p[0], p[1], p[2], 1 - p[3], p[4]]), weight(p))
}

{ // the chin swings, the nose, ears, eyes and collar don't
  near(weight([0, 1.582, 0.131, 0.5, 0.466]), 1)
  near(weight([0, 1.651, 0.151, 0.5, 0.34]), 0)
  near(weight([0.075, 1.65, -0.005, 0.72, 0.36]), 0)
  near(weight([0.03, 1.686, 0.11, 0.263, 0.932]), 0)
  near(weight([0, 1.5, 0.07, 0.5, 0.6]), 0)
}

{ // each row of teeth stays with its own lip, and the tongue with the chin
  near(weight([0, 1.616, 0.128, 0.122, 0.812]), 0)
  near(weight([0, 1.6135, 0.127, 0.021, 0.812]), 1)
  near(weight([0, 1.612, 0.117, 0.042, 0.812]), 1)
  near(weight([0, 1.634, 0.076, 0.161, 0.874]), 0)
  // the linings meet the lips they are behind
  near(weight([0, 1.6155, 0.132, 0.049, 0.728]), 0)
  near(weight([0, 1.615, 0.131, 0.091, 0.727]), 1)
}

{ // any other head is left alone
  const flat = [upper[1], upper[0], lower[0]]
  const position = flat.flatMap(p => p.slice(0, 3)), uv = flat.flatMap(p => p.slice(3))
  near(lipHeight(position, uv)!, LIP)
  assert.equal(lipHeight(position, uv.map(v => v * 0.9)), null)
  assert.equal(lipHeight([], []), null)
}

function settle(now: Parameters<typeof advanceGape>[1], dt = 1 / 60, seconds = 3) {
  const gape = makeGape(), seen: number[] = []
  for (let t = 0; t < seconds; t += dt) {
    advanceGape(gape, now, dt)
    assert.ok(gape.open >= 0 && gape.open <= 1)
    if (t > seconds / 2) seen.push(gape.open)
  }
  return { low: Math.min(...seen), high: Math.max(...seen) }
}

{ // slack at a shamble, wide in a charge, snapping within reach, still in death
  const walk = settle({ alive: true, speed: 0.7, distance: 6 })
  const run = settle({ alive: true, speed: 3.5, distance: 4 })
  const bite = settle({ alive: true, speed: 0, distance: 0.9 })
  const dead = settle({ alive: false, speed: 0, distance: 0.9 })
  assert.ok(walk.low > 0.2 && walk.high < 0.5)
  assert.ok(run.low > 0.9)
  assert.ok(bite.high - bite.low > 0.4)
  assert.ok(dead.high - dead.low < 0.01)
}

{ // a slow or a paused frame never overshoots
  for (const dt of [0, 1 / 120, 0.075, 1]) {
    const gape = makeGape()
    advanceGape(gape, { alive: true, speed: 4, distance: 3 }, dt)
    assert.ok(gape.open >= 0.3 && gape.open <= 0.95)
  }
}

console.log('deadSkin ok')
