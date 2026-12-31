// The generator's green pilot catches the steel bezel it sits in. Pure logic
// only, no three: the module (modules/generatorPilotReflection.ts) reads the
// pilot each draw and feeds these functions; the test checks them directly.
//
// Geometry is read from the lens batch the ward generator already builds, in
// that batch's own coordinates. The crescent is parented to the pilot mesh,
// so any motion of the generator or the pilot (the level flow shivers the
// whole frame on its rubber feet) carries the reflection with it.

export type Vec3 = readonly [number, number, number]

/** Linear RGB, the same shape as a three Color. */
export interface Swatch { r: number; g: number; b: number }

/** What the pilot shows this frame, read straight off its mesh and material. */
export interface PilotReading {
  readonly color: Swatch
  readonly opacity?: number
  readonly transparent?: boolean
  /** Mesh and material both drawn, and writing colour. */
  readonly shown?: boolean
}

export const PILOT_REFLECTION = {
  /** After the level flow (onUpdate) and the red lamp's power indicator (80)
   * have set the pilot, and before the puddle mirror draws the hall (95). */
  order: 85,
  /** Polished, oily steel facing the lens. A fraction of the lens radiance,
   * which keeps the brightest pixel of the edge (green 0.66 x 0.17 = 0.11)
   * under the foot of the bloom knee (0.32 - 0.2), so only the pin blooms. */
  reflectance: 0.17,
  /** A full-power pilot is a white multiplier over its green vertex colours. */
  ceiling: 1,
  /** Lifts the crescent off the bezel face (metres), with polygon offset on top. */
  lift: 0.00025,
  /** The 12-sided bezel's flats sit at cos(15 deg) of its corner radius. */
  inset: 0.94,
  /** Without a bezel in the body batch, assume the shop drawing's 16 / 11. */
  fallbackRim: 16 / 11,
  /** Never reach beyond this many lens radii, whatever the body batch holds. */
  maxRim: 2.2,
  /** Angular and radial resolution of the ring. */
  segments: 48,
  rings: 4,
  /** Glossy lobe: cos^sharp around the side of the rim facing the eye. */
  sharp: 2.2,
  /** The crescent's horns keep this share of the ring width at 90 degrees. */
  horn: 0.3,
  /** A faint even ring from diffuse spill, visible even face-on. */
  diffuse: 0.12,
  /** Grazing response: the lobe needs the eye off the lens axis. */
  graze: 0.6,
  /** Fade out as the bezel turns edge-on, before the lens occludes it all. */
  edgeOn: 0.08,
} as const

const finite = (v: number) => Number.isFinite(v) ? v : 0
const unit = (v: number) => Math.min(1, Math.max(0, v))
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a))

/** Rec. 709 luminance, matching how three weighs linear colour. */
export function luminance({ r, g, b }: Swatch) {
  return 0.2126 * finite(r) + 0.7152 * finite(g) + 0.0722 * finite(b)
}

/** Where the lens sits, in the lens batch's coordinates. */
export interface LensFrame {
  /** On the lens axis, in the plane of the lens foot (the bezel face). */
  centre: Vec3
  /** Unit, pointing out of the panel through the glass. */
  axis: Vec3
  /** Unit, in the bezel plane, completing a right-handed (u, v, axis). */
  u: Vec3
  v: Vec3
  /** Widest point of the lens body, normally its foot on the bezel. */
  radius: number
  /** From the bezel face out to the crown of the glass. */
  depth: number
}

/**
 * Derive the lens frame from its own vertices. The batch is a short conical
 * sleeve capped by a flat disc: every sleeve normal has the same outward
 * axial lean and the cap faces straight out, so the mean normal is the axis.
 * Repeated seam vertices are counted once so the centre stays unbiased.
 */
export function lensFrame(position: ArrayLike<number>, normal: ArrayLike<number>): LensFrame | undefined {
  if (!position.length || position.length % 3 || normal.length !== position.length) return
  const normals = new Set<string>(), corners = new Set<string>()
  const points: Vec3[] = []
  let nx = 0, ny = 0, nz = 0, count = 0
  for (let i = 0; i < position.length; i += 3) {
    const p: Vec3 = [position[i], position[i + 1], position[i + 2]]
    const n: Vec3 = [normal[i], normal[i + 1], normal[i + 2]]
    if (![...p, ...n].every(Number.isFinite)) return
    const corner = p.map(x => Math.round(x * 1e6)).join()
    const key = corner + '|' + n.map(x => Math.round(x * 1e6)).join()
    if (normals.has(key)) continue
    normals.add(key)
    const size = length(n)
    if (size > 1e-6) {
      nx += n[0] / size
      ny += n[1] / size
      nz += n[2] / size
      count++
    }
    if (corners.has(corner)) continue
    corners.add(corner)
    points.push(p)
  }
  if (!count || points.length < 3) return
  const mean: Vec3 = [nx / count, ny / count, nz / count]
  // A closed or symmetric shell has no preferred face: nothing to anchor to.
  if (length(mean) < 0.2) return
  const axis = normalize(mean)

  let cx = 0, cy = 0, cz = 0
  for (const p of points) {
    cx += p[0]
    cy += p[1]
    cz += p[2]
  }
  const mid: Vec3 = [cx / points.length, cy / points.length, cz / points.length]
  let foot = Infinity, crown = -Infinity, radius = 0
  for (const p of points) {
    const d = sub(p, mid)
    const along = dot(d, axis)
    foot = Math.min(foot, along)
    crown = Math.max(crown, along)
    radius = Math.max(radius, length(sub(d, scale(axis, along))))
  }
  if (!(radius > 1e-5)) return
  const centre: Vec3 = [mid[0] + axis[0] * foot, mid[1] + axis[1] * foot, mid[2] + axis[2] * foot]
  // Any direction not parallel to the axis will do for the in-plane basis.
  const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const u = normalize(cross(helper, axis))
  const v = cross(axis, u)
  return { centre, axis, u, v, radius, depth: crown - foot }
}

/**
 * The metal rim around the lens, found in the generator body batch: the
 * outermost vertex lying in the lens's foot plane and within a couple of lens
 * radii of its axis. That is the steel bezel disc and the rubber shroud's lip.
 * Returns the usable outer radius of the crescent.
 */
export function rimRadius(frame: LensFrame, body?: ArrayLike<number>) {
  const { centre, axis, radius } = frame
  const limit = radius * PILOT_REFLECTION.maxRim
  const plane = Math.max(radius * 0.06, 2e-4)
  let found = 0
  if (body && body.length % 3 === 0) {
    for (let i = 0; i < body.length; i += 3) {
      const d = sub([body[i], body[i + 1], body[i + 2]], centre)
      const along = dot(d, axis)
      if (!(Math.abs(along) <= plane)) continue
      const across = length(sub(d, scale(axis, along)))
      if (across > radius * 1.05 && across <= limit) found = Math.max(found, across)
    }
  }
  const outer = found ? found * PILOT_REFLECTION.inset : radius * PILOT_REFLECTION.fallbackRim
  return Math.min(outer, limit)
}

export interface CrescentMesh {
  position: number[]
  /** Per vertex: cos and sin of the angle around the axis in (u, v), and the
   * radial fraction from the lens foot (0) to the rim's edge (1). */
  ring: number[]
  index: number[]
}

/** A flat annulus on the bezel face, just proud of it, in lens coordinates. */
export function crescentMesh(frame: LensFrame, outer: number): CrescentMesh {
  const { centre, axis, u, v, radius } = frame
  const { segments, rings, lift } = PILOT_REFLECTION
  const base: Vec3 = [centre[0] + axis[0] * lift, centre[1] + axis[1] * lift, centre[2] + axis[2] * lift]
  const position: number[] = [], ring: number[] = [], index: number[] = []
  for (let s = 0; s <= segments; s++) {
    const a = 2 * Math.PI * (s % segments) / segments
    const c = Math.cos(a), h = Math.sin(a)
    for (let k = 0; k <= rings; k++) {
      const t = k / rings
      const r = radius + (outer - radius) * t
      position.push(
        base[0] + (u[0] * c + v[0] * h) * r,
        base[1] + (u[1] * c + v[1] * h) * r,
        base[2] + (u[2] * c + v[2] * h) * r)
      ring.push(c, h, t)
      if (!s || k === rings) continue
      // Face along +axis, towards the viewer of the panel.
      const a0 = (s - 1) * (rings + 1) + k, b0 = s * (rings + 1) + k
      index.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0)
    }
  }
  return { position, ring, index }
}

/** Where the glossy lobe points this draw, from an eye in lens coordinates. */
export interface CrescentAim {
  /** Unit direction in (u, v) towards the side of the rim facing the eye. */
  x: number
  y: number
  /** How far off the lens axis the eye is: 0 face-on, 1 in the bezel plane. */
  oblique: number
  /** 0 when the bezel is edge-on or faces away, 1 when properly in view. */
  facing: number
}

export function crescentAim(frame: LensFrame, eye: Vec3): CrescentAim {
  const d = sub(eye, frame.centre)
  const distance = length(d)
  if (!(distance > 1e-6)) return { x: 1, y: 0, oblique: 0, facing: 0 }
  const along = dot(d, frame.axis) / distance
  const x = dot(d, frame.u), y = dot(d, frame.v)
  const lateral = Math.hypot(x, y)
  const facing = smoothstep(0, PILOT_REFLECTION.edgeOn, along)
  if (!(lateral > 1e-9)) return { x: 1, y: 0, oblique: 0, facing }
  return { x: x / lateral, y: y / lateral, oblique: unit(lateral / distance), facing }
}

function smoothstep(a: number, b: number, x: number) {
  const t = unit((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/**
 * Brightness of the bezel at one point of the ring, 0 to 1, before the tint.
 * The GLSL in the module is generated from the same constants and mirrors
 * this line for line.
 */
export function crescentWeight(cos: number, sin: number, t: number, aim: CrescentAim) {
  const { sharp, horn, diffuse, graze } = PILOT_REFLECTION
  const size = Math.hypot(cos, sin) || 1
  const lobe = Math.max(0, (cos * aim.x + sin * aim.y) / size) ** sharp
  const reach = horn + (1 - horn) * lobe
  const band = (1 - unit(t / reach)) ** 2
  const spec = lobe * band * aim.oblique ** graze
  const glow = diffuse * (1 - unit(t)) ** 2
  return unit((spec + glow) * aim.facing)
}

export const crescentGlsl = /* glsl */ `
  float crescentWeight(vec3 ring, vec4 aim) {
    float size = max(length(ring.xy), 1e-6);
    float lobe = pow(max(0.0, dot(ring.xy / size, aim.xy)), ${PILOT_REFLECTION.sharp.toFixed(4)});
    float reach = ${PILOT_REFLECTION.horn.toFixed(4)} + ${(1 - PILOT_REFLECTION.horn).toFixed(4)} * lobe;
    float band = 1.0 - clamp(ring.z / reach, 0.0, 1.0);
    band *= band;
    float spec = lobe * band * pow(aim.z, ${PILOT_REFLECTION.graze.toFixed(4)});
    float fall = 1.0 - clamp(ring.z, 0.0, 1.0);
    float glow = ${PILOT_REFLECTION.diffuse.toFixed(4)} * fall * fall;
    return clamp((spec + glow) * aim.w, 0.0, 1.0);
  }
`

/** The glass's own colour at full power: its brightest baked vertex. */
export function lensColour(color: ArrayLike<number> | undefined): Swatch {
  let best: Swatch = { r: 0, g: 0, b: 0 }
  if (!color || color.length % 3) return best
  for (let i = 0; i < color.length; i += 3) {
    const c = { r: finite(color[i]), g: finite(color[i + 1]), b: finite(color[i + 2]) }
    if (luminance(c) > luminance(best)) best = c
  }
  return best
}

/** The pilot's drive as shown, 0 to 1, from the pilot material alone. */
export function pilotDrive(reading: PilotReading | undefined) {
  if (!reading || reading.shown === false) return 0
  const alpha = reading.transparent ? unit(finite(reading.opacity ?? 1)) : 1
  return unit(luminance(reading.color) * alpha / PILOT_REFLECTION.ceiling)
}

/**
 * Additive linear colour at the crest of the crescent. Proportional to what
 * the pilot shows per channel, so a sag, a flicker or a dead feed carries
 * straight over, and a surge never lifts the edge past its designed level.
 */
export function reflectionTint(glass: Swatch, reading: PilotReading | undefined): Swatch {
  if (!reading || reading.shown === false) return { r: 0, g: 0, b: 0 }
  const alpha = reading.transparent ? unit(finite(reading.opacity ?? 1)) : 1
  const k = PILOT_REFLECTION.reflectance * alpha / PILOT_REFLECTION.ceiling
  const channel = (lens: number, drive: number) => unit(finite(lens)) * unit(finite(drive)) * k
  return {
    r: channel(glass.r, reading.color.r),
    g: channel(glass.g, reading.color.g),
    b: channel(glass.b, reading.color.b),
  }
}

/**
 * Follow one pilot at a time. Mount when the pilot or its lens geometry
 * changes identity (a replaced generator, a rebuilt ward with the same
 * names, a swapped lens batch) and release the previous one first. A mount
 * may decline, returning undefined; that answer is kept until the identity
 * changes so an unusable lens isn't measured every frame.
 */
export function followPilot<P extends object, G extends object, M>(
  mount: (pilot: P, geometry: G) => M | undefined,
  release: (mounted: M) => void,
) {
  let pilot: P | undefined
  let geometry: G | undefined
  let mounted: M | undefined
  function drop() {
    if (mounted !== undefined) release(mounted)
    mounted = pilot = geometry = undefined
  }
  return {
    sync(nextPilot: P | undefined, nextGeometry: G | undefined) {
      if (!nextPilot || !nextGeometry) {
        drop()
        return undefined
      }
      if (nextPilot !== pilot || nextGeometry !== geometry) {
        drop()
        pilot = nextPilot
        geometry = nextGeometry
        mounted = mount(nextPilot, nextGeometry)
      }
      return mounted
    },
    get current() { return mounted },
    dispose: drop,
  }
}
