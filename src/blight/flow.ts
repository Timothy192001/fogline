// Realism Stage 6 (REALISM_PROGRESS.md): how Blighthold's dead find their way to you around houses and walls.
// A "flow field": the ground near the player is cut into 1 m squares; one search, spreading out from the player,
// writes into every reachable square how far it is from the player by walking. Each of the dead then just steps
// toward the next-closer square, so a hundred of them cost one search, and they go round a house instead of
// walking into it. The search reruns when the player moves to another square (at most a few times a second).
// Squares are blocked where a solid box (house, wall, well...) stands or the ground is too steep to step up
// (the same rules the player walks by: engine/collide.ts). Pure (no Three.js) so it runs in node tests.
import { blocked, STEP, type Walkable } from '../engine/collide.ts'

export const FLOW = {
  /** Square size (m) and how far the field reaches from the player each way (m). */
  cell: 1,
  half: 36,
  /** Body radius used to decide if a square is open (a little under a walker's, so doorways stay open). */
  radius: 0.3,
  /** Rebuild at most this often (s), and only when the player has moved to another square. */
  every: 0.4,
}

const SQ2 = Math.SQRT2
const NB: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]]
const NBX = NB.map((v) => v[0]), NBZ = NB.map((v) => v[1]), NBC = NB.map((v) => v[2] * FLOW.cell)

export class FlowField {
  readonly n: number
  /** Walking distance to the player per square (Infinity: cannot get there). */
  readonly dist: Float32Array
  private open: Uint8Array // per square of the whole map: 0 unknown, 1 open, 2 blocked
  private gnd: Float32Array // per square of the whole map: ground height (NaN until first asked)
  private gw: number
  private gh: number
  private ox = 0
  private oz = 0
  private pcx = NaN
  private pcz = NaN
  private since = Infinity
  private heap: Int32Array
  private lo: Uint8Array
  private lg: Float32Array
  private hn = 0
  /** How many times it has been rebuilt (tests, debug). */
  builds = 0

  private walk: Walkable

  constructor(walk: Walkable) {
    this.walk = walk
    this.n = Math.round((FLOW.half * 2) / FLOW.cell)
    this.dist = new Float32Array(this.n * this.n).fill(Infinity)
    this.gw = Math.ceil((walk.maxX - walk.minX) / FLOW.cell)
    this.gh = Math.ceil((walk.maxZ - walk.minZ) / FLOW.cell)
    this.open = new Uint8Array(this.gw * this.gh)
    this.gnd = new Float32Array(this.gw * this.gh).fill(NaN)
    this.heap = new Int32Array(this.n * this.n * 4)
    this.lo = new Uint8Array(this.n * this.n)
    this.lg = new Float32Array(this.n * this.n)
  }

  /** Keep the field pointing at the player at (px, pz). Cheap when nothing changed. */
  update(px: number, pz: number, dt: number): void {
    this.since += dt
    const cx = Math.floor((px - this.walk.minX) / FLOW.cell), cz = Math.floor((pz - this.walk.minZ) / FLOW.cell)
    if (cx === this.pcx && cz === this.pcz) return
    if (this.since < FLOW.every && !Number.isNaN(this.pcx)) return
    this.since = 0
    this.pcx = cx; this.pcz = cz
    this.build(cx, cz)
  }

  /** Is the map square (gx, gz) walkable? (Worked out once per square, then remembered: the village does not move.) */
  private isOpen(gx: number, gz: number): boolean {
    if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gh) return false
    const i = gz * this.gw + gx
    if (!this.open[i]) {
      const x = this.walk.minX + (gx + 0.5) * FLOW.cell, z = this.walk.minZ + (gz + 0.5) * FLOW.cell
      this.open[i] = blocked(this.walk, x, z, this.walk.ground(x, z), FLOW.radius) ? 2 : 1
    }
    return this.open[i] === 1
  }

  private groundOf(gx: number, gz: number): number {
    const i = gz * this.gw + gx
    let g = this.gnd[i]
    if (Number.isNaN(g)) g = this.gnd[i] = this.walk.ground(this.walk.minX + (gx + 0.5) * FLOW.cell, this.walk.minZ + (gz + 0.5) * FLOW.cell)
    return g
  }

  private build(pcx: number, pcz: number): void {
    const n = this.n, d = this.dist
    this.builds++
    this.ox = pcx - (n >> 1); this.oz = pcz - (n >> 1)
    d.fill(Infinity)
    this.hn = 0
    // start from the player's square, or the open squares next to it (standing by a wall or on a wall walk)
    const seed = (gx: number, gz: number, v: number) => {
      const lx = gx - this.ox, lz = gz - this.oz
      if (lx < 0 || lz < 0 || lx >= n || lz >= n || !this.isOpen(gx, gz)) return
      const i = lz * n + lx
      if (v < d[i]) { d[i] = v; this.push(i) }
    }
    seed(pcx, pcz, 0)
    if (!this.hn) for (let r = 1; r <= 3 && !this.hn; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) seed(pcx + a, pcz + b, Math.hypot(a, b))
    // copy the window's open squares and ground heights into flat arrays (the search reads each many times)
    const lo = this.lo, lg = this.lg
    for (let lz = 0; lz < n; lz++) for (let lx = 0; lx < n; lx++) {
      const gx = lx + this.ox, gz = lz + this.oz, i = lz * n + lx
      lo[i] = this.isOpen(gx, gz) ? 1 : 0
      lg[i] = lo[i] ? this.groundOf(gx, gz) : 0
    }
    // Dijkstra over 8 neighbours; a diagonal only if both straight squares beside it are open (no corner cutting)
    while (this.hn) {
      const i = this.pop()
      const lx = i % n, lz = (i / n) | 0
      const g0 = lg[i], di = d[i]
      for (let k = 0; k < 8; k++) {
        const ax = NBX[k], az = NBZ[k]
        const mx = lx + ax, mz = lz + az
        if (mx < 0 || mz < 0 || mx >= n || mz >= n) continue
        const j = mz * n + mx
        const nd = di + NBC[k]
        if (nd >= d[j] || !lo[j]) continue
        if (ax && az && (!lo[lz * n + mx] || !lo[mz * n + lx])) continue
        if (Math.abs(lg[j] - g0) > STEP) continue // a drop or a bank too high
        d[j] = nd
        this.push(j)
      }
    }
  }

  /** Walking distance from (x, z) to the player (Infinity: outside the field or no way there). */
  distAt(x: number, z: number): number {
    const i = this.index(x, z)
    return i < 0 ? Infinity : this.dist[i]
  }

  /**
   * Which way to walk from (x, z): a unit direction toward a square two steps closer to the player.
   * False when outside the field, cut off, or already at the player's square (then steer straight at them).
   */
  dir(x: number, z: number, out: { x: number; z: number }): boolean {
    const n = this.n
    let i = this.index(x, z)
    if (i < 0 || this.dist[i] < 0.5) return false
    // standing in a blocked square (brushing a wall corner): head for the best open square next to it
    const stuck = !Number.isFinite(this.dist[i])
    let fx = 0, fz = 0 // the first step's direction: look two squares ahead only along a straight run (no corner cutting)
    for (let step = 0; step < (stuck ? 1 : 2); step++) {
      const lx = i % n, lz = (i / n) | 0
      let best = i, bd = this.dist[i], bx = 0, bz = 0
      for (const [ax, az] of NB) {
        const mx = lx + ax, mz = lz + az
        if (mx < 0 || mz < 0 || mx >= n || mz >= n) continue
        const j = mz * n + mx
        if (this.dist[j] < bd) { bd = this.dist[j]; best = j; bx = ax; bz = az }
      }
      if (best === i) { if (stuck) return false; break }
      if (step === 0) { fx = bx; fz = bz } else if (bx !== fx || bz !== fz) break
      i = best
    }
    const tx = this.walk.minX + (this.ox + (i % n) + 0.5) * FLOW.cell, tz = this.walk.minZ + (this.oz + ((i / n) | 0) + 0.5) * FLOW.cell
    const dx = tx - x, dz = tz - z, m = Math.hypot(dx, dz)
    if (m < 1e-4) return false
    out.x = dx / m; out.z = dz / m
    return true
  }

  private index(x: number, z: number): number {
    const lx = Math.floor((x - this.walk.minX) / FLOW.cell) - this.ox, lz = Math.floor((z - this.walk.minZ) / FLOW.cell) - this.oz
    if (lx < 0 || lz < 0 || lx >= this.n || lz >= this.n) return -1
    return lz * this.n + lx
  }

  // a small binary heap of square indices, ordered by dist
  private push(i: number): void {
    const h = this.heap, d = this.dist
    if (this.hn >= h.length) return // cannot happen with the field's size; safe if it ever did
    let k = this.hn++
    h[k] = i
    while (k > 0) {
      const p = (k - 1) >> 1
      if (d[h[p]] <= d[h[k]]) break
      const t = h[p]; h[p] = h[k]; h[k] = t; k = p
    }
  }

  private pop(): number {
    const h = this.heap, d = this.dist
    const top = h[0]
    h[0] = h[--this.hn]
    let k = 0
    for (;;) {
      const l = k * 2 + 1, r = l + 1
      let m = k
      if (l < this.hn && d[h[l]] < d[h[m]]) m = l
      if (r < this.hn && d[h[r]] < d[h[m]]) m = r
      if (m === k) break
      const t = h[m]; h[m] = h[k]; h[k] = t; k = m
    }
    return top
  }
}
