import assert from 'node:assert/strict'
import fs from 'node:fs'
import { BODY_METER, WALL_KNEE, meterBody } from './bodyMeter.ts'
import { FLASHLIGHT } from './lighting.ts'

// meterBody edits a line of meterBeam, so it has to keep finding it.
const walls = fs.readFileSync('src/modes/bodycam-trial/asylumMaterials.ts', 'utf8')
assert.equal(walls.split(WALL_KNEE).length, 2, 'the walls still meter as bodyMeter.ts expects')
const bodies = meterBody(walls)
assert.notEqual(bodies, walls)
assert.equal(meterBody('void main() {}'), 'void main() {}')

/** Runs the shader's own lines: light arriving in, light the camera records out. */
function metering(source: string) {
  const from = source.indexOf(WALL_KNEE), last = 'light.color *= '
  const end = source.indexOf('\n', source.indexOf(last, from))
  const lines = source.slice(from, end).split('\n').filter(line => !line.includes('float peak'))
    .map(line => line.replace('float ', 'let ').replace(last, 'return peak * ').replaceAll('max(', 'Math.max('))
  const run = new Function('peak', 'delta', 'dot', 'lamp', lines.join('\n'))
  return (peak: number, distance: number, coneCos: number): number =>
    run(peak, distance, (a: number, b: number) => a * b, { coneCos })
}
const wall = metering(walls), body = metering(bodies)

const cone = Math.cos(FLASHLIGHT.angle)
const beam = (d: number) => FLASHLIGHT.intensity * d ** -1.3 * (1 - (d / FLASHLIGHT.range) ** 4) ** 2
const lit = (d: number) => body(beam(d), d, cone)

// The problem: on the walls' metering a zombie at arm's length is darker than one down the hall.
assert.ok(wall(beam(1.5), 1.5, cone) < 0.6 * wall(beam(6), 6, cone))

// It never fades on the way in, and outshines the far doors from the end of its charge.
for (let d = 7; d > 0.4; d -= 0.1) assert.ok(lit(d - 0.1) >= lit(d) - 1e-9, `fades at ${d.toFixed(1)} m`)
assert.ok(lit(1.5) > 1.5 * wall(beam(7), 7, cone))
// But a face at the lens does not burn out, and nothing changes far away.
assert.ok(lit(0.4) < BODY_METER.floor + 3)
for (const d of [5, 6, 8, 12]) assert.equal(lit(d), wall(beam(d), d, cone))

// Light off the walls (a half-sphere cone) is metered as it always was.
for (const d of [0.5, 1.5, 4]) assert.equal(body(9, d, Math.cos(Math.PI / 2)), wall(9, d, Math.cos(Math.PI / 2)))
