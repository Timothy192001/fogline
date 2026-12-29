// A spent magazine falling out of the pistol and coming to rest on the tiles.
// Metres, seconds and radians, Y up. No three import, so node can test it.
export const DROP = {
  /** Fractions of the reload, matched to the pistol's hands: the old magazine
   * leaves the well, then the next one comes up in the support hand. */
  release: 0.16,
  fresh: 0.4,
  /** Half extents of the magazine about its centre: width, length, depth. */
  half: [0.017, 0.052, 0.025],
  gravity: 9.81,
  bounce: 0.34,
  /** Clear of the hall's ribs and end walls by the magazine's own length. */
  wall: 1.98,
  near: 4.9,
  far: -7.9,
  kept: 8, // on the floor before the oldest is picked up again
} as const

const STEP = 1 / 240

/** Called after both pistols pose. The viewmodel shows its loose magazine on
 * every frame of the fall. Take its first pose for physics and suppress the
 * camera-bound copy for the rest of that fall. Only the solo pistol needs
 * the fixed release fraction. */
export function takeDrop<T extends { visible: boolean }>(due: boolean, done: number, held: T, loose?: T): T | undefined {
  if (!loose) return due && done >= DROP.release ? held : undefined
  if (!loose.visible) return
  loose.visible = false
  return due ? loose : undefined
}

export type Vec = [number, number, number]
export type Quat = [x: number, y: number, z: number, w: number]

export interface Spent {
  at: Vec
  velocity: Vec
  turn: Quat
  /** World-space angular velocity. */
  spin: Vec
  floor: number
  /** Seconds since the release, and at the first touch of the floor. */
  age: number
  landed: number | null
  resting: boolean
  /** Simulation time not yet stepped. */
  owed: number
}

function rotate([x, y, z, w]: Quat, v: Vec): Vec {
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
  return [
    v[0] + w * tx + y * tz - z * ty,
    v[1] + w * ty + z * tx - x * tz,
    v[2] + w * tz + x * ty - y * tx,
  ]
}

/** Turn about a world axis. The length of the vector is the angle. */
function turnBy(q: Quat, by: Vec): Quat {
  const angle = Math.hypot(...by)
  if (angle < 1e-9) return q
  const s = Math.sin(angle / 2) / angle, w = Math.cos(angle / 2)
  const [x, y, z] = by.map(v => v * s)
  const out: Quat = [
    w * q[0] + x * q[3] + y * q[2] - z * q[1],
    w * q[1] - x * q[2] + y * q[3] + z * q[0],
    w * q[2] + x * q[1] - y * q[0] + z * q[3],
    w * q[3] - x * q[0] - y * q[1] - z * q[2],
  ]
  const size = Math.hypot(...out)
  return out.map(v => v / size) as Quat
}

/** How far the lowest corner reaches below the centre. */
export function reach(turn: Quat): number {
  return DROP.half.reduce((sum, half, i) => {
    const axis: Vec = [0, 0, 0]
    axis[i] = half
    return sum + Math.abs(rotate(turn, axis)[1])
  }, 0)
}

/** 1 when it lies flat on one of its two broad sides. */
export const flatness = (turn: Quat) => Math.abs(rotate(turn, [1, 0, 0])[1])

/** Let go of a seated magazine. It slides out along the grip, with whatever
 * speed the player has, and the wrist throws it a little way ahead. */
export function release(at: Vec, turn: Quat, carried: { x: number; z: number }, facing: { x: number; z: number },
  floor: number, random: () => number): Spent {
  const out = rotate(turn, [0, -0.7, 0])
  const flick = 0.7 + 0.8 * random(), aside = 0.9 * random() - 0.6
  // End over end, away from the player, and never square to the hall.
  const tumble = 3.5 + 3 * random(), stray = 2 * random() - 1
  return {
    at: [...at], turn: [...turn],
    velocity: [out[0] + carried.x + facing.x * flick - facing.z * aside, Math.min(-0.35, out[1]), out[2] + carried.z + facing.z * flick + facing.x * aside],
    spin: [facing.z * tumble + 1.5 * stray, 2.4 * stray, -facing.x * tumble + 1.5 * stray],
    floor, age: 0, landed: null, resting: false, owed: 0,
  }
}

function step(o: Spent) {
  const { at, velocity: v, spin } = o
  o.age += STEP
  v[1] -= DROP.gravity * STEP
  for (let i = 0; i < 3; i++) at[i] += v[i] * STEP
  o.turn = turnBy(o.turn, spin.map(s => s * STEP) as Vec)

  if (Math.abs(at[0]) > DROP.wall) {
    at[0] = Math.sign(at[0]) * DROP.wall
    v[0] *= -DROP.bounce
  }
  if (at[2] > DROP.near || at[2] < DROP.far) {
    at[2] = Math.min(DROP.near, Math.max(DROP.far, at[2]))
    v[2] *= -DROP.bounce
  }

  const low = o.floor + reach(o.turn)
  if (at[1] > low) return
  at[1] = low
  o.landed ??= o.age
  const impact = -v[1]
  if (impact > 0.35) {
    // A corner strikes first: part of the fall comes back as a kick and a
    // different tumble, and the tile takes some of the slide.
    v[1] = impact * DROP.bounce
    v[0] *= 0.72
    v[2] *= 0.72
    spin[0] = 0.55 * spin[0] + 2.2 * v[2]
    spin[1] = 0.7 * spin[1] + 1.4 * impact
    spin[2] = 0.55 * spin[2] - 2.2 * v[0]
    return
  }
  v[1] = 0
  // Sliding and spinning on its face, both worn down by the grit.
  const speed = Math.hypot(v[0], v[2]), drag = speed > 0 ? Math.max(0, 1 - 3.4 * STEP / speed) : 0
  v[0] *= drag
  v[2] *= drag
  const calm = Math.exp(-14 * STEP)
  spin[0] *= calm
  spin[1] *= Math.exp(-5 * STEP)
  spin[2] *= calm
  // Too narrow to stand, so it topples onto the nearer broad side.
  let side = rotate(o.turn, [1, 0, 0])
  if (side[1] < 0) side = side.map(s => -s) as Vec
  const lean = Math.hypot(side[0], side[2]), angle = Math.atan2(lean, side[1])
  if (lean > 1e-6) {
    const fall = Math.min(angle, (2.5 + 9 * Math.sin(Math.min(angle, Math.PI / 2))) * STEP)
    o.turn = turnBy(o.turn, [-side[2] / lean * fall, 0, side[0] / lean * fall])
  }
  at[1] = o.floor + reach(o.turn)
  if (drag === 0 && angle < 0.002 && Math.abs(spin[1]) < 0.05) {
    o.resting = true
    v.fill(0)
    spin.fill(0)
  }
}

/** Fixed steps, so it lands in the same place at any frame rate. */
export function fall(o: Spent, dt: number) {
  if (o.resting || dt <= 0) return
  o.owed += dt
  while (o.owed >= STEP && !o.resting) {
    o.owed -= STEP
    step(o)
  }
}
