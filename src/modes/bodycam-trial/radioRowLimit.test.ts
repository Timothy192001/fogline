import assert from 'node:assert/strict'
import { alignCalls, countRows, createRowLimiter, planRows, ROW_LIMIT, type Rect } from './radioRowLimit.ts'

// Caption metrics at 844 x 390: clamp(14px, min(2.8vw, 5vh), 26px) = 19.5 px
// type on a 1.22 line height, so one row is about 23.8 px tall.
const ROW = 23.79
const LEFT = 35
const row = (index: number, width: number, left = LEFT): Rect =>
  ({ left, right: left + width, top: 300 + index * ROW + 2.6, bottom: 300 + index * ROW + 21.2 })

// ---- Wrapping -------------------------------------------------------------

assert.equal(ROW_LIMIT, 2)
assert.equal(countRows([]), 0, 'nothing measured, nothing shown')
assert.equal(countRows([row(0, 120)]), 1)
assert.equal(countRows([row(0, 368), row(1, 210)]), 2, 'one fragment per soft-wrapped row')
assert.equal(countRows([row(2, 40), row(0, 368), row(1, 368)]), 3, 'fragment order does not matter')
// ">>" in its own run, then the words, then a zero-width rect at the wrap point.
assert.equal(countRows([row(0, 24), row(0, 300, LEFT + 30),
  { left: 403, right: 403, top: 302.6, bottom: 321.2 }, row(1, 90)]), 2, 'split runs on one row stay one row')
// A taller fallback glyph on the same row must not count as a new row.
assert.equal(countRows([row(0, 100), { left: 140, right: 160, top: 300, bottom: 324 }]), 1)
// Sub-pixel layout: rows that touch exactly are still two rows.
assert.equal(countRows([{ left: 0, right: 10, top: 0, bottom: 23.79 }, { left: 0, right: 10, top: 23.79, bottom: 47.58 }]), 2)
// No glyph fragments (e.g. text not laid out as a range): use block height.
assert.equal(countRows([], { height: 47.6, lineHeight: ROW }), 2)
assert.equal(countRows([], { height: 71.3, lineHeight: ROW }), 3)
assert.equal(countRows([], { height: 10, lineHeight: ROW }), 1, 'a visible block is at least one row')
assert.equal(countRows([], { height: 0, lineHeight: ROW }), 0)
assert.equal(countRows([], { height: 40, lineHeight: NaN }), 0)
assert.equal(countRows([{ left: 5, right: 5, top: 0, bottom: 20 }], { height: 23.8, lineHeight: ROW }), 1,
  'only degenerate fragments: fall back to height')

// ---- Planning -------------------------------------------------------------

const none = new Map<number, number>()
const ids = (set: Set<number>) => [...set].sort((a, b) => a - b)

// Two short calls (c_015 style): both fit in two rows.
assert.deepEqual(ids(planRows([{ id: 1, rows: 1 }, { id: 2, rows: 1 }], none).hidden), [])
// One wrapped warning arriving over a short call: the older one gives way.
let plan = planRows([{ id: 1, rows: 1 }, { id: 2, rows: 2 }], none)
assert.deepEqual(ids(plan.hidden), [1])
assert.equal(plan.displaced.get(1), 2, 'records which call it gave way to')
// A long older call under a short newer one: still the older that goes.
assert.deepEqual(ids(planRows([{ id: 1, rows: 2 }, { id: 2, rows: 1 }], none).hidden), [1])
// The newest call is complete even when it alone needs three rows.
assert.deepEqual(ids(planRows([{ id: 1, rows: 1 }, { id: 2, rows: 3 }], none).hidden), [1])
assert.deepEqual(ids(planRows([{ id: 2, rows: 3 }], none).hidden), [])
// Never a gap: once one older call is out, everything older is out too.
assert.deepEqual(ids(planRows([{ id: 1, rows: 0 }, { id: 2, rows: 2 }, { id: 3, rows: 1 }], none).hidden), [1, 2])
assert.deepEqual(ids(planRows([{ id: 1, rows: 1 }, { id: 2, rows: 1 }, { id: 3, rows: 1 }], none).hidden), [1])
// A custom limit.
assert.deepEqual(ids(planRows([{ id: 1, rows: 1 }, { id: 2, rows: 2 }], none, 3).hidden), [])
assert.deepEqual(ids(planRows([], none).hidden), [])

// ---- Call identity across reused slots -------------------------------------

assert.deepEqual(alignCalls([], ['>> A', '>> B'], 1), { ids: [1, 2], nextId: 3 })
const ab = [{ id: 1, text: '>> A' }, { id: 2, text: '>> B' }]
assert.deepEqual(alignCalls(ab, ['>> A', '>> B'], 3).ids, [1, 2], 'unchanged window')
assert.deepEqual(alignCalls(ab, ['>> B'], 3).ids, [2], 'older expired, slot 0 now carries B')
assert.deepEqual(alignCalls(ab, ['>> A'], 3).ids, [1], 'newer expired first')
assert.deepEqual(alignCalls(ab, ['>> B', '>> C'], 3), { ids: [2, 3], nextId: 4 }, 'window slides')
assert.deepEqual(alignCalls(ab, ['>> B', '>> A'], 3).ids, [2, 3], 'a repeated caption is a new call')
assert.deepEqual(alignCalls(ab, ['>> X', '>> B'], 3).ids, [3, 4], 'replaced channel: all new')
assert.deepEqual(alignCalls(ab, [], 3), { ids: [], nextId: 3 })

// ---- Controller: wrapping, slot reuse, rotation and expiry ------------------

const radio = '>> Radio check.'
const copy = '>> Copy. Keep it quiet.'
const warning = '>> Hold up, I have movement past the ward doors on the left side.'
const order = '>> We got to make our way to the third floor of the asylum.'

// Pretend layout: rows per caption at the current orientation.
let wide = true
const rowsFor = (text: string) => {
  const perRow = wide ? 31 : 17 // characters per row: 19em landscape, phone portrait with touch margin
  return Math.ceil(text.length / perRow)
}
let measured = 0
const measureOf = (texts: string[]) => () => { measured++; return texts.map(rowsFor) }

const limiter = createRowLimiter()
function frame(texts: string[], layout = wide ? 'L' : 'P') {
  return limiter.frame(texts, layout, measureOf(texts))
}

// Opening exchange: two short calls share the two rows.
assert.deepEqual(frame([radio]), [false])
assert.equal(measured, 0, 'a single call never needs measuring')
assert.deepEqual(frame([radio, copy]), [false, false])
assert.equal(measured, 1)
// Fades and unchanged frames do not measure again.
for (let i = 0; i < 30; i++) assert.deepEqual(frame([radio, copy]), [false, false])
assert.equal(measured, 1, 'measures only on text or layout change')

// A wrapped warning pushes in (slot 0 now Copy, slot 1 the warning).
assert.equal(rowsFor(warning), 3)
assert.deepEqual(frame([copy, warning]), [true, false], 'older call gives way to the warning')
assert.equal(measured, 2)
assert.deepEqual(frame([copy, warning]), [true, false], 'stays down while the warning shows')
assert.equal(measured, 2)

// Copy expires: the HUD drops slot 1 and reuses slot 0 for the warning. The
// reused node must show again, with nothing hidden left behind.
assert.deepEqual(frame([warning]), [false], 'reused slot shows the newest call')
assert.equal(measured, 2)

// Expiry the other way: the newer call leaves first. The older call it
// displaced stays down instead of popping back in as a repeat.
const unmeasured = (why: string) => (): number[] => { throw new Error(why) }
const stay = createRowLimiter()
const long = '>> Stay on me and keep the light on that doorway, it is wide open.'
const short = '>> Contact.'
let hidden = stay.frame([long, short], 'L', () => [3, 1])
assert.deepEqual(hidden, [true, false])
hidden = stay.frame([long], 'L', unmeasured('single call is not measured'))
assert.deepEqual(hidden, [true], 'displaced call does not reappear after its successor expires')
hidden = stay.frame([long, '>> Moving.'], 'L', () => [3, 1])
assert.deepEqual(hidden, [true, false], 'still down when another call arrives')
hidden = stay.frame(['>> Moving.'], 'L', unmeasured('single call is not measured'))
assert.deepEqual(hidden, [false], 'and gone once it expires')
hidden = stay.frame([], 'L', unmeasured('nothing to measure'))
assert.deepEqual(hidden, [])

// Rotation: two calls fit in landscape, wrap to three rows in portrait,
// and come back together on the way back to landscape.
const turn = createRowLimiter()
let turns = 0
const pair = [radio, '>> Copy that, moving up.']
wide = true
assert.deepEqual(turn.frame(pair, 'L', () => { turns++; return pair.map(rowsFor) }), [false, false])
wide = false
assert.deepEqual(turn.frame(pair, 'P', () => { turns++; return pair.map(rowsFor) }), [true, false],
  'portrait rewrap hides the older call')
wide = true
assert.deepEqual(turn.frame(pair, 'L', () => { turns++; return pair.map(rowsFor) }), [false, false],
  'landscape again: the older call is restored while its successor still shows')
assert.equal(turns, 3, 'every layout change rechecks')
// Rechecking with the same key is free.
assert.deepEqual(turn.frame(pair, 'L', () => { turns++; return [9, 9] }), [false, false])
assert.equal(turns, 3)

// Slot reuse with a third call: the window slides from [A, B] to [B, C].
// The hidden flag follows the call, not the node index.
const slide = createRowLimiter()
assert.deepEqual(slide.frame([radio, warning], 'L', () => [1, 3]), [true, false])
assert.deepEqual(slide.frame([warning, copy], 'L', () => [3, 1]), [true, false],
  'the warning, now older, gives way to the new short call')
assert.deepEqual(slide.frame([copy, order], 'L', () => [1, 2]), [true, false])
assert.deepEqual(slide.frame([order], 'L', () => [2]), [false])

// Reset forgets the window (e.g. a replaced log), including displaced calls.
slide.frame([long, short], 'L', () => [3, 1])
slide.reset()
assert.deepEqual(slide.frame([long], 'L', () => [3]), [false])
assert.ok(slide.measurements >= 4)

// The c_031 case: an older call's tail row plus a one-row order fit.
const fit = createRowLimiter()
assert.deepEqual(fit.frame(['>> Head for the stairs.', order], 'L', () => [1, 1]), [false, false])
// The same order wrapping to two rows no longer leaves room for the tail.
assert.deepEqual(fit.frame(['>> Head for the stairs.', order], 'L2', () => [1, 2]), [true, false])
