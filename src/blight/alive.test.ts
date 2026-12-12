import assert from 'node:assert/strict'
import { ALIVE, HandLife, noise1, trembleLevel, Wind, FINGER_NAMES } from './alive.ts'

// noise stays in range and is deterministic
for (let x = 0; x < 50; x += 0.37) {
  const v = noise1(x, 3)
  assert.ok(v >= -1 && v <= 1)
  assert.equal(v, noise1(x, 3))
}

// tremble: none when fresh, full at zero, starts below the thresholds
assert.equal(trembleLevel(1, 1), 0)
assert.equal(trembleLevel(0, 1), 1)
assert.equal(trembleLevel(1, 0), 1)
assert.equal(trembleLevel(ALIVE.trembleStamina, 1), 0)
assert.ok(trembleLevel(ALIVE.trembleStamina / 2, 1) > 0.4)

// a fresh player: breath moves the hold a few mm, the fingers squeeze now and then, no shake
const run = (stamina: number, health: number, secs = 30) => {
  const h = new HandLife(5)
  let maxMove = 0, maxCurl = 0, minCurl = 0, squeezes = 0, thumbs = new Set<number>(), tremble = 0
  let prev = 0
  for (let t = 0; t < secs; t += 1 / 60) {
    const f = h.update(1 / 60, stamina, health)
    maxMove = Math.max(maxMove, Math.hypot(...f.move))
    for (const s of ['l', 'r'] as const) for (const k of FINGER_NAMES) { maxCurl = Math.max(maxCurl, f.curl[s][k]); minCurl = Math.min(minCurl, f.curl[s][k]) }
    if (f.curl.r.index > ALIVE.squeeze * 0.8 && prev <= ALIVE.squeeze * 0.8) squeezes++
    prev = f.curl.r.index
    thumbs.add(Math.round(f.curl.r.thumb * 1000))
    tremble = Math.max(tremble, f.tremble)
  }
  return { maxMove, maxCurl, minCurl, squeezes, thumbs: thumbs.size, tremble }
}
const fresh = run(1, 1)
assert.ok(fresh.maxMove > 0.002 && fresh.maxMove < 0.006, `breath ${fresh.maxMove}`)
assert.ok(fresh.squeezes >= 3, `squeezes ${fresh.squeezes}`)
assert.ok(fresh.maxCurl < 0.1 && fresh.minCurl > -0.05, `curl ${fresh.minCurl}..${fresh.maxCurl}`)
assert.ok(fresh.thumbs > 10, 'the thumb moves')
assert.equal(fresh.tremble, 0)

// winded and hurt: bigger breath and a shake, still small
const spent = run(0.05, 0.2)
assert.ok(spent.maxMove > fresh.maxMove * 1.5 && spent.maxMove < 0.015, `spent ${spent.maxMove}`)
assert.ok(spent.tremble > 0.8)

// stand-in stamina
const w = new Wind()
for (let i = 0; i < 60; i++) w.update(0.1, true, true)
assert.equal(w.value, 0)
for (let i = 0; i < 200; i++) w.update(0.1, false, false)
assert.equal(w.value, 1)

console.log('alive tests passed')
