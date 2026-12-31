// Spit in a zombie's mouth. Strings stretch between the lips until the jaw
// snaps them, and drool hangs off the lower one until it swings loose. Metres,
// seconds and radians, Y up. No three import, so node can test it.
import { JAW } from './deadSkin.ts'

type Vec = [number, number, number]
type Random = () => number

export const SPIT = {
  nodes: 9,
  /** Across the mouth from its middle: strings first, then drool. */
  strings: [-0.011, 0.003, 0.013],
  drool: [-0.007, 0.009],
  /** A string can only form with the lips this close. */
  touch: 0.023,
  /** Shortest and longest gap that breaks one. */
  snap: [0.034, 0.056],
  /** Shortest and longest drool before its own weight takes it. */
  hang: [0.05, 0.16],
  /** A tip whipped faster than this past the lip comes away. */
  whip: 1.7,
  /** Seen this close, and simulated a little further out. */
  clear: 2.2,
  gone: 3.6,
} as const

const STEP = 1 / 60, GRAVITY = 9.8, DRAG = 2.2, PASSES = 5
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const between = ([low, high]: readonly [number, number] | readonly number[], random: Random) => low + (high - low) * random()

/** A point on the face, and how far it follows the jaw. Bind pose. */
export interface Lip { x: number; y: number; z: number; jaw: number }

/** The front of either lip, `across` from the middle of the mouth. */
export function findLip(position: ArrayLike<number>, jaw: ArrayLike<number>, height: number, across: number, lower: boolean): Lip | null {
  let best: Lip | null = null, score = Infinity
  for (let i = 0; i < jaw.length; i++) {
    const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2]
    if (Math.abs(y - height) > 0.005 || (jaw[i] > 0.5) !== lower) continue
    // The teeth and linings stand behind the lips.
    const s = Math.abs(x - across) - 0.6 * z
    if (s < score) {
      score = s
      best = { x, y, z, jaw: jaw[i] }
    }
  }
  return best
}

/** Where the open jaw has carried it. Matches the turn in jawVertexHead. */
export function openLip({ x, y, z, jaw }: Lip, gape: number): Vec {
  const a = jaw * gape * JAW.widest, c = Math.cos(a), s = Math.sin(a)
  const dy = y - JAW.hinge.y, dz = z - JAW.hinge.z
  return [x, JAW.hinge.y + dy * c - dz * s, JAW.hinge.z + dz * c + dy * s]
}

export type Stage = 'dry' | 'string' | 'recoil' | 'hang' | 'fall'

export interface Strand {
  kind: 'string' | 'drool'
  stage: Stage
  /** From the lip it hangs by down to the tip, xyz. */
  at: Float32Array
  velocity: Float32Array
  /** Length at rest, and where that ends up. */
  length: number
  limit: number
  /** Seconds until a dry one starts again. */
  wait: number
  /** Beads along it, as a multiple of its thickness. */
  beads: Float32Array
  /** How bloody, 0 to 1. */
  blood: number
  random: Random
}

export function makeStrand(kind: Strand['kind'], random: Random): Strand {
  const { nodes } = SPIT
  return {
    kind, stage: 'dry', at: new Float32Array(nodes * 3), velocity: new Float32Array(nodes * 3),
    length: 0, limit: 0, wait: (kind === 'drool' ? 2.5 : 0.3) * random(),
    beads: Float32Array.from({ length: nodes }, () => 0.75 + 0.9 * random() ** 3), blood: random() ** 1.6, random,
  }
}

export function dry(s: Strand, wait = 0) {
  s.stage = 'dry'
  s.length = 0
  s.wait = wait
}

function begin(s: Strand, from: Vec) {
  for (let i = 0; i < s.at.length; i++) s.at[i] = from[i % 3]
  s.velocity.fill(0)
}

/** What the strand hangs from and against. `chin` is a ball it drapes over. */
export interface Mouth {
  upper: Vec
  lower: Vec
  chin: { at: Vec; radius: number }
  floor: number
  alive: boolean
}

const distance = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) =>
  Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2])

/** Out of the chin, and off the floor. */
function clearOf(at: Float32Array, i: number, { chin, floor }: Mouth) {
  const d = distance(at, i, chin.at, 0)
  if (d < chin.radius && d > 1e-6) {
    for (let k = 0; k < 3; k++) at[i + k] = chin.at[k] + (at[i + k] - chin.at[k]) * chin.radius / d
  }
  at[i + 1] = Math.max(at[i + 1], floor + 0.002)
}

const before = new Float32Array(SPIT.nodes * 3)

/** One short step of a rope: it resists being stretched, never being slack. */
function swing(s: Strand, h: number, root: Vec | null, tail: Vec | null, mouth: Mouth) {
  const { at, velocity } = s, last = at.length - 3
  before.set(at)
  const slow = Math.exp(-DRAG * h)
  for (let i = 0; i < at.length; i++) {
    velocity[i] = velocity[i] * slow - (i % 3 === 1 ? GRAVITY * h : 0)
    at[i] += velocity[i] * h
  }
  const link = s.length / (SPIT.nodes - 1)
  for (let pass = 0; pass < PASSES; pass++) {
    if (root) at.set(root, 0)
    if (tail) at.set(tail, last)
    for (let i = 0; i < last; i += 3) {
      const far = distance(at, i, at, i + 3)
      if (far <= link || far < 1e-9) continue
      const a = i === 0 && root ? 0 : 1, b = i + 3 === last && tail ? 0 : 1
      if (!a && !b) continue
      const pull = (far - link) / far / (a + b)
      for (let k = 0; k < 3; k++) {
        const d = (at[i + 3 + k] - at[i + k]) * pull
        at[i + k] += d * a
        at[i + 3 + k] -= d * b
      }
    }
    if (tail) continue
    for (let i = root ? 3 : 0; i < at.length; i += 3) clearOf(at, i, mouth)
  }
  // Then once down from the lip exactly, or a short one is drawn out by its own fall.
  if (root) {
    at.set(root, 0)
    for (let i = 3; i < (tail ? last : at.length); i += 3) {
      const far = distance(at, i, at, i - 3)
      if (far > link) for (let k = 0; k < 3; k++) at[i + k] = at[i - 3 + k] + (at[i + k] - at[i - 3 + k]) * link / far
      if (!tail) clearOf(at, i, mouth)
    }
  }
  for (let i = 0; i < at.length; i++) velocity[i] = clamp((at[i] - before[i]) / h, -8, 8)
}

/** `was` is the mouth one frame ago, so a slow frame still swings smoothly. */
export function advanceStrand(s: Strand, was: Mouth, now: Mouth, dt: number) {
  if (dt <= 0) return
  const steps = clamp(Math.ceil(dt / STEP - 0.01), 1, 8), h = Math.min(dt, 0.1) / steps
  const anchor = s.kind === 'string' ? 'upper' : 'lower'
  for (let n = 1; n <= steps; n++) {
    const mix = (a: Vec, b: Vec) => a.map((v, k) => v + (b[k] - v) * n / steps) as Vec
    const root = mix(was[anchor], now[anchor])
    const mouth: Mouth = { ...now, chin: { at: mix(was.chin.at, now.chin.at), radius: now.chin.radius } }

    if (s.stage === 'dry') {
      s.wait -= h
      // The dead only lose what they already had.
      if (s.wait > 0 || !now.alive) continue
      if (s.kind === 'string') {
        if (distance(now.upper, 0, now.lower, 0) > SPIT.touch) continue
        s.limit = between(SPIT.snap, s.random)
        s.stage = 'string'
      } else {
        s.limit = between(SPIT.hang, s.random)
        s.length = 0.006 // over the lip already
        s.stage = 'hang'
      }
      begin(s, root)
    }

    if (s.stage === 'string') {
      const lower = mix(was.lower, now.lower), gap = distance(root, 0, lower, 0)
      // It draws itself back in as the mouth closes, a little behind the jaw.
      s.length = Math.max(gap * 1.04, s.length - 0.3 * h)
      if (gap > s.limit) s.stage = 'recoil'
      else {
        swing(s, h, root, lower, mouth)
        continue
      }
    }
    if (s.stage === 'recoil') {
      s.length -= 0.45 * h
      if (s.length <= 0.002) {
        dry(s, 0.1 + 0.5 * s.random())
        continue
      }
      swing(s, h, root, null, mouth)
    } else if (s.stage === 'hang') {
      // It gathers slowly, then runs as the bead gets heavy.
      if (now.alive) s.length += (0.018 + 0.5 * s.length) * h
      swing(s, h, root, null, mouth)
      const tip = s.at.length - 3
      const vx = s.velocity[tip] - (now[anchor][0] - was[anchor][0]) / dt
      const vz = s.velocity[tip + 2] - (now[anchor][2] - was[anchor][2]) / dt
      if (s.length >= s.limit || (s.length > 0.03 && Math.hypot(vx, vz) > SPIT.whip)) s.stage = 'fall'
    } else if (s.stage === 'fall') {
      // Let go, it draws itself up into a drop.
      s.length = Math.max(0.012, s.length - 0.35 * h)
      swing(s, h, null, null, mouth)
      if (s.at[s.at.length - 2] <= now.floor + 0.004) dry(s, 0.3 + 2.4 * s.random())
    }
  }
}

/** Half thickness at a node, 0 at the lip to `nodes - 1` at the tip. */
export function thickness(s: Strand, node: number): number {
  const t = node / (SPIT.nodes - 1)
  if (s.stage === 'string') {
    // Thick where it clings, and thinner all over the further it is drawn out.
    const drawn = clamp(s.length / SPIT.snap[1], 0, 1)
    return (0.00045 + 0.0011 * (2 * t - 1) ** 4) * s.beads[node] * (1.25 - 0.6 * drawn)
  }
  const bead = clamp(s.length / 0.06, 0.25, 1)
  if (node === SPIT.nodes - 1) return 0.0026 * bead
  return (0.0011 - 0.0005 * t) * s.beads[node]
}

/** Vertices in one strand's ribbon: a pair at each node, and a pair to close the tip. */
export const RIBBON = (SPIT.nodes + 1) * 2

/** Turn the strand to the lens. `pixel` is the size of one at a metre. Thinner
 * than that it would break into dots, so it is held there and faded instead. */
export function ribbon(s: Strand, eye: ArrayLike<number>, pixel: number, bloody: boolean,
  out: { position: Float32Array; normal: Float32Array; color: Float32Array }, first: number) {
  const { at } = s, { nodes } = SPIT, last = (nodes - 1) * 3
  const shown = s.stage !== 'dry'
  const away = distance(at, 0, eye, 0)
  const fade = shown ? clamp((SPIT.gone - away) / (SPIT.gone - SPIT.clear), 0, 1) : 0
  const blood = bloody ? s.blood : 0
  let sx = 1, sy = 0, sz = 0
  for (let row = 0; row <= nodes; row++) {
    const node = Math.min(row, nodes - 1), i = node * 3
    const a = Math.max(0, i - 3), b = Math.min(last, i + 3)
    const tx = at[b] - at[a], ty = at[b + 1] - at[a + 1], tz = at[b + 2] - at[a + 2]
    let ex = eye[0] - at[i], ey = eye[1] - at[i + 1], ez = eye[2] - at[i + 2]
    const far = Math.hypot(ex, ey, ez) || 1
    ex /= far; ey /= far; ez /= far
    const cx = ty * ez - tz * ey, cy = tz * ex - tx * ez, cz = tx * ey - ty * ex
    const size = Math.hypot(cx, cy, cz)
    // Seen end on it has no side. Keep the last one.
    if (size > 1e-7) { sx = cx / size; sy = cy / size; sz = cz / size }
    const real = thickness(s, node), least = 0.55 * pixel * far
    const half = row === nodes ? 0 : Math.max(real, least)
    const drop = row === nodes ? Math.max(real, least) : 0
    const alpha = fade * Math.min(1, real / least)
    for (let k = 0; k < 2; k++) {
      const v = first + row * 2 + k, side = k ? 1 : -1
      out.position[v * 3] = at[i] + sx * half * side
      out.position[v * 3 + 1] = at[i + 1] + sy * half * side - drop
      out.position[v * 3 + 2] = at[i + 2] + sz * half * side
      out.normal[v * 3] = 0.85 * side * sx + 0.53 * ex
      out.normal[v * 3 + 1] = 0.85 * side * sy + 0.53 * ey
      out.normal[v * 3 + 2] = 0.85 * side * sz + 0.53 * ez
      out.color[v * 4] = 0.6 - 0.36 * blood
      out.color[v * 4 + 1] = 0.58 - 0.55 * blood
      out.color[v * 4 + 2] = 0.5 - 0.48 * blood
      out.color[v * 4 + 3] = alpha
    }
  }
}
