// A body has to be pushed up to speed and has to plant a foot to stop or turn.
// Metres, seconds, floor plane. No three import, so node can test it.
export const LEGS = {
  push: 9, // m/s², the first stride from a standstill
  // The push fades towards this speed. Kept above the sprint, or the last
  // tenth of it would take forever.
  fade: 4.5,
  plant: 12, // m/s², a braced foot: braking, and cornering at a run
  settle: 13, // per second, the easing over the last of any change
} as const

const step = 1 / 240

/** Carry `v` towards the wanted velocity by what the legs can do in `dt`. A
 * short nudge still answers at once. Only the big changes take time. */
export function driveLegs(v: { x: number; z: number }, wantX: number, wantZ: number, dt: number): void {
  // Even steps, however long the frame, so 30 and 144 Hz cover the same floor.
  const count = Math.ceil(dt / step - 1e-6), h = dt / count
  for (let i = 0; i < count; i++) {
    const ex = wantX - v.x, ez = wantZ - v.z, error = Math.hypot(ex, ez)
    if (error < 1e-9) break
    const speed = Math.hypot(v.x, v.z)
    // 1 while speeding up along the way it already moves, 0 across or against.
    const along = speed > 1e-6 ? Math.max(0, (ex * v.x + ez * v.z) / (error * speed)) : 1
    const push = LEGS.push * Math.max(0, 1 - speed / LEGS.fade)
    const force = LEGS.plant + (push - LEGS.plant) * along
    const change = Math.min(force * h, error * (1 - Math.exp(-LEGS.settle * h)))
    v.x += ex / error * change
    v.z += ez / error * change
  }
}
