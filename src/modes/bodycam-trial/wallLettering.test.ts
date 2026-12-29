import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOORS, HALL, LAMPS, RIBS, buildAsylum, decayNoise, wallPanels } from './asylum.ts'
import { GLYPHS, LETTERING, NOTICES, WALLS, noticeRect, setNotice } from './wallLettering.ts'

const rects = NOTICES.map(notice => {
  const { left, bottom, width, height } = noticeRect(notice)
  // Back from reading space to the wall's own axis.
  const ends = [left, left + width].map(v => v * WALLS[notice.wall].right).sort((a, b) => a - b)
  return { notice, from: ends[0], to: ends[1], bottom, top: bottom + height }
})

for (const { notice, from, to, bottom, top } of rects) {
  const name = notice.lines.join(' ')
  const side = WALLS[notice.wall].axis === 'x'
  assert.ok(Math.abs((from + to) / 2 - notice.at) < 1e-9, name)
  assert.ok(notice.lines.join('').replaceAll(' ', '').split('').every(c => c in GLYPHS), name)

  // All of it on one piece of plaster, clear of the doorways.
  const sign = Math.sign(WALLS[notice.wall].face)
  const panels = side
    ? wallPanels(HALL.end, HALL.near, HALL.height, DOORS.filter(d => d.side === sign))
    : wallPanels(-HALL.wall, HALL.wall, HALL.height, [{ at: 0, width: 1.72, height: 2.76 }])
  assert.ok(panels.some(p => from >= p.from && to <= p.to && bottom >= p.bottom && top <= p.top), `${name} runs off its panel`)

  // Above the dado rail and any door head, below the cornice.
  assert.ok(bottom > HALL.dado + 0.03 && top < HALL.height - 0.12, `${name} is behind the joinery`)
  if (!side && Math.abs(notice.at) < 1) assert.ok(bottom > 2.935, `${name} is behind the lintel`)
  if (!side && Math.abs(notice.at) >= 1) assert.ok(Math.min(Math.abs(from), Math.abs(to)) > 0.985 && Math.max(Math.abs(from), Math.abs(to)) < HALL.wall, `${name} is behind the door frame`)
  if (side) {
    for (const z of RIBS) assert.ok(to < z - 0.18 || from > z + 0.18, `${name} is behind a rib`)
    for (const l of LAMPS) if (l.side === sign) assert.ok(to < l.z - 0.3 || from > l.z + 0.3, `${name} is behind a lamp`)
    for (const d of DOORS) {
      if (d.side === sign) assert.ok(to < d.at - d.width / 2 - 0.15 || from > d.at + d.width / 2 + 0.15, `${name} is behind a door frame`)
    }
  }
  for (const other of rects) {
    if (other.notice === notice || other.notice.wall !== notice.wall) continue
    assert.ok(to < other.from || from > other.to || top < other.bottom || bottom > other.top, `${name} overlaps`)
  }

  // Letters in reading order, whole, and never touching each other or the edge.
  const { width, height, letters } = setNotice(notice)
  const { cap } = notice
  letters.forEach(({ glyph, x, y }, i) => {
    assert.ok(x > 0.1 * cap && x + glyph.width * cap < width - 0.1 * cap)
    assert.ok(y > 0.1 * cap && y + cap < height - 0.1 * cap)
    const last = letters[i - 1]
    if (last?.y === y) assert.ok(x > last.x + last.glyph.width * cap)
    else if (last) assert.ok(y + cap < last.y)
  })
}

// Someone facing each wall reads it left to right: their right is forward x up.
for (const { axis, face, right, into } of Object.values(WALLS)) {
  assert.equal(into, -Math.sign(face))
  const [x, z] = axis === 'x' ? [-into, 0] : [0, -into]
  assert.equal(axis === 'x' ? x : -z, right)
}

// The wall sheet really has a face, with metre UVs, behind every notice.
const { position, normal, uv } = buildAsylum().get('wall')!
for (const { notice, from, to } of rects) {
  const { axis, face, into } = WALLS[notice.wall]
  const [across, along] = axis === 'x' ? [0, 2] : [2, 0]
  let low = Infinity, high = -Infinity
  for (let i = 0; i < position.length; i += 3) {
    if (normal[i + across] !== into || Math.abs(position[i + across] - face) > 1e-6) continue
    assert.ok(Math.abs(uv[i / 3 * 2] - position[i + along]) < 1e-6 && Math.abs(uv[i / 3 * 2 + 1] - position[i + 1]) < 1e-6)
    low = Math.min(low, position[i + along])
    high = Math.max(high, position[i + along])
  }
  assert.ok(low <= from && high >= to, notice.lines.join(' '))
}

// Peeling takes parts of letters, never most of a word. Same field and
// threshold as `peelField` and `plasterSurface` in asylumMaterials.ts.
const SIDE = 256, noise = decayNoise(SIDE)
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function decay(u: number, v: number, channel: number) {
  const x = u * SIDE - 0.5, y = v * SIDE - 0.5, i = Math.floor(x), j = Math.floor(y)
  const at = (a: number, b: number) => noise[4 * (((b % SIDE) + SIDE) % SIDE * SIDE + ((a % SIDE) + SIDE) % SIDE) + channel] / 255
  const row = (b: number) => at(i, b) + (at(i + 1, b) - at(i, b)) * (x - i)
  return row(j) + (row(j + 1) - row(j)) * (y - j)
}
function painted(x: number, y: number) {
  const damp = Math.max(smooth(2.3, 3.5, y), 1 - smooth(1.1, 1.75, y))
  const field = 0.62 * decay(x * 0.21, y * 0.21, 0) + 0.38 * decay(x * 0.83 + 0.37, y * 0.83 + 0.37, 1)
  return field < 0.62 - 0.13 * damp
}
for (const notice of NOTICES) {
  const { left, bottom } = noticeRect(notice), { letters } = setNotice(notice)
  let kept = 0, all = 0
  for (const { glyph, x, y } of letters) {
    for (let u = 0.05; u < 1; u += 0.1) {
      for (let v = 0.05; v < 1; v += 0.1) {
        all++
        if (painted(WALLS[notice.wall].right * (left + x + u * glyph.width * notice.cap), bottom + y + v * notice.cap)) kept++
      }
    }
  }
  assert.ok(kept / all > 0.7, `${notice.lines.join(' ')} has peeled away: ${(kept / all).toFixed(2)}`)
}

// The letters go in after this line of the wall shader. A replace that finds
// nothing says nothing, so notice here if the wall is ever rewritten.
const source = (file: string) => readFileSync(new URL(file, import.meta.url).pathname, 'utf8')
const anchor = /const anchor = '(.+)'/.exec(source('./wallLetteringPaint.ts'))?.[1]
assert.ok(anchor && source('./asylumMaterials.ts').includes(anchor), 'the wall shader no longer has the line the letters follow')

// Darker than the wall paint, and never a solid black sticker.
assert.ok(LETTERING.ink.every(v => v > 0 && v < 0.05) && LETTERING.strength < 1)
assert.ok(LETTERING.worn[0] < LETTERING.worn[1])
console.log('bodycam wall lettering tests passed')
