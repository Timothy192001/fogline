// Use the garment's bind space. The animation can be halfway through a turn
// when the model appears, so the current pose isn't a reliable cutting pattern.
interface Point { x: number; y: number; z: number }

function difference(a: Point, b: Point) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function unit(v: Point) {
  const length = Math.hypot(v.x, v.y, v.z)
  if (!Number.isFinite(length) || length < 1e-5) return
  return { x: v.x / length, y: v.y / length, z: v.z / length }
}

function cross(a: Point, b: Point) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

/** The partner looks along +Z. Anatomical right is -X, also the reading
 * direction when seen from behind. Remove any tilt along the shoulder line
 * from the spine axis before projecting the lettering. */
export function tabFrame(left: Point, right: Point, spine: Point) {
  const span = difference(right, left)
  const across = unit(span)
  if (!across) return
  const rise = difference({
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
    z: (left.z + right.z) / 2,
  }, spine)
  const rear = unit(cross(across, rise))
  if (!rear) return
  const up = cross(rear, across)
  const width = Math.hypot(span.x, span.y, span.z) * 0.38
  // Clear the pack strap just above spine_03 while staying below the collar.
  const lift = 0.69
  const center = {
    x: spine.x + rise.x * lift,
    y: spine.y + rise.y * lift,
    z: spine.z + rise.z * lift,
  }
  return { center, across, up, rear, width, height: width * 0.44 }
}

export function projectTab(frame: NonNullable<ReturnType<typeof tabFrame>>, point: Point) {
  const p = difference(point, frame.center)
  return {
    u: 0.5 + dot(p, frame.across) / frame.width,
    v: 0.5 + dot(p, frame.up) / frame.height,
    depth: dot(p, frame.rear),
  }
}

/** One owner at a time, including when a new partner takes the old one's
 * place between frames. A missing rig costs no textures or draw calls. */
export function followPartner<Rig>(attach: (rig: Rig) => (() => void) | undefined) {
  let current: Rig | undefined
  let release: (() => void) | undefined
  return (rig: Rig | undefined) => {
    if (current === rig) return
    release?.()
    release = rig === undefined ? undefined : attach(rig)
    // An empty group may enter the scene before its skin is ready.
    current = release ? rig : undefined
  }
}

type Sample = ReturnType<typeof projectTab>

/** Keep only outward faces on the back that intersect the tab's UV box.
 * Positive winding in this projection faces the reader. */
export function rearTriangle(a: Sample, b: Sample, c: Sample) {
  if (Math.min(a.depth, b.depth, c.depth) <= 0 ||
      Math.max(a.u, b.u, c.u) < 0 || Math.min(a.u, b.u, c.u) > 1 ||
      Math.max(a.v, b.v, c.v) < 0 || Math.min(a.v, b.v, c.v) > 1) return false
  return (b.u - a.u) * (c.v - a.v) > (b.v - a.v) * (c.u - a.u)
}

// FL7. Broad strokes keep the letters distinct at bodycam resolution. Coordinates
// are in the 256 × 128 pattern, measured from the top left.
function lettering(x: number, y: number) {
  if (y < 34 || y >= 94) return false
  if (x >= 44 && x < 94) return x < 61 || y < 48 || (x < 88 && y >= 58 && y < 71)
  if (x >= 103 && x < 148) return x < 120 || y >= 80
  if (x < 153 || x >= 207) return false
  const diagonal = x + (y - 48) * 0.55
  return y < 48 || (diagonal >= 188 && diagonal < 207)
}

/** Bottom row first for a DataTexture. Leave a transparent gutter for
 * clamped UVs on triangles extending beyond the folded edge. */
export function weaveTab() {
  const pixels = new Uint8ClampedArray(256 * 128 * 4)
  let seed = 37
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const dx = Math.min(x, 255 - x) - 12, dy = Math.min(y, 127 - y) - 11
      const edge = Math.min(dx, dy)
      if (edge < 0 || (dx < 8 && dy < 8 && (8 - dx) ** 2 + (8 - dy) ** 2 > 64)) continue
      const letter = lettering(x, y)
      const seam = edge >= 7 && edge <= 10
      const stitch = seam && (edge === 8 || edge === 9) && (dx < dy ? y : x) % 9 < 6
      const cloth = stitch ? 67 : seam ? 13 : edge < 4 ? 17 : 28
      // Raised horizontal thread laid across diagonal twill. A fixed seed
      // keeps the fibres identical when a new partner joins.
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const ridge = letter ? y % 3 : (x + 2 * y) % 4
      const shade = (ridge === 0 ? 0.81 : 1.04) + (seed / 0x100000000 - 0.5) * 0.2
      const i = 4 * ((127 - y) * 256 + x)
      pixels[i] = (letter ? 224 : cloth) * shade
      pixels[i + 1] = (letter ? 218 : cloth + 2) * shade
      pixels[i + 2] = (letter ? 202 : cloth + 4) * shade
      pixels[i + 3] = 255
    }
  }
  return new Uint8Array(pixels.buffer)
}
