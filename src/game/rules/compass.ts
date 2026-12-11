// The compass strip and the field map (plan Step 82): plain rules, tested. North is toward the enemy (−z), east is
// +x along the line. The strip at the top of the screen shows the half of the compass you're facing, with markers
// for the line, tonight's raid targets (Last Stand) and the Quartermaster's Crate (Hold the Line). The field map is a
// hand-drawn sketch of the line and no-man's-land, north up, with the places you know and where you are.

/** Tim: change these. */
export const COMPASS = {
  /** Degrees across the whole strip (90 either side of straight ahead). */
  span: 180,
  /** Ticks every this many degrees; letters at the eight points. */
  tick: 15,
  points: [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']] as [number, string][],
  /** Show the line marker once you're this far out past the front wall (m). */
  lineFrom: 3,
  /** The part of the world the field map shows (m), and its size in map units (an SVG viewBox). */
  map: { x0: -112, x1: 112, z0: -126, z1: 54, w: 1000, h: 804 },
}

const D = 180 / Math.PI

/** The compass heading (degrees 0..360, 0 = north) you face at view yaw `yaw` (radians; facing −z at 0, turning
 *  left as it grows: forward is (−sin yaw, −cos yaw)). */
export function heading(yaw: number): number {
  return (((-yaw * D) % 360) + 360) % 360
}

/** The compass bearing (degrees 0..360) from (fx, fz) to (tx, tz). */
export function bearing(fx: number, fz: number, tx: number, tz: number): number {
  return (((Math.atan2(tx - fx, -(tz - fz)) * D) % 360) + 360) % 360
}

/** How far right of straight ahead a bearing is (degrees, −180..180). */
export function relative(b: number, head: number): number {
  let r = (((b - head) % 360) + 360) % 360
  if (r > 180) r -= 360
  return r
}

/** Where along the strip (0 = left edge, 1 = right edge) a relative bearing falls; null if it's off the strip. */
export function stripAt(rel: number, span = COMPASS.span): number | null {
  return Math.abs(rel) > span / 2 ? null : 0.5 + rel / span
}

/** The ticks and letters on the strip facing `head`: [position 0..1, letter or '']. */
export function stripMarks(head: number): [number, string][] {
  const out: [number, string][] = []
  for (let b = 0; b < 360; b += COMPASS.tick) {
    const at = stripAt(relative(b, head))
    if (at === null) continue
    out.push([at, COMPASS.points.find(([p]) => p === b)?.[1] ?? ''])
  }
  return out
}

/** A world spot on the field map (map units; north up). */
export function toMap(x: number, z: number): [number, number] {
  const m = COMPASS.map
  return [((x - m.x0) / (m.x1 - m.x0)) * m.w, ((z - m.z0) / (m.z1 - m.z0)) * m.h]
}

/** "40 m" (rounded to 5 m past 50). */
export function distLabel(d: number): string {
  return `${d < 50 ? Math.round(d) : Math.round(d / 5) * 5} m`
}
