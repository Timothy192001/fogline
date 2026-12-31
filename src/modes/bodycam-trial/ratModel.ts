// The rat's body, posed afresh each frame into one small vertex buffer.
// Metres. No three import, so node can test it.
import type { Rat } from './rat.ts'

type Vec = [number, number, number]
type Ring = { at: Vec; wide: number; tall: number }

const BODY_SIDES = 8, LIMB_SIDES = 5
/** Nose to rump: back from the nose, half width, half height, height of the middle. */
const BODY: readonly (readonly [back: number, wide: number, tall: number, y: number])[] = [
  [0, 0.002, 0.002, 0.019], [0.01, 0.007, 0.007, 0.02], [0.03, 0.014, 0.0135, 0.026], [0.048, 0.017, 0.017, 0.03],
  [0.066, 0.0165, 0.0175, 0.03], [0.095, 0.023, 0.0245, 0.031], [0.13, 0.027, 0.028, 0.035], [0.165, 0.031, 0.031, 0.037],
  [0.19, 0.027, 0.027, 0.033], [0.207, 0.015, 0.016, 0.026], [0.214, 0.003, 0.003, 0.023],
]
const MIDDLE = 0.105 // from the nose back to the point the brain moves
const NECK = MIDDLE - 0.085
const TAIL_RINGS = 9, LEG_RINGS = 4, EAR_RINGS = 3

const FUR: Vec = [0.15, 0.122, 0.092], BELLY: Vec = [0.21, 0.18, 0.145], SKIN: Vec = [0.23, 0.145, 0.12], DARK: Vec = [0.03, 0.022, 0.018]

/** Rings of vertices, one tube after another. */
const TUBES = [
  { rings: BODY.length, sides: BODY_SIDES }, { rings: TAIL_RINGS, sides: LIMB_SIDES },
  ...Array.from({ length: 4 }, () => ({ rings: LEG_RINGS, sides: LIMB_SIDES })),
  ...Array.from({ length: 2 }, () => ({ rings: EAR_RINGS, sides: LIMB_SIDES })),
]

export function ratMesh() {
  const index: number[] = [], color: number[] = []
  let start = 0
  for (const [t, { rings, sides }] of TUBES.entries()) {
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < sides; k++) {
        const under = Math.sin(2 * Math.PI * k / sides) < -0.5
        color.push(...(t > 0 ? SKIN : !r ? DARK : under ? BELLY : FUR))
        if (!r) continue
        const a = start + (r - 1) * sides + k, b = start + (r - 1) * sides + (k + 1) % sides
        index.push(a, a + sides, b, b, a + sides, b + sides)
      }
    }
    start += rings * sides
  }
  return { index, color, position: new Float32Array(start * 3), normal: new Float32Array(start * 3) }
}

/** Where the parts of the body are, given how far back from the nose. */
function skeleton(o: Rat, floor: number) {
  const fx = Math.sin(o.heading), fz = Math.cos(o.heading)
  const run = Math.min(1, o.speed / 1.6), gallop = o.stride * 2 * Math.PI / (0.11 + 0.1 * run)
  return {
    run, gallop,
    /** Forward, to its right, and up from the tiles, into the world. */
    world(ahead: number, right: number, up: number): Vec {
      // The spine curls into a turn, about its middle.
      const curl = o.bend * ahead * Math.abs(ahead)
      if (ahead > NECK) {
        // Bent over the length of the neck, not hinged at one point.
        const long = ahead - NECK, turn = o.look * Math.min(1, long / 0.045)
        const c = Math.cos(turn), s = Math.sin(turn)
        ahead = NECK + long * c + right * s
        right = right * c - long * s
      }
      right -= curl
      return [o.x + fx * ahead - fz * right, floor + up, o.z + fz * ahead + fx * right]
    },
    /** What a gallop does to the back: it folds, then stretches and rocks. */
    lift(back: number) {
      const u = back / 0.214
      return run * (0.011 * Math.sin(Math.PI * u) * (1 + Math.sin(gallop)) + 0.012 * (u - 0.45) * Math.cos(gallop))
    },
    raised: (back: number) => 0.024 * o.alert * Math.max(0, 1 - back / 0.12),
  }
}

/** Both eyes, and the way each looks out along the floor. */
export function ratEyes(o: Rat, floor: number): { at: Vec; way: [x: number, z: number] }[] {
  const { world, lift, raised } = skeleton(o, floor)
  return [-1, 1].map(side => {
    // Set on the sides of the head, a little forward of square.
    const angle = o.heading + o.look - side * 0.95
    return { at: world(MIDDLE - 0.03, side * 0.0135, 0.034 + lift(0.03) + raised(0.03)), way: [Math.sin(angle), Math.cos(angle)] }
  })
}

/** Write the pose. `floor` is the height of the tiles. */
export function poseRat(o: Rat, floor: number, position: Float32Array, normal: Float32Array): void {
  const fx = Math.sin(o.heading), fz = Math.cos(o.heading)
  const { run, gallop, world, lift, raised } = skeleton(o, floor)
  let write = 0

  /** `across` is roughly sideways. Without it, level and square to the tube. */
  function tube(rings: readonly Ring[], sides: number, across?: Vec) {
    for (const [i, { at, wide, tall }] of rings.entries()) {
      const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)]
      const d = [b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]], n = Math.hypot(...d) || 1
      const w = d.map(v => v / n)
      const hint = across ?? [-w[2], 0, w[0]]
      const along = hint[0] * w[0] + hint[1] * w[1] + hint[2] * w[2]
      const raw = hint.map((v, k) => v - along * w[k]), size = Math.hypot(...raw) || 1
      const s = raw.map(v => v / size)
      const u = [s[1] * w[2] - s[2] * w[1], s[2] * w[0] - s[0] * w[2], s[0] * w[1] - s[1] * w[0]]
      const lean = (a.wide + a.tall - b.wide - b.tall) / 2 / n // the ends face outwards
      for (let k = 0; k < sides; k++) {
        const c = Math.cos(2 * Math.PI * k / sides), e = Math.sin(2 * Math.PI * k / sides)
        const m = [0, 1, 2].map(j => s[j] * c / Math.max(wide, 1e-4) + u[j] * e / Math.max(tall, 1e-4))
        const long = Math.hypot(...m) || 1, whole = Math.hypot(1, lean)
        for (let j = 0; j < 3; j++) {
          position[write] = at[j] + s[j] * c * wide + u[j] * e * tall
          normal[write++] = (m[j] / long + w[j] * lean) / whole
        }
      }
    }
  }

  const right: Vec = [-fz, 0, fx]
  // It never stops testing the air.
  const sniff = (1 - run) * 0.0016 * Math.sin(o.timer * 46)

  tube(BODY.map(([back, wide, tall, y], i) => ({
    at: world(MIDDLE - back, 0, y + lift(back) + raised(back) + (i < 2 ? sniff : 0)), wide, tall,
  })), BODY_SIDES)

  const root = world(MIDDLE - 0.19, 0, 0.029 + lift(0.19))
  tube([root, ...o.tail.map(({ x, z }, i): Vec => {
    const u = (i + 1) / o.tail.length
    // Carried clear of the floor at a run, dragged along it otherwise.
    return [x, floor + 0.027 * (1 - u) ** 2 + 0.004 + run * 0.018 * Math.sin(Math.PI * u * 0.8), z]
  })].map((at, i) => {
    const radius = 0.0052 * (1 - 0.8 * i / o.tail.length)
    return { at, wide: radius, tall: radius }
  }), LIMB_SIDES)

  for (const [back, side, late] of [[0.078, -1, 0], [0.078, 1, 0.5], [0.17, -1, 3], [0.17, 1, 3.5]]) {
    const hind = back > 0.1, phase = gallop + late
    const reach = run * 0.034 * Math.sin(phase), up = run * 0.016 * Math.max(0, Math.cos(phase))
    const ahead = MIDDLE - back, out = side * (hind ? 0.025 : 0.017)
    const hip = world(ahead, out * 0.8, 0.028 + lift(back)), knee = world(ahead + reach * 0.5 + (hind ? 0.012 : -0.006), out, 0.015 + up * 0.7)
    const heel = world(ahead + reach - (hind ? 0.008 : 0), out, 0.004 + up), toe = world(ahead + reach + 0.016, out * 1.1, 0.0025 + up)
    const thick = hind ? 0.012 : 0.008
    tube([{ at: hip, wide: thick, tall: thick }, { at: knee, wide: 0.0055, tall: 0.0055 },
      { at: heel, wide: 0.004, tall: 0.004 }, { at: toe, wide: 0.003, tall: 0.002 }], LIMB_SIDES, right)
  }

  for (const side of [-1, 1]) {
    const y = 0.041 + lift(0.05) + raised(0.05)
    const ear = (up: number, out: number, wide: number) => ({ at: world(MIDDLE - 0.052, side * (0.011 + out), y + up), wide, tall: 0.0022 })
    tube([ear(0, 0, 0.004), ear(0.007, 0.004, 0.0075), ear(0.014, 0.006, 0.002)], LIMB_SIDES, right)
  }
}
