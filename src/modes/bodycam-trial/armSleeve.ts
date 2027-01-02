// The jacket sleeve of the point-shooting viewmodel: one continuous tube that
// leaves the glove along the hand, turns at the wrist and runs to the elbow.
// It is laid out along its own length, so the cloth keeps its place while the
// wrist bends and only the folds on the inside of the bend gather.
// Metres throughout. No three import, so node can test it.
export interface Vec { x: number; y: number; z: number }

/** Where the glove is and which way it points. `right`, `up` and `back` are
 * the hand's own axes; `back` leaves the wrist toward the forearm. */
export interface Wrist { at: Vec; right: Vec; up: Vec; back: Vec }

export const SLEEVE = {
  sides: 24,
  /** Rings this far apart carry the folds, the rest run on to the elbow. */
  gathered: 0.15,
  gatheredRings: 56,
  plainRings: 6,
  /** The wrist turns between these distances up the sleeve. */
  bend: [0, 0.036],
  /** Half width and half depth at the hem, over the glove's cuff. */
  hem: [0.0405, 0.0305],
  /** Radius of the sleeve at the elbow. */
  elbow: 0.046,
  /** A stitched band closes the sleeve. No folds cross it. */
  band: 0.009,
  /** Height of the folds: everywhere, and extra on the inside of the bend. */
  fold: 0.0026,
  pinch: 0.0052,
} as const

const rings = SLEEVE.gatheredRings + SLEEVE.plainRings + 1
const stride = SLEEVE.sides + 1 // the seam is doubled, so the cloth can meet itself
export const SLEEVE_VERTICES = rings * stride

/** How the cloth gathers along the forearm. Bodycam Trial keeps its own
 * close folds; a mode can pass a looser cut of the same tube. */
export interface SleeveCloth {
  /** Radians of ripple per metre up the sleeve. Lower means broader folds. */
  ripple: number
  /** Scales the fold height. */
  depth: number
}
export const SERGE: SleeveCloth = { ripple: 1, depth: 1 }

const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z
function unit(v: Vec): Vec {
  const l = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / l, y: v.y / l, z: v.z / l }
}

export function sleeveIndex(): Uint16Array {
  const out = new Uint16Array((rings - 1) * SLEEVE.sides * 6)
  let n = 0
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < SLEEVE.sides; j++) {
      const a = i * stride + j, b = a + stride
      out.set([a, a + 1, b, a + 1, b + 1, b], n)
      n += 6
    }
  }
  return out
}

/** Distance up the sleeve of a ring. Fixed over the folds, whatever the reach. */
function along(ring: number, length: number) {
  const { gathered, gatheredRings, plainRings } = SLEEVE
  if (ring <= gatheredRings) return gathered * ring / gatheredRings
  return gathered + Math.max(0.02, length - gathered) * (ring - gatheredRings) / plainRings
}

/** Millimetres across, around and up the cloth, for the weave. Never changes.
 * `side` is +1 for the left arm and -1 for the right, as in buildHand. The two
 * are cut as a mirrored pair, with +X always toward the thumb. */
export function sleeveGrain(side: 1 | -1): Float32Array {
  const out = new Float32Array(SLEEVE_VERTICES * 3)
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < stride; j++) {
      const a = 2 * Math.PI * j / SLEEVE.sides
      out.set([side * 45 * Math.cos(a), 45 * Math.sin(a), 1000 * along(i, 0.42)], (i * stride + j) * 3)
    }
  }
  return out
}

/** Ripples that run part of the way round and never quite line up. -1..1 */
function ripple(s: number, a: number, k = 1) {
  return 0.62 * Math.sin(330 * k * s + 1.7 * Math.sin(a + 0.6)) + 0.38 * Math.sin(530 * k * s + 2.2 * Math.sin(2 * a - 1.1) + 1.3)
}

/** Fill a sleeve from the wrist to the elbow. `fold` is how far each point sits
 * down in a crease (-1) or up on a ridge (1), for the shading between folds. */
export function layoutSleeve(
  wrist: Wrist, elbow: Vec, position: Float32Array, normal: Float32Array, fold: Float32Array,
  cloth: SleeveCloth = SERGE,
): void {
  const back = unit(wrist.back)
  const reach = { x: elbow.x - wrist.at.x, y: elbow.y - wrist.at.y, z: elbow.z - wrist.at.z }
  const length = Math.hypot(reach.x, reach.y, reach.z)
  const arm = unit(reach)
  // Across the bend, toward its inside. Zero for a straight wrist.
  const inside = { x: arm.x - back.x, y: arm.y - back.y, z: arm.z - back.z }
  const bent = Math.min(1, Math.hypot(inside.x, inside.y, inside.z))
  let p = { ...wrist.at }, last = 0
  let u = unit(wrist.right)

  for (let i = 0; i < rings; i++) {
    const s = along(i, length)
    const turn = step(SLEEVE.bend[0], SLEEVE.bend[1], (s + last) / 2)
    const mix = { x: back.x + inside.x * turn, y: back.y + inside.y * turn, z: back.z + inside.z * turn }
    // A wrist folded straight back on itself has no middle direction.
    const t = dot(mix, mix) > 1e-4 ? unit(mix) : unit(wrist.up)
    p = { x: p.x + t.x * (s - last), y: p.y + t.y * (s - last), z: p.z + t.z * (s - last) }
    last = s
    // Carry the glove's sideways axis up the arm without twisting.
    const k = dot(u, t)
    u = unit({ x: u.x - k * t.x, y: u.y - k * t.y, z: u.z - k * t.z })
    const v = { x: t.y * u.z - t.z * u.y, y: t.z * u.x - t.x * u.z, z: t.x * u.y - t.y * u.x }
    const grow = step(0, 0.2, s)
    const wide = SLEEVE.hem[0] + (SLEEVE.elbow - SLEEVE.hem[0]) * grow
    const deep = SLEEVE.hem[1] + (SLEEVE.elbow * 0.92 - SLEEVE.hem[1]) * grow
    const loose = step(SLEEVE.band, SLEEVE.band + 0.006, s)
    const gather = bent * loose * (1 - step(0.07, 0.13, s))
    const bandEdge = 0.0016 * (1 - loose)
    const iu = dot(inside, u), iv = dot(inside, v), il = Math.hypot(iu, iv) || 1
    for (let j = 0; j < stride; j++) {
      const a = 2 * Math.PI * (j % SLEEVE.sides) / SLEEVE.sides
      const c = Math.cos(a), d = Math.sin(a)
      const inner = Math.max(0, (iu * c + iv * d) / il)
      const height = SLEEVE.fold * cloth.depth * loose * (1 - 0.7 * step(0.12, 0.2, s)) + SLEEVE.pinch * gather * inner
      const wave = ripple(s, a, cloth.ripple)
      const r = bandEdge + wave * height
      fold[i * stride + j] = wave * Math.min(1, height / 0.004)
      const x = (wide + r) * c, y = (deep + r) * d, n = (i * stride + j) * 3
      position[n] = p.x + u.x * x + v.x * y
      position[n + 1] = p.y + u.y * x + v.y * y
      position[n + 2] = p.z + u.z * x + v.z * y
    }
  }

  // Normals from the finished surface, so every fold catches the light.
  for (let i = 0; i < rings; i++) {
    const down = Math.max(0, i - 1) * stride, up = Math.min(rings - 1, i + 1) * stride
    for (let j = 0; j < stride; j++) {
      const l = (i * stride + (j + SLEEVE.sides - 1) % SLEEVE.sides) * 3, r = (i * stride + (j + 1) % SLEEVE.sides) * 3
      const b = (down + j) * 3, f = (up + j) * 3, n = (i * stride + j) * 3
      const ax = position[r] - position[l], ay = position[r + 1] - position[l + 1], az = position[r + 2] - position[l + 2]
      const sx = position[f] - position[b], sy = position[f + 1] - position[b + 1], sz = position[f + 2] - position[b + 2]
      const x = ay * sz - az * sy, y = az * sx - ax * sz, z = ax * sy - ay * sx
      const m = Math.hypot(x, y, z) || 1
      normal[n] = x / m
      normal[n + 1] = y / m
      normal[n + 2] = z / m
    }
  }
}
