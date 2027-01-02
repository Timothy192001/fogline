// Pure geometry for fading a lamp's halo behind a passing figure. World
// coordinates in metres, Y up. No three.js, so the tests can run in Node.

export type Vec3 = readonly [number, number, number]

/** A capsule: every point within `radius` of the segment a–b. */
export interface Volume { a: Vec3; b: Vec3; radius: number }

/** Bones at the ends of each compact blocker and its radius. Narrower than
 * the hit capsules, so the cloth reappears beside an arm, not a padded ghost.
 * The head runs on past its bone to the crown. */
export const BLOCKERS: readonly (readonly [from: string, to: string, radius: number])[] = [
  ['neck_01', 'Head', 0.11],
  ['pelvis', 'spine_03', 0.15],
  ['spine_03', 'neck_01', 0.14],
  // The shoulder yoke is what first slides across the cloth in a crossing.
  ['upperarm_l', 'upperarm_r', 0.075],
]
const CROWN = 0.09

/** Head and torso volumes from a rig's bone positions. Missing bones drop
 * only their own volume. */
export function rigVolumes(bone: (name: string) => Vec3 | undefined): Volume[] {
  const volumes: Volume[] = []
  for (const [from, to, radius] of BLOCKERS) {
    const a = bone(from), b = bone(to)
    if (!a || !b) continue
    if (to === 'Head') {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
      const length = Math.hypot(dx, dy, dz) || 1
      const s = CROWN / length
      volumes.push({ a, b: [b[0] + dx * s, b[1] + dy * s, b[2] + dz * s], radius })
    } else volumes.push({ a, b, radius })
  }
  return volumes
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** Closest distance between segment p (eye to p0 + (p1 - p0) * limit) and
 * segment q, plus the parameter along p where it occurs. */
export function segmentGap(p0: Vec3, p1: Vec3, q0: Vec3, q1: Vec3, limit = 1) {
  const d1x = p1[0] - p0[0], d1y = p1[1] - p0[1], d1z = p1[2] - p0[2]
  const d2x = q1[0] - q0[0], d2y = q1[1] - q0[1], d2z = q1[2] - q0[2]
  const rx = p0[0] - q0[0], ry = p0[1] - q0[1], rz = p0[2] - q0[2]
  const a = d1x * d1x + d1y * d1y + d1z * d1z
  const e = d2x * d2x + d2y * d2y + d2z * d2z
  const f = d2x * rx + d2y * ry + d2z * rz
  const hi = clamp01(limit)
  let s = 0, t = 0
  if (a < 1e-12 && e < 1e-12) {
    s = t = 0
  } else if (a < 1e-12) {
    t = clamp01(f / e)
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz
    if (e < 1e-12) {
      s = Math.min(hi, clamp01(-c / a))
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z
      const denom = a * e - b * b
      s = denom > 1e-12 ? Math.min(hi, clamp01((b * f - c * e) / denom)) : 0
      t = (b * s + f) / e
      if (t < 0) {
        t = 0
        s = Math.min(hi, clamp01(-c / a))
      } else if (t > 1) {
        t = 1
        s = Math.min(hi, clamp01((b - c) / a))
      }
    }
  }
  const x = rx + d1x * s - d2x * t, y = ry + d1y * s - d2y * t, z = rz + d1z * s - d2z * t
  return { distance: Math.hypot(x, y, z), s }
}

/** Soft edge, as a fraction of each blocker's radius. A ray grazing the
 * silhouette lets some light past, so the fade has no hard step. */
const INNER = 0.8, OUTER = 1.2

/** How much of one sight line from the eye to the shade is clear, 0..1.
 * Only the part between the camera and the near rim of the shade counts:
 * a figure behind the lamp, or behind the camera, never hides it. */
export function sightClearance(eye: Vec3, target: Vec3, volumes: readonly Volume[], inset = 0) {
  const length = Math.hypot(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2])
  const limit = length > 0 ? (length - inset) / length : 0
  if (limit <= 0) return 1
  let clear = 1
  for (const { a, b, radius } of volumes) {
    const { distance } = segmentGap(eye, target, a, b, limit)
    const x = clamp01((distance - INNER * radius) / ((OUTER - INNER) * radius))
    clear = Math.min(clear, x * x * (3 - 2 * x))
    if (!clear) break
  }
  return clear
}

/** Sample points across the cloth, in shade widths: columns staggered in
 * height so a shoulder sweeping sideways uncovers the shade a step at a time. */
export const SAMPLES: readonly (readonly [x: number, y: number])[] = [
  [0, 0], [0.16, 0.1], [-0.16, -0.1], [0.32, -0.08], [-0.32, 0.08], [0.45, 0.03], [-0.45, -0.03],
]

/** Fraction of the shade the camera can still see past the figures, 0..1.
 * `across` and `up` are unit vectors spanning the shade's face. */
export function shadeOpen(eye: Vec3, centre: Vec3, across: Vec3, up: Vec3, width: number,
  volumes: readonly Volume[]) {
  if (!volumes.length || !(width > 0)) return 1
  let sum = 0
  for (const [u, v] of SAMPLES) {
    const x = u * width, y = v * width
    const target: Vec3 = [
      centre[0] + across[0] * x + up[0] * y,
      centre[1] + across[1] * x + up[1] * y,
      centre[2] + across[2] * x + up[2] * y,
    ]
    // Stop at the near rim of the cloth, as the room sight test does.
    sum += sightClearance(eye, target, volumes, width * 0.5)
  }
  return sum / SAMPLES.length
}

/** Unit horizontal vector across the line of sight from eye to centre. */
export function acrossSight(eye: Vec3, centre: Vec3): Vec3 {
  const dx = centre[0] - eye[0], dz = centre[2] - eye[2]
  const length = Math.hypot(dx, dz)
  return length > 1e-9 ? [-dz / length, 0, dx / length] : [1, 0, 0]
}

/** Smallest halo, relative to its usual size, while any cloth still shows. */
export const NARROWEST = 0.55

/** Opacity and size multipliers for the halo when `open` of the cloth shows.
 * The warm fringe narrows with the cloth and the floating glow goes entirely
 * once the shade is hidden. Fully open leaves the halo exactly as it was. */
export function haloResponse(open: number) {
  const x = clamp01(open)
  if (x >= 1) return { opacity: 1, scale: 1 }
  if (x <= 0) return { opacity: 0, scale: NARROWEST }
  return { opacity: x ** 1.3, scale: NARROWEST + (1 - NARROWEST) * x }
}

/** Seconds for the fade to cover most of a change. Quick enough to track a
 * sprinting shoulder, slow enough to hide the steps between sample rays. */
export const FADE = 0.045

/** Ease the shown fraction toward the measured one. Settles exactly. */
export function easeOpen(current: number, target: number, dt: number) {
  if (!(dt > 0)) return current
  const next = target + (current - target) * Math.exp(-dt / FADE)
  return Math.abs(next - target) < 0.004 ? target : next
}
