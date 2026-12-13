// Where the scanned forest-floor pieces (townscans.ts) lie, and which of them are drawn. Pure, for the tests.

export type Spot = { x: number; z: number; yaw: number; s: number }

/** The spots of `list` to draw for a camera at (cx, cz) looking along (fx, fz) (unit): within `radius`, in front
 *  of the camera or within `behind` of it, nearest first, at most `cap`. Pure, for the tests. */
export function pickNear(list: Spot[], cx: number, cz: number, fx: number, fz: number, radius: number, behind: number, cap: number): Spot[] {
  const r2 = radius * radius, b2 = behind * behind, hits: { s: Spot; d: number }[] = []
  for (const s of list) {
    const dx = s.x - cx, dz = s.z - cz, d = dx * dx + dz * dz
    if (d > r2) continue
    if (d > b2 && dx * fx + dz * fz < -2) continue // behind (a little slack: it is the camera's ground spot, not the eye)
    hits.push({ s, d })
  }
  hits.sort((a, b) => a.d - b.d)
  return hits.slice(0, cap).map((h) => h.s)
}

/** Spots in the wood ring (between woodFrom and woodTo from the middle on either axis), `n` of them. */
export function woodSpots(n: number, seed: number, from: number, to: number, scale: [number, number]): Spot[] {
  let s = seed
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const out: Spot[] = []
  while (out.length < n) {
    const x = (r() * 2 - 1) * to, z = (r() * 2 - 1) * to
    if (Math.max(Math.abs(x), Math.abs(z)) <= from) continue
    out.push({ x, z, yaw: r() * Math.PI * 2, s: scale[0] + r() * (scale[1] - scale[0]) })
  }
  return out
}
