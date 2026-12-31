// Warm flecks of light on the boards right under the generator's sparks.
// No three import, so node can test the read-back, the floor plane and the
// falloff. Metres, Y up. Matrices are column-major 4x4 element arrays, the
// same layout as three's Matrix4.elements.
//
// The source is the 'Generator sparks' mesh: one quad per live spark, four
// vertices that all carry the spark's head position and its heat, indexed
// six indices per quad in emission order, drawn up to its live draw range.
// We never simulate anything here. A spark that is low enough and still hot
// lights a small soft amber spot directly beneath it; it is brightest the
// instant it touches, then fades as it skips back up or cools on the boards.

export type Vec3 = [number, number, number]

export const GLINTS = {
  /** Only sparks this close to the boards light them. Metres. */
  band: 0.04,
  /** The spot fades over the top of the band and is gone at `band` itself. */
  fadeFrom: 0.45,
  /** Optical size of the ember, as an effective height above the boards. A
   * spark lying on the floor still has a few millimetres of glowing metal
   * and a little smear, so the spot never collapses to a point. Metres. */
  core: 0.011,
  /** Spot half-size, in effective heights. The point-source profile is at
   * ~3% here, and the shader's window takes it the rest of the way to 0. */
  spread: 3,
  /** Sparks shallower than this below the boards are rounding error. Deeper
   * than this they are not on this floor at all. Metres. */
  sink: 0.01,
  /** Lift the spot off the boards, with polygon offset doing the rest. */
  lift: 0.0015,
  /** The source's glow peaks around 1.35 with its strike splash. */
  maxHeat: 1.4,
  /** Spots dimmer than this are not worth a quad. Relative to a white-hot touch. */
  floor: 0.004,
  /** Upper bound on spots in the batch. The generator's pool is 12. */
  cap: 48,
  /** Layout of the source buffers. */
  verticesPerQuad: 4,
  indicesPerQuad: 6,
} as const

export type GlintConfig = typeof GLINTS

/** World-space floor plane, with an in-plane basis to lay the spots on. */
export interface Floor {
  point: Vec3
  /** Unit normal, pointing up out of the boards. */
  normal: Vec3
  /** Unit tangents, normal = u x v. */
  u: Vec3
  v: Vec3
}

/** What the module reads off the live sparks mesh each frame. */
export interface SparkSource {
  /** xyz per vertex, in the sparks mesh's own coordinates. */
  position: ArrayLike<number>
  /** One value per vertex. 0 is dark. */
  heat: ArrayLike<number>
  /** The geometry's draw range, in indices. `count` may be Infinity. */
  start: number
  count: number
  /** Number of indices in the index buffer. */
  indices: number
}

/** Range of whole quads covered by the draw range, clamped to the buffers. */
export function quadRange(source: SparkSource, config: GlintConfig = GLINTS): { first: number; end: number } {
  const { verticesPerQuad: per, indicesPerQuad: tri } = config
  const start = Math.max(0, Number.isFinite(source.start) ? source.start : 0)
  const count = Number.isNaN(source.count) ? 0 : Math.max(0, source.count)
  const stop = Math.min(start + count, Math.max(0, source.indices))
  const quads = Math.min(
    Math.floor(source.position.length / (3 * per)),
    Math.floor(source.heat.length / per),
  )
  const first = Math.ceil(start / tri)
  const end = Math.min(quads, Math.floor(stop / tri))
  return { first, end: Math.max(first, end) }
}

export function transformPoint(m: ArrayLike<number>, x: number, y: number, z: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15]
  const s = w !== 0 && Number.isFinite(w) ? 1 / w : 1
  out[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * s
  out[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * s
  out[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * s
  return out
}

function normalise(a: Vec3): Vec3 | undefined {
  const l = Math.hypot(a[0], a[1], a[2])
  if (!(l > 1e-9) || !Number.isFinite(l)) return undefined
  return [a[0] / l, a[1] / l, a[2] / l]
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** The generator stands on y = `floorY` of its own coordinates. Carry that
 * plane into the world through the generator's matrix. Tangents transform
 * with the matrix, so the normal is their cross product, which stays correct
 * under rotation and non-uniform scale. Undefined for a degenerate matrix. */
export function floorPlane(matrix: ArrayLike<number>, floorY: number): Floor | undefined {
  if (matrix.length < 16 || !Number.isFinite(floorY)) return undefined
  for (let i = 0; i < 16; i++) if (!Number.isFinite(matrix[i])) return undefined
  const point = transformPoint(matrix, 0, floorY, 0)
  const along = transformPoint(matrix, 1, floorY, 0)
  const across = transformPoint(matrix, 0, floorY, 1)
  const above = transformPoint(matrix, 0, floorY + 1, 0)
  const x: Vec3 = [along[0] - point[0], along[1] - point[1], along[2] - point[2]]
  const z: Vec3 = [across[0] - point[0], across[1] - point[1], across[2] - point[2]]
  let normal = normalise(cross(z, x))
  const u = normalise(x)
  if (!normal || !u) return undefined
  // Keep "up" up even if the matrix mirrors one axis.
  const up = [above[0] - point[0], above[1] - point[1], above[2] - point[2]]
  if (normal[0] * up[0] + normal[1] * up[1] + normal[2] * up[2] < 0) {
    normal = [-normal[0], -normal[1], -normal[2]]
  }
  // Orthonormal basis in the plane, with normal = u x v.
  const v = cross(normal, u)
  return { point, normal, u, v }
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Spot for a spark `height` metres above the boards with glow `heat`.
 * Irradiance under a point source falls as 1/h², so the touch is brightest;
 * the band fade then takes it to exactly nothing at the top of the band.
 * `strength` is relative to a white-hot (heat 1) spark lying on the boards. */
export function glintAt(height: number, heat: number, config: GlintConfig = GLINTS): { strength: number; radius: number } {
  const none = { strength: 0, radius: 0 }
  if (!Number.isFinite(height) || !Number.isFinite(heat) || heat <= 0) return none
  if (height < -config.sink || height >= config.band) return none
  const h = Math.max(0, height)
  const effective = config.core + h
  const near = (config.core / effective) ** 2
  const fade = 1 - smoothstep(config.fadeFrom * config.band, config.band, h)
  const strength = Math.min(heat, config.maxHeat) * near * fade
  if (!(strength > config.floor)) return none
  return { strength, radius: config.spread * effective }
}

/** Preallocated per-spot storage, laid out for instanced attributes:
 * `spot` is centre xyz + half-size, `glow` is strength + warmth (0..1). */
export class GlintBatch {
  readonly capacity: number
  readonly spot: Float32Array
  readonly glow: Float32Array
  count = 0
  /** Bounding sphere of every spot in the batch: centre xyz, radius. */
  readonly sphere: [number, number, number, number] = [0, 0, 0, 0]

  constructor(capacity: number = GLINTS.cap) {
    this.capacity = Math.max(0, Math.floor(capacity))
    this.spot = new Float32Array(this.capacity * 4)
    this.glow = new Float32Array(this.capacity * 2)
  }

  clear() {
    this.count = 0
    this.sphere.fill(0)
  }

  private bound() {
    const n = this.count, s = this.spot, out = this.sphere
    if (!n) { out.fill(0); return }
    let lo0 = Infinity, lo1 = Infinity, lo2 = Infinity
    let hi0 = -Infinity, hi1 = -Infinity, hi2 = -Infinity
    for (let i = 0; i < n; i++) {
      const o = i * 4
      lo0 = Math.min(lo0, s[o]); hi0 = Math.max(hi0, s[o])
      lo1 = Math.min(lo1, s[o + 1]); hi1 = Math.max(hi1, s[o + 1])
      lo2 = Math.min(lo2, s[o + 2]); hi2 = Math.max(hi2, s[o + 2])
    }
    out[0] = (lo0 + hi0) / 2
    out[1] = (lo1 + hi1) / 2
    out[2] = (lo2 + hi2) / 2
    let r = 0
    for (let i = 0; i < n; i++) {
      const o = i * 4
      r = Math.max(r, Math.hypot(s[o] - out[0], s[o + 1] - out[1], s[o + 2] - out[2]) + s[o + 3])
    }
    out[3] = r
  }

  /** Read every drawn spark quad, place it in the world through `matrix`
   * (the sparks mesh's world matrix), measure its height above `floor` in
   * world metres, and keep the ones that light the boards. Returns the count. */
  gather(source: SparkSource, matrix: ArrayLike<number>, floor: Floor, config: GlintConfig = GLINTS): number {
    this.count = 0
    const { first, end } = quadRange(source, config)
    const { position, heat } = source
    const per = config.verticesPerQuad
    const { point, normal: n } = floor
    const world: Vec3 = [0, 0, 0]
    for (let q = first; q < end && this.count < this.capacity; q++) {
      const vertex = q * per
      const glow = heat[vertex]
      if (!(glow > 0)) continue
      const p = vertex * 3
      transformPoint(matrix, position[p], position[p + 1], position[p + 2], world)
      const height = (world[0] - point[0]) * n[0] + (world[1] - point[1]) * n[1] + (world[2] - point[2]) * n[2]
      const { strength, radius } = glintAt(height, glow, config)
      if (!strength) continue
      // Straight down onto the boards, then a hair back up.
      const drop = height - config.lift
      const o = this.count * 4
      this.spot[o] = world[0] - n[0] * drop
      this.spot[o + 1] = world[1] - n[1] * drop
      this.spot[o + 2] = world[2] - n[2] * drop
      this.spot[o + 3] = radius
      this.glow[this.count * 2] = strength
      this.glow[this.count * 2 + 1] = Math.min(1, glow)
      this.count++
    }
    this.bound()
    return this.count
  }
}

/** Find the sparks through the hall and the generator, by identity each
 * frame, so late arrival, removal and replacement all just work. */
export interface SceneNode { name: string; children: readonly SceneNode[] }

export const HALL_NAME = 'Asylum corridor'
export const GENERATOR_NAME = 'Ward generator'
export const SPARKS_NAME = 'Generator sparks'

export function findSparks<T extends SceneNode>(children: readonly T[]): { generator: T; sparks: T } | undefined {
  const hall = children.find(child => child.name === HALL_NAME)
  const generator = hall?.children.find(child => child.name === GENERATOR_NAME) as T | undefined
  const sparks = generator?.children.find(child => child.name === SPARKS_NAME) as T | undefined
  return generator && sparks ? { generator, sparks } : undefined
}

/** Shown only if it and every ancestor are visible. */
export interface Shown { visible: boolean; parent: Shown | null }

export function shown(node: Shown | null): boolean {
  for (let o = node; o; o = o.parent) if (!o.visible) return false
  return true
}

/** Lowest y of baked xyz triples: where the casing stands. */
export function lowestY(position: ArrayLike<number>): number | undefined {
  let low = Infinity
  for (let i = 1; i < position.length; i += 3) {
    const y = position[i]
    if (!Number.isFinite(y)) return undefined
    if (y < low) low = y
  }
  return Number.isFinite(low) ? low : undefined
}
