// The ruined farm out in no-man's-land (plan Step 25): plain rules, tested. Its shape, the way in, where
// things inside it go (the Quartermaster's Crate, a weapon rack, a Field Tonic, filled in by Steps 26-29),
// and how zombies get at someone inside: over the broken walls from every side, not only through the door.
//
// Layout (x across the line, z out into no-man's-land; the trench is at z 0, toward +z):
//   one walled compound, x -42..-20, z -66..-55. West part: the farmhouse, split into two rooms by a wall at
//   x -34. East part: the barn, behind a wall at x -28. The only door is in the front wall at x -24,
//   facing the wire lane at x -21; a coil of wire is staked across it until a sapper is paid to cut it.

export interface Seg { x0: number; z0: number; x1: number; z1: number }
export interface Breach { out: [number, number]; in: [number, number] }

/** Tim: the ruin's size, door, price and what goes inside. Metres; Pay. */
export const RUIN = {
  x0: -42, x1: -20, z0: -66, z1: -55,
  /** Wall thickness; walls you can't climb are this high to the collision (the brickwork is 1.6 m and up). */
  wallT: 0.42, wallTop: 2.4,
  /** The front door (centre x, width), on the z1 wall. */
  door: { x: -24, w: 2.6 },
  /** Inside walls running front to back, each with a doorway gap [z, z]. */
  inner: [
    { x: -34, gap: [-61.6, -59.6] as [number, number] }, // between the two farmhouse rooms
    { x: -28, gap: [-60.2, -57.8] as [number, number] }, // into the barn
  ],
  cost: 1500,
  /** The lane through the wire that leads out to it (WIRE.lanes, map T.over). */
  lane: -21,
  /** Ground inside is levelled (old floors and the yard), blending out over this much (m). */
  flatPad: 3,
  /** Where things go (x, z): the crate's second spot (Step 27), a rack (26), a tonic post (29),
   *  the cellar hatch (a Signal Quest part waits under it, Step 35), and the fire. */
  slots: {
    crate: [-31.2, -64.9] as [number, number],
    rack: [-41.55, -60.5] as [number, number],
    tonic: [-21.0, -64.9] as [number, number],
    hatch: [-38.6, -63.4] as [number, number],
    fire: [-31.0, -60.5] as [number, number],
  },
  /** Power-ups (Step 31) drop this many times as often from zombies killed inside. */
  dropBias: 2,
  /** While someone is inside: this share of new zombies come out of the fog around the ruin, this far off. */
  aroundShare: 0.6, aroundR: [22, 30] as [number, number],
  /** Gaps in the broken walls zombies clamber through (outside point, inside point), and how long it takes. */
  breaches: [
    { out: [-43.4, -62.5], in: [-40.6, -62.5] }, // west wall
    { out: [-37.5, -67.4], in: [-37.5, -64.6] }, // back of the farmhouse
    { out: [-24.5, -67.4], in: [-24.5, -64.6] }, // back of the barn
    { out: [-18.6, -59.0], in: [-21.4, -59.0] }, // east end of the barn
    { out: [-31.0, -53.6], in: [-31.0, -56.4] }, // front of the farmhouse
  ] as Breach[],
  hopTime: 1.5,
  /** Very dark inside: extra fog density and how far the sky light drops (0..1). */
  dark: { fog: 0.014, sky: 0.55 },
}

/** Inside the compound's walls (pad > 0: a little outside them too). */
export function inRuin(x: number, z: number, pad = 0): boolean {
  return x > RUIN.x0 - pad && x < RUIN.x1 + pad && z > RUIN.z0 - pad && z < RUIN.z1 + pad
}

/** How much of the levelled floor applies here: 1 inside, falling to 0 `flatPad` m out. */
export function ruinFlat(x: number, z: number): number {
  const dx = Math.max(RUIN.x0 - x, 0, x - RUIN.x1)
  const dz = Math.max(RUIN.z0 - z, 0, z - RUIN.z1)
  const d = Math.hypot(dx, dz)
  if (d >= RUIN.flatPad) return 0
  const u = 1 - d / RUIN.flatPad
  return u * u * (3 - 2 * u)
}

/** Every stretch of wall (centre lines), with the door and the inside doorways left out. */
export function ruinWalls(): Seg[] {
  const { x0, x1, z0, z1, door } = RUIN
  const out: Seg[] = [
    { x0, z0, x1, z1: z0 }, // back
    { x0, z0, x1: x0, z1 }, // west
    { x0: x1, z0, x1, z1 }, // east
    { x0, z0: z1, x1: door.x - door.w / 2, z1 }, // front, west of the door
    { x0: door.x + door.w / 2, z0: z1, x1, z1 }, // front, east of the door
  ]
  for (const w of RUIN.inner) {
    out.push({ x0: w.x, z0, x1: w.x, z1: w.gap[0] })
    out.push({ x0: w.x, z0: w.gap[1], x1: w.x, z1 })
  }
  return out
}

/** A wall stretch as a collision box (the walk boxes' shape). */
export function segBox(s: Seg, top: number): { minX: number; maxX: number; minZ: number; maxZ: number; top: number } {
  const h = RUIN.wallT / 2
  return { minX: Math.min(s.x0, s.x1) - h, maxX: Math.max(s.x0, s.x1) + h, minZ: Math.min(s.z0, s.z1) - h, maxZ: Math.max(s.z0, s.z1) + h, top }
}

/** The breach nearest (x, z). */
export function nearestBreach(x: number, z: number): Breach {
  let best = RUIN.breaches[0], bd = Infinity
  for (const b of RUIN.breaches) {
    const d = Math.hypot(b.out[0] - x, b.out[1] - z)
    if (d < bd) { bd = d; best = b }
  }
  return best
}

/** A spawn point out in the fog around the ruin: `a` and `r` are rolls 0..1. Never nearer the trench than z -30. */
export function aroundRuin(a: number, r: number): [number, number] {
  const cx = (RUIN.x0 + RUIN.x1) / 2, cz = (RUIN.z0 + RUIN.z1) / 2
  const ang = a * Math.PI * 2
  const rad = RUIN.aroundR[0] + r * (RUIN.aroundR[1] - RUIN.aroundR[0])
  return [cx + Math.cos(ang) * rad, Math.min(-30, cz + Math.sin(ang) * rad)]
}

/**
 * A zombie passing by (not going in): push it out of the walls' footprint if it has wandered in, and bend
 * its course around the ruin when it's heading into it. Returns [x, z, extra steer x].
 */
export function skirtRuin(x: number, z: number): [number, number, number] {
  const pad = 0.45
  let steer = 0
  const cx = (RUIN.x0 + RUIN.x1) / 2
  // coming up behind the ruin (heading +z toward the trench): sidestep toward the nearer end
  if (x > RUIN.x0 - 1.2 && x < RUIN.x1 + 1.2 && z > RUIN.z0 - 5 && z < RUIN.z1) steer = x < cx ? -1.6 : 1.6
  if (inRuin(x, z, pad)) {
    const dl = x - (RUIN.x0 - pad), dr = RUIN.x1 + pad - x, db = z - (RUIN.z0 - pad), df = RUIN.z1 + pad - z
    const m = Math.min(dl, dr, db, df)
    if (m === dl) x = RUIN.x0 - pad
    else if (m === dr) x = RUIN.x1 + pad
    else if (m === db) z = RUIN.z0 - pad
    else z = RUIN.z1 + pad
  }
  return [x, z, steer]
}

/** A zombie that got in: keep it inside the outer walls (the door is the way out). */
export function keepInRuin(x: number, z: number): [number, number] {
  const m = 0.45
  const atDoor = Math.abs(x - RUIN.door.x) < RUIN.door.w / 2 - 0.2
  return [Math.min(RUIN.x1 - m, Math.max(RUIN.x0 + m, x)), Math.max(RUIN.z0 + m, atDoor ? z : Math.min(RUIN.z1 - m, z))]
}

/** The point just outside the door (zombies inside leave this way to follow someone out). */
export function doorOut(): [number, number] { return [RUIN.door.x, RUIN.z1 + 1.2] }
export function doorIn(): [number, number] { return [RUIN.door.x, RUIN.z1 - 1.2] }

/**
 * Inside the ruin: where to walk next to get from (x, z) to (tx, tz) without going through the inside walls:
 * the target itself, or the doorway in the first inside wall between them (to its near side first, then
 * straight through to the far side).
 */
export function ruinWaypoint(x: number, z: number, tx: number, tz: number): [number, number] {
  const walls = [...RUIN.inner].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
  for (const w of walls) {
    const side = Math.sign(x - w.x), tside = Math.sign(tx - w.x)
    if (side === tside || side === 0) continue
    const mid = (w.gap[0] + w.gap[1]) / 2
    const inGap = z > w.gap[0] + 0.25 && z < w.gap[1] - 0.25
    if (inGap && Math.abs(x - w.x) < 0.9) return [w.x - side * 1.0, mid]
    return [w.x + side * 0.7, mid]
  }
  return [tx, tz]
}

/** Push (x, z) out of the inside walls (with the doorways left open). */
export function offInnerWalls(x: number, z: number, r = 0.35): [number, number] {
  for (const w of RUIN.inner) {
    if (Math.abs(x - w.x) >= RUIN.wallT / 2 + r) continue
    if (z > w.gap[0] && z < w.gap[1]) continue
    x = w.x + Math.sign(x - w.x || 1) * (RUIN.wallT / 2 + r)
  }
  return [x, z]
}
