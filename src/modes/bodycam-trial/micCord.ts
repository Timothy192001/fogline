// The coiled cord of the wearer's own radio. It runs down past the chest
// camera from the microphone on the left shoulder to the set on the belt, and
// swings whenever the chest moves. Metres and seconds. No three import, so
// node can test it.
import { CHEST_CAMERA } from './cameraMotion.ts'

export interface Vec { x: number; y: number; z: number }
/** The chest camera's pose: where the lens is, and its own three axes. */
export interface Lens { at: Vec; right: Vec; up: Vec; back: Vec }

export const MIC_CORD = {
  nodes: 11,
  /** Where the cord leaves the picture, from -1 to 1 across and up it, and how
   * far in front of the lens. Both ends stay out of sight. */
  top: { across: -0.6, up: 1.3, depth: 0.17 },
  bottom: { across: -0.79, up: -1.35, depth: 0.15 },
  /** An upright phone has less room to spare: moved out by up to this much. */
  narrow: 0.14,
  /** It never swings further into the picture than this, or closer to the lens. */
  inner: -0.42,
  nearest: 0.1,
  /** How fast a ripple runs along the coils (m/s). Higher hangs tauter. */
  wave: 2.7,
  /** How quickly a swing dies away (per second), and with reduced motion. */
  damping: 5.5,
  stillDamping: 70,
  gravity: 9.81,
  /** A jump further than this in one frame is a cut, not a movement. */
  cut: 0.6,
  coil: { radius: 0.0046, wire: 0.00155, turns: 118 },
} as const

const C = MIC_CORD
const STEP = 1 / 240

const add = (a: Vec, b: Vec, k: number): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k })
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z

/** How far off the lens's axis a point of the picture lies, per metre of
 * depth. The inverse of `barrelNdc`, then of the projection. */
export function pictureRay(across: number, up: number, fov: number, aspect: number) {
  const k = CHEST_CAMERA.barrel(aspect), tall = Math.tan(fov * Math.PI / 360)
  const scale = (1 - k) / (1 - k * ((across * aspect) ** 2 + up * up) / (aspect * aspect + 1))
  return { x: across * scale * tall * aspect, y: up * scale * tall }
}

export interface MicCord {
  /** Fit the ends to the shape of the screen. */
  fit(fov: number, aspect: number): void
  /** Swing for one frame. Fills `local` with x, y, z per node, as the lens sees them. */
  step(lens: Lens, dt: number, reducedMotion: boolean): void
  readonly local: Float32Array
}

export function makeMicCord(): MicCord {
  const last = C.nodes - 1
  const local = new Float32Array(C.nodes * 3)
  let ends: [Vec, Vec] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  let limit = 0 // the inner edge, metres across per metre of depth
  let held: [Vec, Vec] | null = null // the ends in the world, last frame
  let at: Vec[] = [], speed: Vec[] = []

  const out = (lens: Lens, p: Vec) =>
    add(add(add(lens.at, lens.right, p.x), lens.up, p.y), lens.back, p.z)

  function hang([top, bottom]: [Vec, Vec]) {
    at = Array.from({ length: C.nodes }, (_, i) => {
      const s = i / last, p = add(top, add(bottom, top, -1), s)
      const length = Math.hypot(bottom.x - top.x, bottom.y - top.y, bottom.z - top.z)
      p.y -= C.gravity * length * length * s * (1 - s) / (2 * C.wave * C.wave) // where it comes to rest
      return p
    })
    speed = at.map(() => ({ x: 0, y: 0, z: 0 }))
  }

  /** Keep a node off the lens and out of the middle of the picture. */
  function hold(lens: Lens, i: number) {
    const from = add(at[i], lens.at, -1)
    const close = dot(from, lens.back) + C.nearest
    if (close > 0) {
      at[i] = add(at[i], lens.back, -close)
      speed[i] = add(speed[i], lens.back, -Math.max(0, dot(speed[i], lens.back)))
    }
    const depth = -dot(add(at[i], lens.at, -1), lens.back)
    const over = dot(add(at[i], lens.at, -1), lens.right) - limit * depth
    if (over > 0) {
      at[i] = add(at[i], lens.right, -over)
      speed[i] = add(speed[i], lens.right, -Math.max(0, dot(speed[i], lens.right)))
    }
  }

  return {
    local,
    fit(fov, aspect) {
      const end = ({ across, up, depth }: { across: number; up: number; depth: number }): Vec => {
        const ray = pictureRay(across - C.narrow * Math.max(0, 1 - aspect), up, fov, aspect)
        return { x: ray.x * depth, y: ray.y * depth, z: -depth }
      }
      ends = [end(C.top), end(C.bottom)]
      limit = pictureRay(C.inner, 0, fov, aspect).x
      held = null
    },
    step(lens, dt, reducedMotion) {
      const now: [Vec, Vec] = [out(lens, ends[0]), out(lens, ends[1])]
      const moved = held && Math.max(...now.map((p, i) => {
        const d = add(p, held![i], -1)
        return Math.hypot(d.x, d.y, d.z)
      }))
      if (!held || moved! > C.cut) {
        hang(now)
        held = now
      }
      const steps = Math.ceil(dt / STEP - 1e-9)
      const h = steps > 0 ? dt / steps : 0
      // Coils pull on their neighbours in proportion to how far apart they are,
      // as a slack spring does. It cannot go rigid, so it cannot blow up.
      const length = Math.hypot(now[1].x - now[0].x, now[1].y - now[0].y, now[1].z - now[0].z)
      const pull = (C.wave * last / length) ** 2
      const drag = Math.exp(-(reducedMotion ? C.stillDamping : C.damping) * h)
      const drift = held.map((p, i) => {
        const d = add(now[i], p, -1)
        return dt > 0 ? { x: d.x / dt, y: d.y / dt, z: d.z / dt } : { x: 0, y: 0, z: 0 }
      })
      for (let n = 1; n <= steps; n++) {
        for (const [i, node] of [[0, 0], [1, last]]) at[node] = add(held[i], drift[i], n * h)
        for (let i = 1; i < last; i++) {
          const a = at[i - 1], b = at[i], c = at[i + 1]
          speed[i] = add(speed[i], { x: a.x + c.x - 2 * b.x, y: a.y + c.y - 2 * b.y, z: a.z + c.z - 2 * b.z }, pull * h)
          speed[i].y -= C.gravity * h
          // It rubs on the vest, so it is the wearer's own speed it settles to.
          const s = i / last, carried = add(add({ x: 0, y: 0, z: 0 }, drift[0], 1 - s), drift[1], s)
          speed[i] = add(carried, add(speed[i], carried, -1), drag)
        }
        for (let i = 1; i < last; i++) {
          at[i] = add(at[i], speed[i], h)
          hold(lens, i)
        }
      }
      at[0] = now[0]
      at[last] = now[1]
      held = now
      for (let i = 0; i <= last; i++) {
        const from = add(at[i], lens.at, -1)
        local.set([dot(from, lens.right), dot(from, lens.up), dot(from, lens.back)], i * 3)
      }
    },
  }
}

/** One long wire wound into coils. Each vertex is only its place along the
 * cord, its turn around the coil and its turn around the wire: the shader
 * bends it, so nothing is uploaded again as it swings. */
export function coilGeometry(perTurn: number, sides: number) {
  const rings = C.coil.turns * perTurn
  const winding = new Float32Array((rings + 1) * sides * 3)
  const index = new Uint16Array(rings * sides * 6)
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j < sides; j++) {
      winding.set([i / rings, 2 * Math.PI * (i % perTurn) / perTurn, 2 * Math.PI * j / sides], (i * sides + j) * 3)
    }
  }
  let n = 0
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides
      index.set([a, b, a + sides, b, b + sides, a + sides], n)
      n += 6
    }
  }
  return { winding, index }
}
