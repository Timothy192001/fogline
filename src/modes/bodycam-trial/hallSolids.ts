// What a falling body can land against. Metres, Y up. No three import, so
// node can test it. The engine's ragdoll only knows about the ground.
import { DOORS, HALL, RIBS, wallPanels } from './asylum.ts'

export interface Solid { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }

/** Speed kept along a surface by a part that is pressed against it, per step. */
const SLIDE = 0.8
/** Half thickness of the body around the ragdoll's points: pelvis, chest,
 * neck and head come first in its list, then the limbs. */
const TRUNK = 4, TRUNK_RADIUS = 0.13, LIMB_RADIUS = 0.07

/** The faces of the corridor within reach of a body, from the same layout that
 * draws it. Open doorways are left open. */
export function hallSolids(): Solid[] {
  const solids: Solid[] = []
  const { wall, height, near, far, end } = HALL
  const thick = 0.12, panelling = 0.05
  for (const side of [-1, 1]) {
    const across = (from: number, to: number) => ({ x0: Math.min(side * from, side * to), x1: Math.max(side * from, side * to) })
    const open = DOORS.filter(d => d.side === side && d.ajar)
    for (const p of wallPanels(end, near, height, open)) {
      solids.push({ ...across(wall - panelling, wall + thick), y0: p.bottom, y1: p.top, z0: p.from, z1: p.to })
    }
    for (const z of RIBS) solids.push({ ...across(2.05, wall + thick), y0: 0, y1: height, z0: z - 0.1, z1: z + 0.1 })
  }
  // Shut behind the player's start, standing open at the far end.
  solids.push({ x0: -wall, x1: wall, y0: 0, y1: height, z0: near - panelling, z1: near + thick })
  for (const p of wallPanels(-wall, wall, height, [{ at: 0, width: 1.72, height: 2.76 }])) {
    solids.push({ x0: p.from, x1: p.to, y0: p.bottom, y1: p.top, z0: far - thick, z1: far + panelling })
  }
  // Radiators.
  for (const [side, z] of [[1, -1.25], [-1, 1.05]]) {
    solids.push({ x0: side * 2.09 - 0.07, x1: side * 2.09 + 0.07, y0: 0, y1: 0.75, z0: z - 0.4, z1: z + 0.4 })
  }
  return solids
}

export interface WallHit { x: number; y: number; z: number; speed: number }

/** Move every point out of the solids by the shortest way. `now` and `last`
 * are xyz positions one step apart, so the difference is the velocity: what
 * went into the surface is lost, and the rest drags along it. */
export function settle(now: Float32Array, last: Float32Array, solids: readonly Solid[]): WallHit | undefined {
  let hit: WallHit | undefined
  for (let i = 0; i < now.length; i += 3) {
    const r = i < TRUNK * 3 ? TRUNK_RADIUS : LIMB_RADIUS
    for (const s of solids) {
      const x = now[i], y = now[i + 1], z = now[i + 2]
      if (x <= s.x0 - r || x >= s.x1 + r || z <= s.z0 - r || z >= s.z1 + r || y <= s.y0 || y >= s.y1) continue
      const out = [s.x0 - r - x, s.x1 + r - x, s.z0 - r - z, s.z1 + r - z]
      let k = 0
      for (let n = 1; n < 4; n++) if (Math.abs(out[n]) < Math.abs(out[k])) k = n
      const axis = k < 2 ? 0 : 2
      // Read the incoming normal speed before the solver cancels it. Verlet
      // positions are one fixed 60 Hz step apart even on slow render frames.
      if (i < TRUNK * 3) {
        const inward = (now[i + axis] - last[i + axis]) * (k % 2 ? -1 : 1)
        // A point already pressed against the face can slide or be pushed
        // back inside by a joint constraint. Only count a fresh crossing.
        if (inward > Math.abs(out[k]) + 1e-5 && inward * 60 > (hit?.speed ?? 0.85)) {
          hit = {
            x: Math.max(s.x0, Math.min(s.x1, x)), y,
            z: Math.max(s.z0, Math.min(s.z1, z)), speed: inward * 60,
          }
        }
      }
      now[i + axis] += out[k]
      last[i + axis] = now[i + axis]
      for (const along of [1, 2 - axis]) last[i + along] = now[i + along] - (now[i + along] - last[i + along]) * SLIDE
    }
  }
  return hit
}
