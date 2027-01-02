import assert from 'node:assert/strict'
import {
  BACKING, backingStrips, captionOpacity, createBackingCache, glyphRuns, sizeChanged, visualLines,
  type Caption, type Measured, type Rect,
} from './radioLineBacking.ts'

// Plain rectangle fixtures standing in for Range.getClientRects(): one rect
// per run of glyphs, laid out the way the log wraps them. Numbers are CSS px.
const FONT = 20
const PITCH = FONT * 1.22 // line-height of the log
const GLYPHS = FONT * 1.15 // Arial content box, a little shorter than a line

/** Greedy word wrap. Word widths are 9 px per character, spaces 5 px. */
function wrap(text: string, left: number, top: number, maxWidth: number): Rect[] {
  const rects: Rect[] = []
  let x = left, row = 0
  for (const [start, end] of glyphRuns(text)) {
    const w = (end - start) * 9
    if (x > left && x + w > left + maxWidth) {
      x = left
      row++
    }
    const y = top + row * PITCH + (PITCH - GLYPHS) / 2
    rects.push({ left: x, top: y, right: x + w, bottom: y + GLYPHS })
    x += w + 5
  }
  return rects
}

function rows(text: string, maxWidth: number) {
  return visualLines(wrap(text, 0, 0, maxWidth)).length
}

function lastGlyph(rects: Rect[], top: number, bottom: number) {
  return Math.max(...rects.filter(r => (r.top + r.bottom) / 2 >= top && (r.top + r.bottom) / 2 <= bottom).map(r => r.right))
}

// --- Glyph runs never include the blanks a soft wrap leaves behind.
assert.deepEqual(glyphRuns('>> Roger that.'), [[0, 2], [3, 8], [9, 14]])
assert.deepEqual(glyphRuns('  >>   Copy.  '), [[2, 4], [7, 12]])
assert.deepEqual(glyphRuns(''), [])
assert.deepEqual(glyphRuns(' \t '), [])

// --- Unequal line lengths (c_014: a long first line over a short second).
const long = ">> I played this about a year ago and they've done a lot of updates"
const words = wrap(long, 40.3, 300, 340)
const lines = visualLines(words)
assert.equal(lines.length, 2)
assert.ok(lines[0].right - lines[0].left > 1.2 * (lines[1].right - lines[1].left), 'second line is much shorter')
const one: Measured = { lines: [words], fontSize: FONT, width: 844, height: 390 }
const strips = backingStrips(one)
assert.equal(strips.length, 2, 'one strip per wrapped line, not one box for the paragraph')
for (const strip of strips) {
  const glyph = lastGlyph(words, strip.top, strip.bottom)
  assert.ok(strip.right >= glyph, 'never cuts into the last glyph')
  assert.ok(strip.right - glyph <= BACKING.maxTail, `ends ${strip.right - glyph}px after its last glyph`)
  assert.ok(Number.isInteger(strip.left) && Number.isInteger(strip.right), 'crisp pixel edges')
  assert.ok(Number.isInteger(strip.top) && Number.isInteger(strip.bottom))
  assert.ok(strip.left < 40.3 && strip.left >= 40.3 - 0.3 * FONT - 1, 'leads the chevrons a little')
}
assert.ok(strips[1].right < strips[0].right - 50, 'the short line keeps the picture beside it clear')
assert.ok(strips[0].bottom <= strips[1].top, 'stacked strips never double up')
assert.ok(strips[1].top - strips[0].bottom <= 1, 'and leave no visible gap beyond a pixel')
for (const strip of strips) assert.ok(strip.bottom - strip.top <= PITCH + 1, 'thin: about one line tall')

// Sub-pixel endings all stay within the four-pixel limit.
for (let fraction = 0; fraction < 1; fraction += 0.05) {
  const word = { left: 10, top: 10, right: 100 + fraction, bottom: 33 }
  const [strip] = backingStrips({ lines: [[word]], fontSize: FONT, width: 400, height: 200 })
  assert.ok(strip.right >= word.right && strip.right - word.right <= BACKING.maxTail, `${fraction}`)
}

// A word broken by overflow-wrap lands on two lines, as two fragments.
const broken = visualLines([
  { left: 0, top: 0, right: 300, bottom: 23 },
  { left: 0, top: 24.4, right: 61, bottom: 47.4 },
  { left: 66, top: 24.4, right: 90, bottom: 47.4 },
])
assert.deepEqual(broken.map(l => [l.left, l.right]), [[0, 300], [0, 90]])
// A taller fallback glyph or a half-pixel baseline shift stays on its line.
assert.equal(visualLines([
  { left: 0, top: 10, right: 20, bottom: 33 },
  { left: 25, top: 8, right: 40, bottom: 36 },
  { left: 45, top: 10.5, right: 60, bottom: 33.5 },
]).length, 1)
// Collapsed and degenerate rects are ignored.
assert.equal(visualLines([{ left: 5, top: 5, right: 5, bottom: 20 }, { left: 0, top: NaN, right: 9, bottom: 9 }]).length, 0)

// Strips never leave the backing layer.
const edge = backingStrips({ lines: [[{ left: 2, top: 0.4, right: 843.5, bottom: 23 }]], fontSize: FONT, width: 844, height: 390 })
assert.equal(edge[0].left, 0)
assert.equal(edge[0].right, 844)
assert.equal(edge[0].top, 0)
assert.equal(backingStrips({ lines: [[]], fontSize: FONT, width: 844, height: 390 }).length, 0)
// A broken computed font size still yields a sensible lead.
assert.ok(backingStrips({ lines: [[{ left: 50, top: 50, right: 90, bottom: 70 }]], fontSize: NaN, width: 844, height: 390 })[0].left < 50)

// --- Overlapping calls: both speakers on air, each fading on its own.
const older = wrap('>> Roger that.', 40, 300, 340)
const newer = wrap(">> Yeah, I think that's going to open this door.", 40, 300 + PITCH, 340)
// Squeeze the second call up by a pixel, as a rounding layout can.
for (const r of newer) { r.top -= 1; r.bottom -= 1 }
const pair: Measured = { lines: [older, newer], fontSize: FONT, width: 844, height: 390 }
const pairStrips = backingStrips(pair)
assert.deepEqual(pairStrips.map(s => s.line), [0, 1, 1])
for (let i = 1; i < pairStrips.length; i++) assert.ok(pairStrips[i - 1].bottom <= pairStrips[i].top, 'calls never overlap')

let current: Measured = pair
const cache = createBackingCache(() => current)
const on = (...alphas: number[]): Caption[] => [
  { text: '>> Roger that.', opacity: alphas[0] },
  { text: ">> Yeah, I think that's going to open this door.", opacity: alphas[1] },
]
let painted = cache.frame(on(1, 0.4), 0)
assert.equal(cache.measurements, 1)
assert.deepEqual(painted.map(s => s.opacity), [1, 0.4, 0.4], 'each strip fades with its own transmission')
// The outgoing call fades out while the new one fades in: no re-measure.
for (let f = 0; f <= 30; f++) {
  painted = cache.frame(on(1 - f / 30, Math.min(1, 0.4 + f / 30)), 0)
}
assert.equal(cache.measurements, 1, 'fades never touch layout')
assert.deepEqual(painted.map(s => s.line), [1, 1], 'a fully faded call leaves no strip')
assert.deepEqual(painted.map(s => s.opacity), [1, 1])

// --- Expiration: the old caption leaves, the log shrinks and shifts.
current = { lines: [wrap(">> Yeah, I think that's going to open this door.", 40, 300 + PITCH, 340)],
  fontSize: FONT, width: 844, height: 390 }
painted = cache.frame([{ text: ">> Yeah, I think that's going to open this door.", opacity: 1 }], 0)
assert.equal(cache.measurements, 2, 'a changed caption set re-measures once')
assert.deepEqual(painted.map(s => s.line), [0, 0])
cache.frame([{ text: ">> Yeah, I think that's going to open this door.", opacity: 0.6 }], 0)
assert.equal(cache.measurements, 2)
assert.deepEqual(cache.frame([], 0), [], 'all calls expired: nothing painted')
assert.deepEqual(cache.frame(null, 0), [], 'missing log: nothing painted')
assert.equal(cache.measurements, 2, 'and nothing measured')
// The same line coming back after expiry is measured afresh.
cache.frame([{ text: ">> Yeah, I think that's going to open this door.", opacity: 1 }], 0)
assert.equal(cache.measurements, 3)

// --- Rotation: same text, new layout counter, rewrapped and re-measured.
const call = ">> The zombies do not mess around in this place, stay on me"
const landscape: Measured = { lines: [wrap(call, 35, 320, 380)], fontSize: FONT, width: 844, height: 390 }
const portrait: Measured = { lines: [wrap(call, 16, 760, 200)], fontSize: 14, width: 390, height: 844 }
assert.ok(rows(call, 380) < rows(call, 200))
current = landscape
const turning = createBackingCache(() => current)
const wide = turning.frame([{ text: call, opacity: 1 }], 7)
current = portrait
assert.deepEqual(turning.frame([{ text: call, opacity: 1 }], 7), wide, 'no layout change: stale is fine, no measure')
assert.equal(turning.measurements, 1)
const tall = turning.frame([{ text: call, opacity: 1 }], 8)
assert.equal(turning.measurements, 2)
assert.ok(tall.length > wide.length, 'more, narrower strips after turning to portrait')
for (const strip of tall) {
  assert.ok(strip.right <= 390 && strip.bottom <= 844)
  const glyph = lastGlyph(portrait.lines[0], strip.top, strip.bottom)
  assert.ok(strip.right >= glyph && strip.right - glyph <= BACKING.maxTail)
}
// A measurement that finds no log is retried on the next frame.
current = null as unknown as Measured
const lost = createBackingCache(() => current)
assert.deepEqual(lost.frame([{ text: call, opacity: 1 }], 0), [])
current = landscape
assert.equal(lost.frame([{ text: call, opacity: 1 }], 0).length, wide.length)
assert.equal(lost.measurements, 2)
lost.reset()
lost.frame([{ text: call, opacity: 1 }], 0)
assert.equal(lost.measurements, 3, 'reset forgets the cached geometry')

// --- Inline opacity parsing and resize noise.
assert.equal(captionOpacity(''), 1)
assert.equal(captionOpacity('0.25'), 0.25)
assert.equal(captionOpacity('0'), 0)
assert.equal(captionOpacity('1.2'), 1)
assert.equal(captionOpacity('-1'), 0)
assert.equal(captionOpacity('bogus'), 1)
assert.ok(sizeChanged(null, { width: 1, height: 1 }))
assert.ok(!sizeChanged({ width: 300, height: 48.8 }, { width: 300.2, height: 49 }))
assert.ok(sizeChanged({ width: 300, height: 48.8 }, { width: 300, height: 73.2 }))

console.log('radioLineBacking ok')
