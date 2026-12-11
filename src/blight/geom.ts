// Small geometry helpers for melee (pure maths on {x,y,z}, testable without three.js).
export interface P3 { x: number; y: number; z: number }

/** Closest distance between segments p1-q1 and p2-q2 (Ericson, Real-Time Collision Detection 5.1.9). */
export function segSegDist(p1: P3, q1: P3, p2: P3, q2: P3): number {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z
  const d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z
  const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz
  let s: number, t: number
  const EPS = 1e-9
  if (a <= EPS && e <= EPS) { s = t = 0 }
  else if (a <= EPS) { s = 0; t = clamp01(f / e) }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz
    if (e <= EPS) { t = 0; s = clamp01(-c / a) }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b
      s = den !== 0 ? clamp01((b * f - c * e) / den) : 0
      t = (b * s + f) / e
      if (t < 0) { t = 0; s = clamp01(-c / a) } else if (t > 1) { t = 1; s = clamp01((b - c) / a) }
    }
  }
  const x = p1.x + d1x * s - (p2.x + d2x * t), y = p1.y + d1y * s - (p2.y + d2y * t), z = p1.z + d1z * s - (p2.z + d2z * t)
  return Math.sqrt(x * x + y * y + z * z)
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
