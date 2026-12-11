// The lookout and its searchlight (Step 79): a raised lookout behind the fire trench with a hand-cranked lamp. While
// it has power (Hold the Line: the generator; Last Stand: fuel, used at dawn) the beam sweeps no-man's-land; a zombie
// it falls on is marked for a moment, through the fog, and a Stalker caught in it backs off. Work the crank on the
// trench's back wall and the beam goes where you look. Plain code: no three, no page.

/** Tim: change these. */
export const SEARCHLIGHT = {
  /** The lookout: x along the line, how far behind the back wall (m), the lamp's height above the ground. */
  x: 3.5,
  behind: 1.1,
  lampY: 4.6,
  /** The beam: half-angle (radians), reach (m), brightness. */
  angle: 0.17,
  range: 95,
  intensity: 900,
  /** On its own: the beam sweeps this far either side (m) at `sweepZ` m out, once every `sweepSec` s. */
  sweepX: 45,
  sweepZ: [-22, -55] as [number, number],
  sweepSec: 26,
  /** How long a zombie stays marked after the beam leaves it (s). */
  revealFor: 1.6,
  /** Last Stand: fuel used for a night the light was on. */
  fuelPerNight: 1,
  /** How near the crank (m) you must be; walking further lets it go. */
  reach: 1.3,
  leave: 1.8,
}

export interface V3 { x: number; y: number; z: number }

/** Is `p` inside the beam from `lamp` along unit `dir`? */
export function inBeam(lamp: V3, dir: V3, p: V3, angle = SEARCHLIGHT.angle, range = SEARCHLIGHT.range): boolean {
  const dx = p.x - lamp.x, dy = p.y - lamp.y, dz = p.z - lamp.z
  const along = dx * dir.x + dy * dir.y + dz * dir.z
  if (along <= 0 || along > range) return false
  const d = Math.hypot(dx, dy, dz)
  return along / d >= Math.cos(angle)
}

/** Where the sweeping beam points at time `t` (s): a slow figure along the field. */
export function sweepAt(t: number): { x: number; z: number } {
  const S = SEARCHLIGHT, a = (t / S.sweepSec) * Math.PI * 2
  const k = (Math.sin(a * 0.5 + 1) + 1) / 2
  return { x: S.x + Math.sin(a) * S.sweepX, z: S.sweepZ[0] + (S.sweepZ[1] - S.sweepZ[0]) * k }
}

/** Unit direction from `a` to `b`. */
export function dirTo(a: V3, b: V3): V3 {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = Math.hypot(x, y, z) || 1
  return { x: x / l, y: y / l, z: z / l }
}
