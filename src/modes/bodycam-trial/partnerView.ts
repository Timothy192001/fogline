// Bodycam Trial (pillar 8): pure helpers for how the partner's light and tag
// read on the player's camera. No three, no DOM.

export interface Vec3 { x: number; y: number; z: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The partner's lamp seen from the player. `dir` is the unit beam
 * direction, `toCamera` the vector lamp -> camera (any length), `half` the
 * spot cone half angle. Returns 0 (looking at the back of the lamp) .. 1
 * (staring straight down the beam). The lens itself glows a little from any
 * angle in front of it, as the reference's distant teammate light does. */
export function glareFacing(dir: Vec3, toCamera: Vec3, half: number): number {
  const len = Math.hypot(toCamera.x, toCamera.y, toCamera.z)
  if (len < 1e-6) return 1
  const cos = (dir.x * toCamera.x + dir.y * toCamera.y + dir.z * toCamera.z) / len
  const hot = smoothstep(Math.cos(half * 1.9), Math.cos(half * 0.35), cos)
  const lens = smoothstep(-0.05, 0.6, cos)
  return clamp(0.82 * hot + 0.18 * lens, 0, 1)
}

/** How deep the camera sits inside the visible cone: 0 outside, 1 on the axis.
 * The shell mesh would wrap the lens of the camera, so the volume fades and
 * the glare takes over. */
export function cameraInCone(apex: Vec3, dir: Vec3, half: number, length: number, camera: Vec3): number {
  const vx = camera.x - apex.x, vy = camera.y - apex.y, vz = camera.z - apex.z
  const along = vx * dir.x + vy * dir.y + vz * dir.z
  if (along <= 0 || along > length * 1.1) return 0
  const radial = Math.hypot(vx - dir.x * along, vy - dir.y * along, vz - dir.z * along)
  const edge = Math.tan(half) * along + 0.15
  return 1 - smoothstep(edge * 0.4, edge * 1.15, radial)
}

/** Light intensity scale for a lamp facing a nearby wall: dim it a little
 * up close so the hot spot never whites out. Distances in metres. */
export function bounceBoost(hitDistance: number): number {
  return 0.6 + 0.4 * smoothstep(0.4, 3, hitDistance)
}

export interface Rect { left: number; top: number; width: number; height: number }

/** Pixel rectangle around projected NDC points (x right, y up, -1..1).
 * Returns null if nothing is on screen or it is a speck. */
export function tagRect(points: { x: number; y: number }[], width: number, height: number): Rect | null {
  if (!points.length || !(width > 0 && height > 0)) return null
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const p of points) {
    const px = (1 + p.x) * width / 2, py = (1 - p.y) * height / 2
    x0 = Math.min(x0, px); x1 = Math.max(x1, px)
    y0 = Math.min(y0, py); y1 = Math.max(y1, py)
  }
  if (x1 < 0 || x0 > width || y1 < 0 || y0 > height) return null
  const w = x1 - x0, h = y1 - y0
  if (w < 8 || h < 18 || w > width * 1.6 || h > height * 3) return null
  return { left: x0, top: y0, width: w, height: h }
}

/** Ease a screen box toward a new one; snaps across cuts. */
export function followRect(prev: Rect | null, next: Rect, dt: number): Rect {
  if (!prev) return next
  const jump = Math.hypot(next.left - prev.left, next.top - prev.top) / Math.max(1, Math.min(prev.width, next.width))
  if (jump > 0.8 || dt > 0.2) return next
  const k = 1 - Math.exp(-Math.max(0, dt) * 26)
  return {
    left: prev.left + (next.left - prev.left) * k,
    top: prev.top + (next.top - prev.top) * k,
    width: prev.width + (next.width - prev.width) * k,
    height: prev.height + (next.height - prev.height) * k,
  }
}
