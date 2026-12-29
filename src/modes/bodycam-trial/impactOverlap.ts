// One fatal hit can leave two marks on the same wall. The wall stain module
// prints a flat plane at the impact the moment the shot lands, and the blood
// spatter module moulds its own stains onto the set a fraction of a second
// later, as each thrown drop arrives. Where both sit on the same spot the
// centre is printed twice, darker than either, and the two transparent layers
// trade places in the sort as the camera sweeps, which shimmers at the edges.
//
// This file decides, with plain numbers only, when the spatter has taken the
// stain's place: fresh spatter from that shot, lying on the stain's own face,
// opaque over its centre. No three import, so node can test it.
// Metres, seconds, world or spatter-local space (both inputs in the same one).

export type Vec3 = readonly [number, number, number]

export const OVERLAP = {
  /** Seconds after the shot that a landing still counts as thrown by it.
   * Drops reach the floor in about half a second, a few frames later when the
   * spatter module throttles its landings. */
  freshWindow: 2.5,
  /** Landings are stamped with the frame time, the shot with the input time. */
  bornSlack: 1e-3,
  /** Metres either side of the stain's plane that still count as its face.
   * Spatter is lifted under a millimetre. A rib or rail in front of the panel
   * stands several centimetres proud and is a different face. */
  planeGap: 0.015,
  /** Cosine between the stain's normal and a spatter triangle's. */
  facing: 0.96,
  /** Only marks this far from vertical are wall marks. */
  wallTilt: 0.35,
  /** The disc tested around the centre, as a share of the stain's radius.
   * Wide enough that one fine speck over the exact centre does not count. */
  sampleShare: 0.14,
  minSample: 0.02,
  /** Mean visible opacity over the disc that hides the stain, and the lower
   * one that brings it back, so the decision cannot chatter. */
  hideAt: 0.6,
  showBelow: 0.35,
  /** A mark first seen this soon after a shot belongs to that shot. */
  attachWindow: 0.25,
}
export type OverlapTuning = typeof OVERLAP

/** Where a stain plane sits. `right` and `up` span its face, `radius` its reach. */
export interface MarkPose {
  centre: Vec3
  normal: Vec3
  right: Vec3
  up: Vec3
  radius: number
}

/** The spatter's loose triangles, three vertices each, as uploaded. */
export interface SpatterSnapshot {
  positions: ArrayLike<number>
  uvs: ArrayLike<number>
  /** Seconds, the time each vertex landed. */
  born: ArrayLike<number>
  /** First drawn vertex and how many follow. */
  start?: number
  count: number
}

/** Visible opacity, 0..1, of the spatter sheet at a texture coordinate. */
export type Opacity = (u: number, v: number) => number

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function unit(a: Vec3): Vec3 {
  const size = Math.hypot(a[0], a[1], a[2])
  return size > 1e-12 ? [a[0] / size, a[1] / size, a[2] / size] : [0, 0, 0]
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Wall stains are only printed on near-vertical faces. Leave anything else alone. */
export function isWallMark(pose: MarkPose, tuning: OverlapTuning = OVERLAP): boolean {
  const n = unit(pose.normal)
  return (n[0] !== 0 || n[1] !== 0 || n[2] !== 0) && Math.abs(n[1]) < tuning.wallTilt
    && Number.isFinite(pose.radius) && pose.radius > 0
}

/** The centre, then a ring of eight around it on the stain's face. */
export function samplePoints(pose: MarkPose, tuning: OverlapTuning = OVERLAP): Vec3[] {
  const { centre: c } = pose, r = unit(pose.right), u = unit(pose.up)
  const reach = Math.max(tuning.minSample, tuning.sampleShare * pose.radius)
  const points: Vec3[] = [c]
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, x = Math.cos(a) * reach, y = Math.sin(a) * reach
    points.push([c[0] + r[0] * x + u[0] * y, c[1] + r[1] * x + u[1] * y, c[2] + r[2] * x + u[2] * y])
  }
  return points
}

/** Thrown by the shot that printed the stain, not left from an earlier one. */
export function isFresh(born: number, since: number, tuning: OverlapTuning = OVERLAP): boolean {
  return born >= since - tuning.bornSlack && born <= since + tuning.freshWindow
}

/** How completely fresh spatter on the stain's own face hides its centre,
 * as mean opacity over the sample disc (0 bare, 1 fully covered). Triangles of
 * one landing share its stamp and tile its outline, so a sample on a shared
 * edge takes the strongest of them once. Separate landings layer as alpha.
 * Evicted spatter is zeroed to degenerate triangles, and drops out by itself. */
export function coverage(pose: MarkPose, since: number, spatter: SpatterSnapshot, opacity: Opacity,
  tuning: OverlapTuning = OVERLAP): number {
  const n = unit(pose.normal), c = pose.centre
  const samples = samplePoints(pose, tuning)
  const reach = Math.max(tuning.minSample, tuning.sampleShare * pose.radius) + tuning.planeGap
  const landings = new Map<number, number[]>()
  const { positions: p, uvs, born } = spatter
  const first = Math.max(0, Math.floor(spatter.start ?? 0))
  const last = Math.min(first + Math.max(0, spatter.count), p.length / 3, uvs.length / 2, born.length)
  for (let a = first; a + 2 < last; a += 3) {
    if (!isFresh(born[a], since, tuning)) continue
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2]
    const bx = p[a * 3 + 3], by = p[a * 3 + 4], bz = p[a * 3 + 5]
    const cx = p[a * 3 + 6], cy = p[a * 3 + 7], cz = p[a * 3 + 8]
    // Nowhere near the disc.
    if (Math.min(ax, bx, cx) > c[0] + reach || Math.max(ax, bx, cx) < c[0] - reach
      || Math.min(ay, by, cy) > c[1] + reach || Math.max(ay, by, cy) < c[1] - reach
      || Math.min(az, bz, cz) > c[2] + reach || Math.max(az, bz, cz) < c[2] - reach) continue
    const e1: Vec3 = [bx - ax, by - ay, bz - az], e2: Vec3 = [cx - ax, cy - ay, cz - az]
    const face: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const area2 = dot(face, face)
    if (area2 < 1e-14) continue // evicted, or a sliver
    const f = unit(face)
    // Either winding. A floor, a side wall or a ceiling is a different face.
    if (Math.abs(dot(f, n)) < tuning.facing) continue
    if (Math.abs(dot([c[0] - ax, c[1] - ay, c[2] - az], f)) > tuning.planeGap) continue
    const d11 = dot(e1, e1), d12 = dot(e1, e2), d22 = dot(e2, e2), det = d11 * d22 - d12 * d12
    if (Math.abs(det) < 1e-18) continue
    let layer = landings.get(born[a])
    samples.forEach((s, i) => {
      const w: Vec3 = [s[0] - ax, s[1] - ay, s[2] - az]
      const w1 = dot(w, e1), w2 = dot(w, e2)
      const beta = (d22 * w1 - d12 * w2) / det, gamma = (d11 * w2 - d12 * w1) / det
      const eps = -1e-6
      if (beta < eps || gamma < eps || beta + gamma > 1 - eps) return
      const alpha = 1 - beta - gamma
      const u = alpha * uvs[a * 2] + beta * uvs[a * 2 + 2] + gamma * uvs[a * 2 + 4]
      const v = alpha * uvs[a * 2 + 1] + beta * uvs[a * 2 + 3] + gamma * uvs[a * 2 + 5]
      const k = Math.min(1, Math.max(0, opacity(u, v)))
      if (!layer) landings.set(born[a], layer = samples.map(() => 0))
      layer[i] = Math.max(layer[i], k)
    })
  }
  const clear = samples.map(() => 1)
  for (const layer of landings.values()) layer.forEach((k, i) => { clear[i] *= 1 - k })
  return clear.reduce((sum, k) => sum + 1 - k, 0) / clear.length
}

// ---- reading the spatter sheet ----

/** The spatter sheet is a row of square shapes: splash, streak, mist, runs.
 * Only the first two lie thick enough to stand in for the impact. Mist is a
 * spray of pinpricks and runs creep down over seconds from a thin line. */
export const SHEET_COLUMNS = 4
export const COVERING_COLUMNS: ReadonlySet<number> = new Set([0, 1])

export interface StainSheet { data: ArrayLike<number>; width: number; height: number }

function column(u: number, columns: number) {
  return Math.min(columns - 1, Math.max(0, Math.floor(u * columns)))
}

/** What the spatter shader draws: thickness in alpha through the same ramp.
 * An unfamiliar sheet is trusted by its alpha alone. */
export function sheetOpacity({ data, width, height }: StainSheet): Opacity | undefined {
  if (!(width > 0 && height > 0) || data.length < width * height * 4) return undefined
  const columns = Math.max(1, Math.round(width / height))
  const known = columns === SHEET_COLUMNS
  return (u, v) => {
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0
    if (known && !COVERING_COLUMNS.has(column(u, columns))) return 0
    const x = Math.min(width - 1, Math.floor(u * width)), y = Math.min(height - 1, Math.floor(v * height))
    return 0.96 * smoothstep(0.03, 0.4, data[(y * width + x) * 4 + 3] / 255)
  }
}

/** Without readable pixels: the splash's central bead and the streak's heavy
 * head, as the sheet generator lays them out in each square's -1..1 space. */
export function fallbackOpacity(columns = SHEET_COLUMNS): Opacity {
  return (u, v) => {
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0
    const k = column(u, columns)
    const x = (u * columns - k) * 2 - 1, y = v * 2 - 1
    if (k === 0) return x * x + y * y < 0.34 * 0.34 ? 0.96 : 0
    if (k === 1) return ((x + 0.45) / 0.4) ** 2 + (y / 0.3) ** 2 < 1 ? 0.96 : 0
    return 0
  }
}

// ---- deciding, and owning what was changed ----

/** Hysteresis: hide at `hideAt`, keep hidden down to `showBelow`. */
export function stillCovered(covered: boolean, amount: number | undefined, tuning: OverlapTuning = OVERLAP): boolean {
  if (amount === undefined || !Number.isFinite(amount)) return false
  return amount >= (covered ? tuning.showBelow : tuning.hideAt)
}

/** The shot a newly seen mark belongs to. */
export function markSince(now: number, lastShot: number, tuning: OverlapTuning = OVERLAP): number {
  return now - lastShot >= 0 && now - lastShot <= tuning.attachWindow ? lastShot : now
}

/** Hide only what is visible, show only what this module hid. Anything hidden
 * by someone else stays theirs. */
export function reconcile(visible: boolean, hide: boolean, owned: boolean): { visible: boolean; owned: boolean } {
  if (hide) return visible ? { visible: false, owned: true } : { visible: false, owned }
  return owned && !visible ? { visible: true, owned: false } : { visible, owned: false }
}

export interface Toggle { visible: boolean }

interface Life {
  signature: string
  since: number
  coverage?: number
  covered: boolean
  owned: boolean
}

/** Every wall mark this module is watching, one life per placement. A stain
 * pool reuses its planes, and a new placement starts over visible. */
export class ImpactLedger<T extends Toggle> {
  private lives = new Map<T, Life>()

  get size() { return this.lives.size }
  has(mark: T) { return this.lives.has(mark) }
  since(mark: T) { return this.lives.get(mark)?.since }
  hidden(mark: T) { return this.lives.get(mark)?.owned ?? false }
  /** Marks whose coverage needs working out again. */
  stale(): T[] { return [...this.lives].filter(([, life]) => life.coverage === undefined).map(([mark]) => mark) }

  /** Returns true when this is a new placement: never seen, or moved, reshaped or reparented. */
  observe(mark: T, signature: string, since: number): boolean {
    const life = this.lives.get(mark)
    if (life?.signature === signature) return false
    if (life) this.restore(mark, life)
    this.lives.set(mark, { signature, since, covered: false, owned: false })
    return true
  }

  /** Forget marks that left the scene, giving back anything hidden. */
  retain(present: ReadonlySet<T>) {
    for (const [mark, life] of this.lives) {
      if (present.has(mark)) continue
      this.restore(mark, life)
      this.lives.delete(mark)
    }
  }

  /** The spatter changed. Coverage will be measured again. */
  invalidate() {
    for (const life of this.lives.values()) life.coverage = undefined
  }

  measure(mark: T, amount: number | undefined) {
    const life = this.lives.get(mark)
    if (life) life.coverage = amount ?? -1
  }

  /** Apply the current decision to every mark. With `eligible` false (gore
   * lowered, spatter gone or hidden) everything this module hid comes back. */
  settle(eligible: boolean, tuning: OverlapTuning = OVERLAP) {
    for (const [mark, life] of this.lives) {
      life.covered = eligible && life.coverage !== undefined && life.coverage >= 0
        && stillCovered(life.covered, life.coverage, tuning)
      const next = reconcile(mark.visible, life.covered, life.owned)
      if (mark.visible !== next.visible) mark.visible = next.visible
      life.owned = next.owned
    }
  }

  /** Give back every change and stop watching. */
  release() {
    for (const [mark, life] of this.lives) this.restore(mark, life)
    this.lives.clear()
  }

  private restore(mark: T, life: Life) {
    if (life.owned && !mark.visible) mark.visible = true
    life.owned = life.covered = false
  }
}
