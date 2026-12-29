import assert from 'node:assert/strict'
import {
  ImpactLedger, OVERLAP, coverage, fallbackOpacity, isFresh, isWallMark, markSince, reconcile, samplePoints,
  sheetOpacity, stillCovered, type MarkPose, type SpatterSnapshot, type Vec3,
} from './impactOverlap.ts'

// ---- plain geometry fixtures ----

/** A back wall at z = -5 facing down the hall, +z. */
const WALL: Pick<MarkPose, 'normal' | 'right' | 'up'> = { normal: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] }
const stain = (x: number, y = 1.3, radius = 0.22): MarkPose => ({ ...WALL, centre: [x, y, -5], radius })
const SPLASH = 0, STREAK = 1, MIST = 2, RUNS = 3

class Spatter {
  positions: number[] = []
  uvs: number[] = []
  born: number[] = []
  /** One landing: a quad cut into two triangles, lifted like the real mould. */
  land(at: Vec3, right: Vec3, up: Vec3, width: number, height: number, column: number, born: number, flip = false) {
    const normal: Vec3 = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]]
    const corner = (sx: number, sy: number) => {
      const p = [0, 1, 2].map(k => at[k] + right[k] * sx * width / 2 + up[k] * sy * height / 2 + normal[k] * 0.0008)
      return { p, uv: [((sx + 1) / 2 + column) / 4, (sy + 1) / 2] }
    }
    const a = corner(-1, -1), b = corner(1, -1), c = corner(1, 1), d = corner(-1, 1)
    const tris = flip ? [[a, c, b], [a, d, c]] : [[a, b, c], [a, c, d]]
    for (const tri of tris) for (const { p, uv } of tri) {
      this.positions.push(...p)
      this.uvs.push(...uv)
      this.born.push(born)
    }
    return this
  }
  wall(x: number, y: number, size: number, column: number, born: number, z = -5) {
    return this.land([x, y, z], [1, 0, 0], [0, 1, 0], size, size, column, born)
  }
  /** The ring buffer pushing out its oldest landing zeroes its corners. */
  evict(landing: number) {
    this.positions.fill(0, landing * 18, landing * 18 + 18)
    return this
  }
  get view(): SpatterSnapshot {
    return { positions: this.positions, uvs: this.uvs, born: this.born, count: this.born.length }
  }
}

const opacity = fallbackOpacity()
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e

// ---- delayed arrivals ----
{
  const shot = 4
  const mark = stain(0)
  const spatter = new Spatter()
  assert.equal(coverage(mark, shot, spatter.view, opacity), 0, 'the stain stands alone until the spatter lands')
  // The main drop lands 0.15 s later, a little low of the round's line.
  spatter.wall(0, 1.25, 0.58, SPLASH, shot + 0.15)
  assert.ok(coverage(mark, shot, spatter.view, opacity) > 0.95, 'splash core over the impact')
  // The same landing is not fresh for a stain printed later, nor long after.
  assert.equal(coverage(mark, shot + 0.5, spatter.view, opacity), 0, 'older spatter cannot replace a newer mark')
  const late = new Spatter().wall(0, 1.25, 0.58, SPLASH, shot + OVERLAP.freshWindow + 0.2)
  assert.equal(coverage(mark, shot, late.view, opacity), 0, 'a landing from some later shot')
  assert.ok(isFresh(shot - 0.0005, shot), 'frame stamp a hair before the input stamp')
  assert.ok(!isFresh(shot - 0.1, shot))
  // A heavy streak head counts too, a thin run or a fine mist does not.
  assert.ok(coverage(mark, shot, new Spatter().land([0.27, 1.3, -5], [1, 0, 0], [0, 1, 0], 1.2, 0.5, STREAK, shot + 0.1).view, opacity) > 0.9)
  assert.equal(coverage(mark, shot, new Spatter().wall(0, 1.3, 0.6, MIST, shot + 0.1).view, opacity), 0)
  assert.equal(coverage(mark, shot, new Spatter().wall(0, 1.3, 0.6, RUNS, shot + 0.1).view, opacity), 0)

  // The ledger keeps it visible until the landing, then hides only the plane.
  const plane = { visible: true }
  const ledger = new ImpactLedger<typeof plane>()
  assert.ok(ledger.observe(plane, 'a', shot))
  assert.ok(!ledger.observe(plane, 'a', shot + 0.1), 'same placement on a later frame')
  ledger.measure(plane, coverage(mark, ledger.since(plane)!, new Spatter().view, opacity))
  ledger.settle(true)
  assert.equal(plane.visible, true, 'before the drop arrives')
  ledger.invalidate()
  assert.deepEqual(ledger.stale(), [plane])
  ledger.measure(plane, coverage(mark, ledger.since(plane)!, spatter.view, opacity))
  ledger.settle(true)
  assert.equal(plane.visible, false, 'replaced in the frame the drop lands')
  assert.ok(ledger.hidden(plane))
  ledger.settle(true)
  ledger.settle(true)
  assert.equal(plane.visible, false, 'steady while the overlap lasts')

  // Pushed out of the ring: the zeroed triangles leave, the stain returns.
  spatter.evict(0).evict(1)
  ledger.invalidate()
  ledger.measure(plane, coverage(mark, shot, spatter.view, opacity))
  ledger.settle(true)
  assert.equal(plane.visible, true, 'overlap over, plane back')
  assert.ok(!ledger.hidden(plane))
}

// ---- adjacent hits ----
{
  const a = stain(0), b = stain(0.7)
  const spatter = new Spatter()
    .wall(0.72, 1.24, 0.58, SPLASH, 1.2) // the second shot's main drop, over b
    .wall(0.3, 1.32, 0.18, SPLASH, 1.3) // a small drop of it between the two
  assert.equal(coverage(a, 1, spatter.view, opacity), 0, "the neighbour's spatter is beside a, not over it")
  assert.ok(coverage(b, 1, spatter.view, opacity) > 0.95)
  // a's own spatter landed off to one side: its edge reaches the stain but not the centre.
  spatter.wall(-0.3, 1.3, 0.58, SPLASH, 0.15)
  const edge = coverage(a, 0, spatter.view, opacity)
  assert.ok(edge < OVERLAP.hideAt, `edge contact only (${edge})`)
  // One fine speck exactly on the centre is not a covering.
  const speck = new Spatter().wall(0, 1.3, 0.03, SPLASH, 0.2)
  assert.ok(coverage(a, 0, speck.view, opacity) < OVERLAP.hideAt, 'one speck over the exact centre')
  const ring = samplePoints(a)
  assert.equal(ring.length, 9)
  assert.ok(near(Math.hypot(ring[1][0] - a.centre[0], ring[1][1] - a.centre[1]), OVERLAP.sampleShare * 0.22))
  // Two thin layers stack as alpha.
  const thin = () => 0.5
  const layered = new Spatter().wall(0, 1.3, 0.5, SPLASH, 0.1).wall(0, 1.3, 0.5, SPLASH, 0.2)
  assert.ok(near(coverage(a, 0, layered.view, thin), 0.75))
  assert.ok(near(coverage(a, 0, { ...layered.view, count: 6 }, thin), 0.5), 'only the drawn range counts')
  assert.ok(near(coverage(a, 0, { ...layered.view, start: 6, count: 6 }, thin), 0.5))
}

// ---- floor normals, other faces ----
{
  const mark = stain(0, 0.25) // low on the wall, just above the skirting
  // A drop on the floor right at the foot of a stain on the skirting, its
  // outline reaching under the wall and through the test disc.
  const skirting = stain(0, 0.01)
  const floor = new Spatter().land([0, 0, -5], [1, 0, 0], [0, 0, -1], 0.6, 0.6, SPLASH, 0.4)
  assert.equal(coverage(skirting, 0, floor.view, () => 1), 0, 'floor drops never stand in for a wall mark')
  // Lying on the floor, with its centre inside the disc.
  const onFloor: MarkPose = { centre: [0, 0, -4.8], normal: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1], radius: 0.2 }
  assert.ok(!isWallMark(onFloor), 'a mark facing up is not this module\'s to hide')
  assert.ok(isWallMark(mark))
  assert.ok(!isWallMark({ ...mark, radius: 0 }))
  assert.ok(!isWallMark({ ...mark, normal: [0, 0, 0] }))
  // The side wall in the corner, and a rib 4 cm proud of the panel.
  const side = new Spatter().land([0, 0.25, -5], [0, 0, -1], [0, 1, 0], 0.6, 0.6, SPLASH, 0.1)
  assert.equal(coverage(mark, 0, side.view, opacity), 0, 'perpendicular face')
  const rib = new Spatter().wall(0, 0.25, 0.6, SPLASH, 0.1, -4.96)
  assert.equal(coverage(mark, 0, rib.view, opacity), 0, 'a different face in front')
  // Winding from the mould is the set's own and may run either way.
  const flipped = new Spatter().land([0, 0.25, -5], [1, 0, 0], [0, 1, 0], 0.6, 0.6, SPLASH, 0.1, true)
  assert.ok(coverage(mark, 0, flipped.view, opacity) > 0.95)
  // A wall facing the other way, back to back across a thin partition.
  const behind: MarkPose = { ...mark, centre: [0, 0.25, -5.008], normal: [0, 0, -1], right: [-1, 0, 0] }
  assert.ok(coverage(behind, 0, flipped.view, opacity) > 0.95, 'the face is a plane, either side within the gap')
}

// ---- recycled marks and owned visibility ----
{
  const plane = { visible: true }
  const ledger = new ImpactLedger<typeof plane>()
  const first = stain(0), spatter = new Spatter().wall(0, 1.28, 0.58, SPLASH, 2.2)
  ledger.observe(plane, 'shot 1', 2)
  ledger.measure(plane, coverage(first, 2, spatter.view, opacity))
  ledger.settle(true)
  assert.equal(plane.visible, false)
  // The pool reuses the plane for the ninth stain, elsewhere and later.
  assert.ok(ledger.observe(plane, 'shot 9', 9))
  assert.equal(plane.visible, true, 'reuse gives the flag back before the next draw')
  assert.equal(ledger.since(plane), 9)
  // The old spatter where it now sits is not fresh for the new life.
  ledger.measure(plane, coverage(first, 9, spatter.view, opacity))
  ledger.settle(true)
  assert.equal(plane.visible, true, 'old spatter does not claim the new placement')
  // Same thing through removal: the plane left the scene.
  ledger.measure(plane, 1)
  ledger.settle(true)
  assert.equal(plane.visible, false)
  ledger.retain(new Set())
  assert.equal(plane.visible, true)
  assert.equal(ledger.size, 0)

  // Never show what someone else hid. Never fight an external show either way.
  const theirs = { visible: false }
  ledger.observe(theirs, 'x', 0)
  ledger.measure(theirs, 1)
  ledger.settle(true)
  assert.ok(!ledger.hidden(theirs))
  ledger.measure(theirs, 0)
  ledger.settle(true)
  assert.equal(theirs.visible, false, 'hidden by its owner stays hidden')

  // Gore lowered or spatter gone: everything this module hid comes back.
  const mine = { visible: true }
  ledger.observe(mine, 'y', 0)
  ledger.measure(mine, 1)
  ledger.settle(true)
  assert.equal(mine.visible, false)
  ledger.settle(false)
  assert.equal(mine.visible, true, 'sibling absent or gore below full')
  ledger.settle(true)
  assert.equal(mine.visible, false, 'and hidden again when it returns')
  // Not measurable (not a wall mark): left alone.
  ledger.measure(mine, undefined)
  ledger.settle(true)
  assert.equal(mine.visible, true)
  ledger.measure(mine, 1)
  ledger.settle(true)
  ledger.release()
  assert.equal(mine.visible, true, 'dispose gives every flag back')
  assert.equal(theirs.visible, false)
  assert.equal(ledger.size, 0)
}

// ---- hysteresis and ownership rules ----
{
  assert.equal(stillCovered(false, 0.5), false, 'not enough to hide')
  assert.equal(stillCovered(true, 0.5), true, 'enough to stay hidden')
  assert.equal(stillCovered(true, 0.2), false)
  assert.equal(stillCovered(true, undefined), false)
  assert.equal(stillCovered(false, Number.NaN), false)
  assert.deepEqual(reconcile(true, true, false), { visible: false, owned: true })
  assert.deepEqual(reconcile(false, true, false), { visible: false, owned: false })
  assert.deepEqual(reconcile(false, true, true), { visible: false, owned: true })
  assert.deepEqual(reconcile(false, false, true), { visible: true, owned: false })
  assert.deepEqual(reconcile(false, false, false), { visible: false, owned: false })
  assert.deepEqual(reconcile(true, false, true), { visible: true, owned: false })
  assert.equal(markSince(5.1, 5), 5, 'seen a frame after the shot')
  assert.equal(markSince(7, 5), 7, 'seen long after any shot')
  assert.equal(markSince(4, 5), 4)
}

// ---- reading the sheet ----
{
  // Four 8 px squares. A thick blot in the splash and in the mist, thin in the streak.
  const side = 8, width = side * 4, data = new Uint8Array(width * side * 4)
  const paint = (column: number, alpha: number) => {
    for (let j = 2; j < 6; j++) for (let i = 2; i < 6; i++) data[(j * width + column * side + i) * 4 + 3] = alpha
  }
  paint(SPLASH, 255)
  paint(STREAK, 8)
  paint(MIST, 255)
  const sheet = sheetOpacity({ data, width, height: side })!
  assert.ok(near(sheet(0.125, 0.5), 0.96), 'thick splash centre')
  assert.equal(sheet(0.01, 0.5), 0, 'clear border')
  assert.ok(sheet(0.375, 0.5) < 0.01, 'thin enough to show through')
  assert.equal(sheet(0.625, 0.5), 0, 'mist never covers')
  assert.equal(sheet(1.5, 0.5), 0)
  assert.equal(sheetOpacity({ data: new Uint8Array(4), width, height: side }), undefined, 'short data')
  // An unfamiliar single-square sheet is read by its alpha alone.
  const one = new Uint8Array(4 * 4 * 4).fill(255)
  assert.ok(near(sheetOpacity({ data: one, width: 4, height: 4 })!(0.9, 0.9), 0.96))
  assert.ok(near(opacity(0.125, 0.5), 0.96) && opacity(0.01, 0.01) === 0)
  assert.ok(near(opacity(0.25 + 0.03, 0.5), 0.96), 'streak head at the left of its square')
  assert.equal(opacity(0.25 + 0.22, 0.5), 0, 'streak tail')
  assert.equal(opacity(0.875, 0.5), 0)
  // Through the real path: sheet in, landing over the stain.
  const real = new Spatter().wall(0, 1.3, 0.5, SPLASH, 0.1)
  assert.ok(coverage(stain(0), 0, real.view, sheet) > 0.95)
}

console.log('impactOverlap tests passed')
