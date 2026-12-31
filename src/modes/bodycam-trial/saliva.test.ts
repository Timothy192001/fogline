import assert from 'node:assert/strict'
import { advanceGape, makeGape } from './deadSkin.ts'
import {
  RIBBON, SPIT, advanceStrand, dry, findLip, makeStrand, openLip, ribbon, thickness, type Lip, type Mouth, type Strand,
} from './saliva.ts'
import { generator } from './asylum.ts'

// Read from rb_zombie_2.glb.
const UPPER: Lip = { x: 0, y: 1.6151, z: 0.132, jaw: 0 }, LOWER: Lip = { x: 0, y: 1.615, z: 0.131, jaw: 1 }
const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const point = (s: Strand, node: number) => Array.from(s.at.slice(node * 3, node * 3 + 3))
const tip = (s: Strand) => point(s, SPIT.nodes - 1)

function mouth(gape: number, x = 0, alive = true): Mouth {
  const move = (p: number[]) => [p[0] + x, p[1], p[2]] as [number, number, number]
  return {
    upper: move(openLip(UPPER, gape)), lower: move(openLip(LOWER, gape)),
    chin: { at: move(openLip({ x: 0, y: 1.585, z: 0.087, jaw: 1 }, gape)), radius: 0.046 }, floor: 0, alive,
  }
}

/** Runs one strand against the real jaw, counting the time in each stage. */
function bite(s: Strand, dt: number, seconds: number, distance = 0.8, each?: (now: Mouth) => void) {
  const gape = makeGape(), time: Record<string, number> = {}
  let was = mouth(gape.open), breaks = 0, stage = s.stage
  for (let t = 0; t < seconds; t += dt) {
    const now = mouth(advanceGape(gape, { alive: true, speed: 0, distance }, dt))
    advanceStrand(s, was, now, dt)
    was = now
    time[s.stage] = (time[s.stage] ?? 0) + dt / seconds
    if (stage !== s.stage && (s.stage === 'recoil' || s.stage === 'fall')) breaks++
    stage = s.stage
    assert.ok(s.at.every(Number.isFinite) && s.velocity.every(Number.isFinite))
    each?.(now)
  }
  return { time, breaks }
}

{ // each strand hangs off the front of its own lip, not the teeth behind
  const at = [0, 1.615, 0.131, 0, 1.6151, 0.132, 0, 1.6135, 0.117, 0.02, 1.6154, 0.126, 0, 1.58, 0.14]
  const jaw = [1, 0, 1, 1, 1]
  assert.deepEqual(findLip(at, jaw, 1.6151, 0, true), { x: 0, y: 1.615, z: 0.131, jaw: 1 })
  assert.equal(findLip(at, jaw, 1.6151, 0, false)!.jaw, 0)
  assert.equal(findLip(at, jaw, 1.6151, 0.02, true)!.x, 0.02)
  assert.equal(findLip([], [], 1.6151, 0, true), null)
}

{ // the lower lip drops and swings back with the chin. The upper one stays
  assert.ok(gap(openLip(LOWER, 0), [0, LOWER.y, LOWER.z]) < 1e-9)
  assert.ok(gap(openLip(UPPER, 1), [0, UPPER.y, UPPER.z]) < 1e-9)
  const wide = openLip(LOWER, 1)
  assert.ok(wide[1] < LOWER.y - 0.05 && wide[2] < LOWER.z)
}

for (const dt of [1 / 144, 1 / 60, 1 / 24]) { // snapping jaws make and break strings, at any frame rate
  let shown = 0, breaks = 0
  for (let seed = 1; seed <= 6; seed++) {
    const run = bite(makeStrand('string', generator(seed)), dt, 20)
    shown += (run.time.string ?? 0) / 6
    breaks += run.breaks / 6
  }
  assert.ok(shown > 0.25 && shown < 0.95, `strings up ${shown} of the time at ${dt}`)
  assert.ok(breaks > 3 && breaks < 40, `${breaks} snaps in 20 s at ${dt}`)
}

{ // a string stays tied to both lips while it holds
  const s = makeStrand('string', generator(3))
  bite(s, 1 / 60, 10, 0.8, now => {
    if (s.stage !== 'string') return
    assert.ok(gap(point(s, 0), now.upper) < 1e-6 && gap(tip(s), now.lower) < 1e-6)
    assert.ok(gap(now.upper, now.lower) <= SPIT.snap[1])
  })
}

{ // drool gathers off the lower lip, lets go, and starts again
  const s = makeStrand('drool', generator(8))
  let longest = 0
  const { time, breaks } = bite(s, 1 / 60, 30, 3, now => {
    if (s.stage !== 'hang') return
    assert.ok(gap(point(s, 0), now.lower) < 1e-6)
    longest = Math.max(longest, s.length)
    let drawn = 0
    for (let i = 1; i < SPIT.nodes; i++) {
      drawn += gap(point(s, i - 1), point(s, i))
      // It lies over the chin, never through it.
      assert.ok(gap(point(s, i), now.chin.at) > now.chin.radius * 0.9)
    }
    assert.ok(drawn < s.length * 1.35 + 0.004, `${drawn} m drawn from ${s.length}`)
  })
  assert.ok(breaks >= 4 && time.hang > 0.4, `${breaks} drops, hanging ${time.hang}`)
  assert.ok(longest > SPIT.hang[0] && longest <= SPIT.hang[1] + 0.01)
}

{ // a head thrown aside leaves the tip behind, and a hard one shakes it off
  const pull = (speed: number) => {
    const s = makeStrand('drool', () => 0.5)
    let was = mouth(0.4)
    s.wait = 0
    for (let i = 0; i < 400 && s.length < 0.07; i++) advanceStrand(s, was, was, 1 / 60)
    assert.equal(s.stage, 'hang')
    let lag = 0
    for (let i = 1; i <= 8; i++) {
      const now = mouth(0.4, i * speed / 60)
      advanceStrand(s, was, now, 1 / 60)
      was = now
      if (s.stage === 'hang') lag = Math.max(lag, now.lower[0] - tip(s)[0])
    }
    return { lag, stage: s.stage }
  }
  assert.ok(pull(0.6).lag > 0.02 && pull(0.6).stage === 'hang')
  assert.equal(pull(4).stage, 'fall')
}

{ // once loose it falls to the floor and is gone
  const s = makeStrand('drool', () => 0.5), still = mouth(0.4)
  s.wait = 0
  let t = 0, low = Infinity
  while (s.stage !== 'fall' && t < 20) { advanceStrand(s, still, still, 1 / 60); t += 1 / 60 }
  const from = tip(s)[1]
  t = 0
  while (s.stage === 'fall' && t < 5) { advanceStrand(s, still, still, 1 / 60); t += 1 / 60; low = Math.min(low, ...s.at.filter((_, i) => i % 3 === 1)) }
  assert.equal(s.stage, 'dry')
  assert.ok(Math.abs(t - Math.sqrt(2 * from / 9.8)) < 0.4, `${t} s from ${from} m`)
  assert.ok(low >= 0)
}

{ // the dead make no more, and a still frame changes nothing
  for (const kind of ['string', 'drool'] as const) {
    const s = makeStrand(kind, generator(5)), dead = mouth(0, 0, false)
    for (let i = 0; i < 300; i++) advanceStrand(s, dead, dead, 1 / 60)
    assert.equal(s.stage, 'dry')
    const at = s.at.slice()
    advanceStrand(s, dead, mouth(1), 0)
    assert.deepEqual(s.at, at)
  }
}

{ // the ribbon faces the lens, never thinner than a pixel, and fades with distance
  const s = makeStrand('drool', () => 0.5), still = mouth(0.4)
  s.wait = 0
  while (s.length < 0.08) advanceStrand(s, still, still, 1 / 60)
  const draw = (away: number, pixel: number, bloody = true, strand = s) => {
    const out = { position: new Float32Array(RIBBON * 6), normal: new Float32Array(RIBBON * 6), color: new Float32Array(RIBBON * 8) }
    ribbon(strand, [0, 1.6, 0.13 + away], pixel, bloody, out, RIBBON)
    assert.ok(out.position.slice(0, RIBBON * 3).every(v => v === 0)) // the strand before it is left alone
    assert.ok(out.position.every(Number.isFinite) && out.normal.every(Number.isFinite))
    const width = (row: number) => {
      const i = (RIBBON + row * 2) * 3
      return Math.hypot(...[0, 1, 2].map(k => out.position[i + k] - out.position[i + 3 + k]))
    }
    const i = (RIBBON + 8) * 3
    assert.ok(out.normal[i + 2] > 0.3 && out.normal[i + 5] > 0.3)
    assert.ok(out.normal[i] * out.normal[i + 3] < 0) // rounded like a thread
    return { width, alpha: out.color[(RIBBON + 8) * 4 + 3], rgb: out.color.slice((RIBBON + 8) * 4, (RIBBON + 8) * 4 + 3) }
  }
  const close = draw(0.6, 0.001), coarse = draw(0.6, 0.01), far = draw(3, 0.001), gone = draw(4, 0.001)
  assert.ok(Math.abs(close.width(4) - 2 * thickness(s, 4)) < 1e-5)
  assert.ok(close.width(SPIT.nodes - 1) > 2 * close.width(4)) // a bead at the tip
  assert.equal(close.width(SPIT.nodes), 0)
  assert.ok(coarse.width(4) >= 0.0065 && coarse.alpha < close.alpha)
  assert.ok(close.alpha > far.alpha && far.alpha > 0 && gone.alpha === 0)
  s.blood = 0.9
  // Gore off keeps the spit and loses the blood.
  const red = ([r, g]: Float32Array) => r / g
  assert.ok(red(draw(0.6, 0.001).rgb) > 1.5 && red(draw(0.6, 0.001, false).rgb) < 1.1)
  dry(s)
  assert.equal(draw(0.6, 0.001).alpha, 0)
}
