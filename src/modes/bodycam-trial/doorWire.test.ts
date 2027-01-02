import assert from 'node:assert/strict'
import { Builder, FOOTPRINT, HALL, buildAsylum, generator, type Sheet } from './asylum.ts'
import {
  FAR_DOORS, FILTER, WIRE, diamondCoverage, doorwayPanels, fitDoorWire, glassPanels, glazingBars, insertSheet, lattice, panes,
  pixelMetres, smoothstep, strandCoverage, strandHalf, toPanel, wireCoverage, wireFade, wireOpacity,
  type InsertSheet, type Pane, type Panel, type V3,
} from './doorWire.ts'

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const vertex = (s: { position: ArrayLike<number> }, i: number): V3 => [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]]
function* faces(s: InsertSheet | Sheet) {
  for (let i = 0; i < s.index.length; i += 3) yield [s.index[i], s.index[i + 1], s.index[i + 2]]
}
/** Same yaw-then-move as Builder.place, for an independent expected answer. */
const placed = (at: V3, yaw: number, [x, y, z]: V3): V3 =>
  [x * Math.cos(yaw) + z * Math.sin(yaw) + at[0], y + at[1], z * Math.cos(yaw) - x * Math.sin(yaw) + at[2]]

// Slabs come back whole from a merged sheet, at any swing, with their own
// frame and true size. Includes both far-leaf swings, and junk to ignore.
for (const yaw of [0, 0.4, 0.85, Math.PI / 2, 1.72, Math.PI - 0.85, 2.9, -1.1]) {
  const b = new Builder(generator(3))
  const hinge: V3 = [0.4, 0.01, -8.05]
  b.place(hinge, yaw, () => b.box('glass', [0.425, 2.04, 0], [0.63, 1.11, 0.0225]))
  b.box('glass', [5, 1, 5], [0.2, 0.2, 0.2]) // a cube is not a pane
  b.place([-3, 0, 2], 0.3, () => b.box('glass', [0, 1.6, 0], [0.5, 0.7, 0.01]), 0.2) // a rolled one is
  const found = glassPanels(b.sheets.get('glass')!)
  assert.equal(found.length, 2, `yaw ${yaw}`)
  const leaf = found.find(p => near(p.height, 1.11))!
  const centre = placed(hinge, yaw, [0.425, 2.04, 0])
  assert.ok(leaf.centre.every((v, i) => near(v, centre[i])), `yaw ${yaw}: centre ${leaf.centre}`)
  assert.ok(near(leaf.width, 0.63) && near(leaf.depth, 0.0225))
  // The plane turns with the leaf: across runs hinge to latch, through is its thickness.
  assert.ok(near(Math.abs(dot(leaf.u, [Math.cos(yaw), 0, -Math.sin(yaw)])), 1))
  assert.ok(near(Math.abs(dot(leaf.n, [Math.sin(yaw), 0, Math.cos(yaw)])), 1))
  assert.ok(near(leaf.v[1], 1))
  // Right handed, so quads wind outwards on both faces.
  const [u, v, n] = [leaf.u, leaf.v, leaf.n]
  assert.ok(near(u[1] * v[2] - u[2] * v[1], n[0]) && near(u[2] * v[0] - u[0] * v[2], n[1]) && near(u[0] * v[1] - u[1] * v[0], n[2]))
  const rolled = found.find(p => p !== leaf)!
  assert.ok(near(rolled.width, 0.5) && near(rolled.height, 0.7) && near(rolled.depth, 0.01))
}

// The real hall: only the far pair is chosen, each where its own swing put it.
const hall = buildAsylum()
const glass = hall.get('glass')!, wood = hall.get('wood')!, iron = hall.get('iron')!
const every = glassPanels(glass)
assert.equal(every.length, 7) // three pairs of end doors and the boarded side door
const far = doorwayPanels(every)
assert.equal(far.length, 2)
const leaves = [
  { panel: far[0], hinge: [-0.855, 0.01, HALL.far - 0.05] as V3, yaw: 1.72 }, // left, swung right back
  { panel: far[1], hinge: [0.855, 0.01, HALL.far - 0.05] as V3, yaw: Math.PI - 0.85 }, // right, half open
]
// leaf(): glass from 65 mm over the 0.52 rail to 65 mm under the top rail.
const glassMiddle = (2.73 * 0.52 + 0.065 + 2.73 - 0.07 - 0.065) / 2
for (const { panel, hinge, yaw } of leaves) {
  const centre = placed(hinge, yaw, [0.425, glassMiddle, 0])
  assert.ok(panel.centre.every((v, i) => near(v, centre[i])), `${panel.centre} against ${centre}`)
  assert.ok(near(Math.abs(dot(panel.n, [Math.sin(yaw), 0, Math.cos(yaw)])), 1))
}
// The two leaves stand at clearly different angles, neither square to the wall.
const angle = (p: Panel) => Math.acos(Math.abs(p.n[2]))
assert.ok(near(angle(far[0]), Math.PI - 1.72) && near(angle(far[1]), 0.85))
assert.equal(doorwayPanels(every, { ...FAR_DOORS, z: HALL.near }).length, 2)
assert.equal(doorwayPanels([], FAR_DOORS).length, 0)

// The glazing bars are found in the timber and split each light into six.
const fitted = fitDoorWire(glass, wood)
assert.equal(fitted.length, 2)
// BufferGeometry stores positions as float32. Rounding at the far end of the
// hall must not split a slab or let the wire run across a glazing bar.
const buffer = (s: Sheet) => ({ position: Float32Array.from(s.position), index: Uint32Array.from(s.index) })
const uploaded = fitDoorWire(buffer(glass), buffer(wood))
assert.deepEqual(uploaded.map(f => f.panes.length), [6, 6])
for (const [i, leaf] of uploaded.entries()) {
  assert.ok(near(Math.abs(dot(leaf.panel.n, fitted[i].panel.n)), 1))
  for (const [j, pane] of leaf.panes.entries()) {
    for (const key of ['u0', 'v0', 'u1', 'v1'] as const) {
      assert.ok(near(pane[key], fitted[i].panes[j][key], 1e-5))
    }
  }
}
for (const { panel, panes: lights } of fitted) {
  const bars = glazingBars(panel, wood)
  assert.equal(bars.up.length, 1)
  assert.equal(bars.across.length, 2)
  assert.ok(near(bars.up[0][1] - bars.up[0][0], 0.028, 1e-4))
  for (const [k, [low, high]] of bars.across.entries()) {
    assert.ok(near((low + high) / 2, -panel.height / 2 + panel.height * (k + 1) / 3, 1e-4))
  }
  assert.equal(lights.length, 6)
  const hw = panel.width / 2, hh = panel.height / 2
  for (const p of lights) {
    // Inside the timber on all four sides, and clear of every bar.
    assert.ok(p.u0 >= -hw + WIRE.inset - 1e-9 && p.u1 <= hw - WIRE.inset + 1e-9)
    assert.ok(p.v0 >= -hh + WIRE.inset - 1e-9 && p.v1 <= hh - WIRE.inset + 1e-9)
    for (const [a, b] of bars.up) assert.ok(p.u1 <= a - WIRE.inset + 1e-9 || p.u0 >= b + WIRE.inset - 1e-9)
    for (const [a, b] of bars.across) assert.ok(p.v1 <= a - WIRE.inset + 1e-9 || p.v0 >= b + WIRE.inset - 1e-9)
    // Two columns either side of a 28 mm bar; rows a third of the light, less their bars.
    assert.ok(near(p.u1 - p.u0, (panel.width - 0.028) / 2 - 2 * WIRE.inset, 1e-4))
    const row = panel.height / 3 - 2 * WIRE.inset
    assert.ok(near(p.v1 - p.v0, row - 0.014, 1e-4) || near(p.v1 - p.v0, row - 0.028, 1e-4), `${p.v1 - p.v0}`)
  }
}
// No timber found: one pane, still inside the frame. No glass: nothing.
assert.equal(panes(far[0], glazingBars(far[0], null)).length, 1)
assert.equal(fitDoorWire({ position: [], index: [] }, wood).length, 0)

// The frame's face, and the handles, straight from the hall's own meshes.
function proud(panel: Panel) {
  let face = 0
  for (const t of faces(wood)) {
    const local = t.map(i => toPanel(panel, vertex(wood, i)))
    if (local.every(q => Math.abs(q[0]) < panel.width / 2 + 0.12 && Math.abs(q[1]) < panel.height / 2 + 0.08)) {
      for (const q of local) if (Math.abs(q[2]) < 0.05) face = Math.max(face, Math.abs(q[2]))
    }
  }
  return face
}
function handleTop(panel: Panel) {
  let top = -Infinity
  for (let i = 0; i < iron.position.length / 3; i++) {
    const p = vertex(iron, i), [pu, pv, pn] = toPanel(panel, p)
    if (Math.abs(pu) < panel.width / 2 + 0.15 && Math.abs(pn) < 0.1 && pv < 0 && pv > -1.2) top = Math.max(top, p[1])
  }
  return top
}

// The screens: exactly on their panes, just off the glass and under the
// frame's face, wound to face the way they are lit.
const sheet = insertSheet(fitted)
assert.equal(sheet.index.length, 2 * 2 * 6 * 6) // leaves, faces, panes, two triangles
const count = sheet.position.length / 3
for (const [list, size] of [[sheet.normal, 3], [sheet.coord, 2], [sheet.pane, 4], [sheet.across, 3], [sheet.rise, 3], [sheet.seed, 1]] as const) {
  assert.equal(list.length, count * size)
  assert.ok(list.every(Number.isFinite))
}
for (const t of faces(sheet)) {
  const [a, b, c] = t.map(i => vertex(sheet, i))
  const e = [b.map((v, k) => v - a[k]), c.map((v, k) => v - a[k])]
  const n: V3 = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]]
  assert.ok(dot(n, vertex({ position: sheet.normal }, t[0])) > 0, 'a screen face is wound inwards')
}
let lowest = Infinity
for (const [k, { panel, panes: lights }] of fitted.entries()) {
  const face = proud(panel)
  assert.ok(face > panel.depth / 2 + WIRE.standoff, `frame face ${face}`)
  const handle = handleTop(panel)
  assert.ok(handle > 1 && handle < 1.45, `handle at ${handle}`)
  for (let i = k * count / 2; i < (k + 1) * count / 2; i++) {
    const p = vertex(sheet, i)
    const [pu, pv, pn] = toPanel(panel, p)
    const [cu, cv] = [sheet.coord[i * 2], sheet.coord[i * 2 + 1]]
    assert.ok(near(pu, cu) && near(pv, cv), 'coordinates are the panel position')
    assert.ok(lights.some(q => near(pu, q.u0) || near(pu, q.u1)) && lights.some(q => near(pv, q.v0) || near(pv, q.v1)))
    assert.ok(near(Math.abs(pn), panel.depth / 2 + WIRE.standoff))
    assert.ok(p[1] > handle + 0.1, 'stays well above the handle')
    assert.ok(Math.abs(p[0]) > 0.3, 'stays out of the centre passage')
    lowest = Math.min(lowest, p[1])
  }
}
assert.ok(lowest > 1.45)

// Nothing to walk into, and the long sight lines down the hall stay open.
function crosses(from: V3, to: V3, [a, b, c]: V3[]) {
  const d = to.map((v, i) => v - from[i]) as unknown as V3
  const e1 = b.map((v, i) => v - a[i]) as unknown as V3, e2 = c.map((v, i) => v - a[i]) as unknown as V3
  const p: V3 = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]]
  const det = dot(e1, p)
  if (Math.abs(det) < 1e-12) return false
  const s = from.map((v, i) => v - a[i]) as unknown as V3
  const u = dot(s, p) / det
  const q: V3 = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]]
  const v = dot(d, q) / det, t = dot(e2, q) / det
  return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1
}
for (const t of faces(sheet)) {
  const tri = t.map(i => vertex(sheet, i))
  const span = (k: number) => [Math.min(...tri.map(v => v[k])), Math.max(...tri.map(v => v[k]))]
  const [x, y, z] = [span(0), span(1), span(2)]
  assert.ok(!(x[1] > -FOOTPRINT.x && x[0] < FOOTPRINT.x && y[1] > 0.08 && y[0] < 2 && z[1] > FOOTPRINT.far && z[0] < FOOTPRINT.near))
  for (const eye of [-0.2, 0, 0.2]) {
    for (const height of [1.2, 1.46, 1.7]) {
      assert.ok(!crosses([eye, height, FOOTPRINT.near], [eye, height, HALL.end + 0.1], tri), `sight line at ${eye}, ${height}`)
    }
  }
}

// Edge clipping: nothing outside a pane, the rod along its edge, then mesh.
{
  const pane: Pane = { u0: -0.15, v0: -0.2, u1: 0.15, v1: 0.2 }
  const fine = 0.0002
  for (let i = 0; i < 400; i++) {
    const r = generator(i)
    const pu = (r() - 0.5) * 0.6, pv = (r() - 0.5) * 0.8
    const outside = pu < pane.u0 - fine || pu > pane.u1 + fine || pv < pane.v0 - fine || pv > pane.v1 + fine
    if (outside) assert.equal(wireCoverage(pu, pv, pane, fine), 0)
  }
  // Square on to the left edge, halfway up: rod, then the first diamonds.
  const rod = WIRE.gauge * WIRE.rod
  assert.ok(wireCoverage(pane.u0 + rod / 2, 0.0123, pane, fine) > 0.99)
  assert.equal(wireCoverage(pane.u0 - fine, 0.0123, pane, fine), 0)
  // Bars split the lights: between two panes there is no wire at all.
  const [left, right] = fitted[0].panes
  const between = (left.u1 + right.u0) / 2
  assert.equal(wireCoverage(between, (left.v0 + left.v1) / 2, left, fine), 0)
  assert.equal(wireCoverage(between, (left.v0 + left.v1) / 2, right, fine), 0)
}

// Distance filtering. The filter is exact in the mean at every scale ...
const duty = 2 * strandHalf
for (const footprint of [0.01, 0.07, 0.2, 0.33, 0.5, 0.8, 1, 3, 9]) {
  let sum = 0
  const steps = 4000
  for (let i = 0; i < steps; i++) sum += strandCoverage(i / steps, strandHalf, footprint)
  assert.ok(near(sum / steps, duty, 2e-3), `${footprint}: ${sum / steps} against ${duty}`)
}
// ... sharp when resolved, and flat once the cells are under a pixel.
assert.ok(near(strandCoverage(0, strandHalf, 1e-5), 1, 1e-9))
assert.equal(strandCoverage(0.5, strandHalf, 1e-5), 0)
for (let x = 0; x < 1; x += 0.013) assert.ok(near(strandCoverage(x, strandHalf, FILTER.settled), duty, 1e-12))
// A pan across a tilted pane can leave one diagonal better sampled than
// the other. Once either is unresolved the whole mesh should be uniform.
for (const [fa, fb] of [[1, 0.52], [0.61, 1.1]]) {
  for (let step = 0; step < 100; step++) {
    const value = diamondCoverage(step * 0.017, -step * 0.013, fa, fb)
    assert.ok(near(value, 2 * duty - duty * duty, 1e-12))
  }
}
assert.ok(wireFade(FILTER.resolved) === 0 && wireFade(FILTER.settled) === 1)
for (let fp = 0, last = 1; fp < 8; fp += 0.05) {
  const o = wireOpacity(fp)
  assert.ok(o <= last + 1e-12 && o > 0.1)
  last = o
}

/** One row of pixels across a pane square on, the camera panned by `shift`
 * of a pixel, as the bodycam draws it (68 degrees over 560 rows). */
const row = (distance: number, shift: number, filtered = true) => {
  const metres = pixelMetres(distance, 68 * Math.PI / 180, 560)
  const pane: Pane = { u0: -10, v0: -10, u1: 10, v1: 10 }
  return Array.from({ length: 96 }, (_, i) => {
    const pu = (i + shift) * metres + 0.0037, pv = 0.0119
    if (filtered) return wireCoverage(pu, pv, pane, metres) * wireOpacity(metres * (1 / WIRE.across + 1 / WIRE.tall))
    const [a, b] = lattice(pu, pv)
    const on = (x: number) => Math.abs(x - Math.round(x)) < strandHalf
    return on(a) || on(b) ? 1 : 0
  })
}
/** Worst mean change per pixel between consecutive steps of a slow pan. */
function crawl(distance: number, filtered = true) {
  let worst = 0
  let last = row(distance, 0, filtered)
  for (let step = 1; step <= 24; step++) {
    const next = row(distance, step / 24, filtered)
    worst = Math.max(worst, next.reduce((sum, c, i) => sum + Math.abs(c - last[i]), 0) / next.length)
    last = next
  }
  return worst
}
// Close up the diamonds are open and the wire is crisp.
{
  const close = row(0.7, 0)
  assert.ok(Math.max(...close) > 0.75, `${Math.max(...close)}`)
  assert.ok(close.filter(c => c < 0.03).length / close.length > 0.6)
}
// Far away it is an even veil, and fainter: it goes into the dark.
for (const distance of [9, 14, 22]) {
  const veil = row(distance, 0)
  assert.ok(Math.max(...veil) - Math.min(...veil) < 0.02, `${distance} m is not settled`)
  assert.ok(Math.max(...veil) < 0.6 * Math.max(...row(0.7, 0)))
}
// No crawl at any range during a pan; a point-sampled lattice would sparkle.
for (const distance of [0.6, 1, 2, 3, 4, 6, 8, 12, 18]) {
  const ours = crawl(distance)
  assert.ok(ours < 0.015, `${distance} m crawls by ${ours}`)
  if (distance >= 4) assert.ok(crawl(distance, false) > 4 * ours + 0.02, `${distance} m reference`)
}
// Fade sets in where a diamond shrinks to a few pixels across.
{
  const cells = (distance: number) => pixelMetres(distance, 68 * Math.PI / 180, 560) * (1 / WIRE.across + 1 / WIRE.tall)
  assert.equal(wireFade(cells(1.5)), 0)
  assert.equal(wireFade(cells(10)), 1)
  assert.ok(smoothstep(0, 1, 0.5) === 0.5)
}
console.log(`doorWire: ok, ${fitted.length} leaves, ${fitted.reduce((n, f) => n + f.panes.length, 0)} panes, ${sheet.index.length / 3} triangles`)
