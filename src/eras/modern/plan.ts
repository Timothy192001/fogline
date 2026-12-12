// Genre C6 (pure part): the Plan camera. It rises to 28 m above the player looking down at 60 degrees; drag pans
// inside the claimed area, pinch zooms 0.6x-1.6x; a tap is turned into a ground point and snapped to the 2 m grid.
// Building is allowed only inside the Holdfast and claimed outposts (buildings.ts canPlace checks the footprint).
import type { Area } from './buildings.ts'
import type { Box } from '../../engine/collide.ts'

/** Tim: the Plan camera. height (m), pitch (degrees down), zoom range, pan speed (m per screen height dragged), how much one tap of + / - zooms. */
export const PLAN = { height: 28, pitchDeg: 60, zoomMin: 0.6, zoomMax: 1.6, panPerScreen: 30, orthoPortraitHalfH: 18, tweenSec: 0.6, zoomStep: 1.25 }

export interface PlanCam { x: number; z: number; zoom: number }

/** The union box of the areas you may build in (the pan limit). */
export function bounds(areas: readonly Area[]): Area {
  return areas.reduce((b, a) => ({ x0: Math.min(b.x0, a.x0), x1: Math.max(b.x1, a.x1), z0: Math.min(b.z0, a.z0), z1: Math.max(b.z1, a.z1) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity })
}

export function clampCam(c: PlanCam, areas: readonly Area[]): PlanCam {
  const b = bounds(areas)
  const zoom = Math.min(PLAN.zoomMax, Math.max(PLAN.zoomMin, c.zoom))
  if (!isFinite(b.x0)) return { ...c, zoom }
  return { x: Math.min(b.x1, Math.max(b.x0, c.x)), z: Math.min(b.z1, Math.max(b.z0, c.z)), zoom }
}

/** Drag by (dx, dy) pixels on a screen `h` pixels high. Dragging moves the ground with your finger. */
export function pan(c: PlanCam, dx: number, dy: number, h: number, areas: readonly Area[]): PlanCam {
  const m = (PLAN.panPerScreen / Math.max(1, h)) / c.zoom
  return clampCam({ x: c.x - dx * m, z: c.z - dy * m, zoom: c.zoom }, areas)
}

/** Pinch: distance between fingers went from d0 to d1. */
export function pinch(c: PlanCam, d0: number, d1: number, areas: readonly Area[]): PlanCam {
  if (d0 <= 0) return c
  return clampCam({ ...c, zoom: c.zoom * (d1 / d0) }, areas)
}

/** G2: one tap of the + / - zoom buttons (one-handed: no pinch needed). */
export function zoomStep(c: PlanCam, dir: 1 | -1, areas: readonly Area[]): PlanCam {
  return clampCam({ ...c, zoom: c.zoom * (dir > 0 ? PLAN.zoomStep : 1 / PLAN.zoomStep) }, areas)
}

/** Where the camera sits and looks for this plan view (looking north, -z, down at the pitch). */
export function camPose(c: PlanCam): { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number } } {
  const h = PLAN.height / c.zoom
  const back = h / Math.tan((PLAN.pitchDeg * Math.PI) / 180)
  return { pos: { x: c.x, y: h, z: c.z + back }, look: { x: c.x, y: 0, z: c.z } }
}

/** A ray (origin, direction) meets the ground (y = 0): the point, or null if it points up. */
export function groundHit(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): { x: number; z: number } | null {
  if (d.y >= -1e-6) return null
  const t = -o.y / d.y
  return { x: o.x + d.x * t, z: o.z + d.z * t }
}

/** Is a point inside any buildable area? */
export function inAreas(p: { x: number; z: number }, areas: readonly Area[]): boolean {
  return areas.some((a) => p.x >= a.x0 && p.x <= a.x1 && p.z >= a.z0 && p.z <= a.z1)
}

/** Portrait phones use an orthographic camera: true when taller than wide. */
export function useOrtho(w: number, h: number, touch: boolean): boolean { return touch && h > w }

/** How far (0..1) along pivot -> want the camera can go before it meets a wall taller than the line (2-D slab test). */
/** The third-person camera's wall check (survivor.ts). */
export function clearShare(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, boxes: readonly Box[], pad = 0.25): number {
  let t = 1
  const dx = b.x - a.x, dz = b.z - a.z
  for (const q of boxes) {
    if (q.top < Math.min(a.y, b.y) - 0.1) continue
    let t0 = 0, t1 = 1
    for (const [o, d, lo, hi] of [[a.x, dx, q.minX - pad, q.maxX + pad], [a.z, dz, q.minZ - pad, q.maxZ + pad]] as const) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break } continue }
      let u0 = (lo - o) / d, u1 = (hi - o) / d
      if (u0 > u1) [u0, u1] = [u1, u0]
      t0 = Math.max(t0, u0); t1 = Math.min(t1, u1)
      if (t0 > t1) break
    }
    if (t0 <= t1 && t0 < t && t0 > 0) t = t0
  }
  return Math.max(0.15, t - 0.02)
}
