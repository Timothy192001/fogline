import assert from 'node:assert/strict'
import { MASS, crowdSize, menHit, rayBody, crowdHead, stridePhase, nextLine, manX } from './mass.ts'

assert.equal(crowdSize(1), 3200)
assert.ok(crowdSize(5) >= 6000 && crowdSize(100) === MASS.wave.max)
assert.ok(menHit(0) > menHit(60) && menHit(60) > 0 && menHit(500) === 0)
// a level shot through a body 20 m out, over it, and beside it
assert.ok(Math.abs(rayBody(0, 1.2, 0, 0, 0, -1, 0, 0, -20, 100) - 20) < 1e-9)
assert.equal(rayBody(0, 3, 0, 0, 0, -1, 0, 0, -20, 100), -1)
assert.equal(rayBody(0, 1.2, 0, 0, 0, -1, 1, 0, -20, 100), -1)
assert.equal(rayBody(0, 1.2, 0, 0, 0, -1, 0, 0, 20, 100), -1) // behind
assert.equal(nextLine(0), 1); assert.equal(nextLine(MASS.lines.length - 1), -1)
for (const L of MASS.lines) {
  const xs = Array.from({ length: L.men }, (_, k) => manX(L, k, L.men, [...L.guns, ...L.heavy]))
  assert.ok(xs.every((x) => x >= L.x0 - 1.2 && x <= L.x1 + 1.2))
  assert.ok(L.z < L.stand)
}
for (let i = 1; i < MASS.lines.length; i++) assert.ok(MASS.lines[i].z > MASS.lines[i - 1].z + 15)

// The battle by the odds (no player): the line holds the early waves and starts to fall later on
function battle(n: number, seed: number): number {
  let s = seed
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const dt = 0.1
  const left = { n: crowdSize(n) }
  const field: { z: number; v: number }[] = []
  let line = 0, men = MASS.lines[0].men, inside = 0
  let shellT = 4
  for (let t = 0; t < 1200 && (left.n > 0 || field.length); t += dt) {
    const L = MASS.lines[line]
    for (let k = 0; k < MASS.releasePerSec * dt && left.n > 0 && field.length < MASS.field.medium; k++) {
      left.n--; field.push({ z: MASS.from.z[0] + rnd() * (MASS.from.z[1] - MASS.from.z[0]) + (line ? L.z : 0), v: MASS.speed[0] + rnd() * (MASS.speed[1] - MASS.speed[0]) })
    }
    const kill = (i: number) => { field[i] = field[field.length - 1]; field.pop() }
    const shots = men * dt / ((MASS.men.every[0] + MASS.men.every[1]) / 2)
    for (let k = 0; k < shots + (rnd() < shots % 1 ? 1 : 0) - (shots % 1) && field.length; k++) {
      const i = Math.floor(rnd() * field.length), d = L.z - field[i].z
      if (rnd() < menHit(d)) kill(i)
    }
    const guns = (line === 0 ? 4 : L.guns.length), heavy = L.heavy.length
    for (const [count, G] of [[guns, MASS.gun], [heavy, MASS.heavyGun]] as const) {
      const r = count * G.rate * dt
      for (let k = 0; k < r && field.length; k++) { const i = Math.floor(rnd() * field.length); if (L.z - field[i].z < G.range && rnd() < G.hit) kill(i) }
    }
    if ((shellT -= dt) <= 0) { shellT = (MASS.shells.every[0] + MASS.shells.every[1]) / 2; for (let k = 0; k < 6 * MASS.shells.salvo && field.length; k++) if (rnd() < MASS.shells.kill) kill(Math.floor(rnd() * field.length)) }
    inside = Math.max(0, inside - MASS.clear * dt)
    for (let i = field.length - 1; i >= 0; i--) {
      field[i].z += field[i].v * dt
      if (field[i].z >= L.z) { kill(i); inside++; if (rnd() < MASS.killsMan) men = Math.max(0, men - 1) }
    }
    if (inside >= MASS.overrun || men <= 0) {
      const nx = nextLine(line)
      if (nx < 0) return MASS.lines.length
      men = Math.min(MASS.lines[nx].men * 1.5, MASS.lines[nx].men + Math.round(men * MASS.fallBack)); line = nx; inside = 0
    }
  }
  return line
}
const lost = (n: number) => { let sum = 0; for (let k = 0; k < 4; k++) sum += battle(n, 7 + k * 31); return sum / 4 }
const table = [1, 2, 3, 4, 6, 8, 12].map((n) => [n, lost(n)])
console.log('lines lost by wave', JSON.stringify(table))
assert.ok(lost(1) < 0.5, 'wave 1 holds the fire trench')
assert.ok(lost(12) >= 1, 'by wave 12 the fire trench falls')
console.log('mass ok')

for (const scale of [0.9, 1, 1.1]) {
  assert.ok(crowdHead(1.6 * scale, 0, scale))
  assert.ok(!crowdHead(1.2 * scale, 0, scale))
  assert.ok(!crowdHead(1.6 * scale, (0.3 * scale) ** 2, scale))
  assert.equal(rayBody(0, 1.79 * scale, 0, 0, 0, -1, 0, 0, -20, 18, scale), -1)
  assert.equal(rayBody(0, 1.79 * scale, 0, 0, 0, -1, 0, 0, -20, 22, scale), 20)
  assert.equal(rayBody(0, 1.81 * scale, 0, 0, 0, -1, 0, 0, -20, 22, scale), -1)
}

for (const runner of [false, true]) {
  const stride = runner ? 2.64 : 1.38
  for (const fps of [20, 30, 60, 120]) {
    let phase = .23
    for (let i = 0; i < fps; i++) phase = stridePhase(phase, stride * .95 / fps, .95, runner)
    assert.ok(Math.abs(phase - .23) < 1e-8)
    assert.equal(stridePhase(phase, 0, 1, runner), phase)
  }
}
