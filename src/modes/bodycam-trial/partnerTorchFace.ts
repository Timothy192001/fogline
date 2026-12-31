// The partner's torch face, seen from the wearer's chest camera. Pure logic,
// no three import, so node can test it. Metres, radians and linear radiance in
// the scene's HDR target (the bodycam bloom starts near 0.32).
//
// Straight down the axis the reflector is full of the bulb's image: a clipped
// white point that blooms. Off the axis the reflector goes dark, a moment later
// the bare bulb slips behind the bezel, and what is left is dull glass that
// only glints when the wearer's own light rakes across it.

export const TORCH_FACE = {
  /** Radiance of the bulb's image on the axis, at rated power. */
  core: 22,
  /** Radiance of the lit reflector around it, at rated power. */
  fill: 5,
  /** The bare bulb seen past the edge of the beam, through the glass. */
  side: 0.9,
  /** Glow of the reflector's dark interior, well under the bloom threshold. */
  ember: 0.012,
  /** The bulb stays in view a little past the beam, then hides by this many cones. */
  sideFrom: 0.6,
  sideTo: 2.4,
  /** Disc radii, as a fraction of the lens. */
  bulb: 0.2,
  spotNarrow: 0.3,
  spotWide: 0.92,
  /** A lens seen almost edge-on fades out before it turns to a sliver. */
  grazing: 0.16,
  /** Allow a hot boost from another module, but never a runaway. */
  maxPower: 1.6,
  /** Lens search, in torch-local metres. */
  maxRadius: 0.05,
  maxOffset: 0.04,
  minAlignment: 0.96,
  /** The partner loads late. Look for them this often while unbound. */
  scanInterval: 0.25,
} as const

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** What fraction of the beam lands on someone `off` radians from its axis.
 * Mirrors three's spot cone, so the lens and the light it throws agree. */
export function beamProfile(off: number, cone: number, penumbra: number): number {
  if (!(cone > 0) || !(off >= 0) || off >= cone) return 0
  const outer = Math.cos(cone), inner = Math.cos(cone * (1 - clamp01(penumbra)))
  if (inner - outer < 1e-9) return 1
  return smooth(outer, inner, Math.cos(off))
}

/** 0 when switched off, 1 at rated output. `rated` is the light's own
 * intensity when the torch was found. */
export function torchPower(intensity: number, rated: number, on: boolean): number {
  if (!on || !(rated > 0) || !(intensity > 0)) return 0
  return Math.min(TORCH_FACE.maxPower, intensity / rated)
}

export interface FaceInput {
  /** The light's live intensity and the one it was found with. */
  intensity: number
  rated: number
  /** The light, its torch and its scene are all visible. */
  on: boolean
  /** Angle between the beam's axis and the direction to the camera. */
  off: number
  /** Cosine between the lens normal and the direction to the camera. Negative behind the glass. */
  facing: number
  cone: number
  penumbra: number
}

export interface Face {
  /** Radiance of the bulb point. */
  core: number
  /** Radiance of the lit reflector. */
  fill: number
  /** Radius of the lit part of the reflector, as a fraction of the lens. */
  spread: number
  /** Dull glow of the dark glass. */
  ember: number
}

export const DARK_FACE: Readonly<Face> = Object.freeze({ core: 0, fill: 0, spread: TORCH_FACE.spotNarrow, ember: 0 })

/** The lens as the camera sees it this frame. */
export function torchFace(input: FaceInput): Face {
  const power = torchPower(input.intensity, input.rated, input.on)
  // From behind the glass there is only the casing. The lens is single-sided
  // as well, but never trust the depth buffer with a bright disc.
  if (!(input.facing > 0) || !Number.isFinite(input.off)) return { ...DARK_FACE }
  const edge = smooth(0, TORCH_FACE.grazing, input.facing)
  const hot = beamProfile(input.off, input.cone, input.penumbra)
  const spread = TORCH_FACE.spotNarrow + (TORCH_FACE.spotWide - TORCH_FACE.spotNarrow) * hot
  if (power === 0) return { core: 0, fill: 0, spread, ember: 0 }
  const side = 1 - smooth(input.cone * TORCH_FACE.sideFrom, input.cone * TORCH_FACE.sideTo, input.off)
  return {
    core: power * edge * (TORCH_FACE.core * hot * hot + TORCH_FACE.side * side * input.facing),
    fill: power * edge * TORCH_FACE.fill * hot ** 1.5,
    spread,
    ember: power * edge * TORCH_FACE.ember * input.facing,
  }
}

/** Radiance at `r` (0 centre, 1 rim) across the lens. Same as the shader. */
export function faceRadiance(face: Face, r: number): number {
  const bezel = 1 - smooth(0.84, 0.97, r)
  const bulb = Math.exp(-(r * r) / (TORCH_FACE.bulb * TORCH_FACE.bulb))
  const spot = Math.exp(-(r * r) / (face.spread * face.spread))
  return bezel * (face.core * bulb + face.fill * spot + face.ember * (0.4 + 0.6 * (1 - r)))
}

/** A child of the torch that might be its lens, measured in the torch's frame. */
export interface LensCandidate {
  /** Half the larger side of the flat bounds. */
  radius: number
  /** Larger side over smaller side. 1 for a disc. */
  roundness: number
  /** Thickness of the bounds, metres. */
  depth: number
  /** Distance from the light's origin to the disc's centre. */
  offset: number
  /** Cosine between the disc's normal and the beam axis. */
  alignment: number
  /** One plain material, not instanced or skinned. */
  plain: boolean
}

/** Index of the torch's lens among its parts, or -1. The nearest flat disc
 * that faces down the beam wins, so a casing, a haze or a strap never does. */
export function pickLens(candidates: readonly LensCandidate[]): number {
  let best = -1, nearest = Infinity
  candidates.forEach((c, i) => {
    if (!c.plain || !(c.radius > 0) || c.radius > TORCH_FACE.maxRadius) return
    if (!(c.roundness <= 1.12) || !(c.depth <= c.radius * 0.1)) return
    if (!(c.offset <= TORCH_FACE.maxOffset) || !(c.alignment >= TORCH_FACE.minAlignment)) return
    if (c.offset < nearest) [best, nearest] = [i, c.offset]
  })
  return best
}

/** Something that can be released. */
export interface Disposable { dispose(): void }

/** A mesh, or anything else holding one material. */
export interface Slot<M> { material: M }

/**
 * Lends the lens a face for as long as it is the torch's, then hands the
 * original back. Never clobbers someone else's swap, and copes with an owner
 * that disposes "its" material while ours is the one in the slot.
 */
export class FaceSwap<M extends Disposable> {
  private slot: Slot<M> | undefined
  private original: M | undefined
  private face: M | undefined

  get bound(): boolean { return !!this.slot }
  get lens(): Slot<M> | undefined { return this.slot }

  /** Put `face` on the lens. Any earlier lens gets its own material back. */
  bind(slot: Slot<M>, face: M): void {
    if (this.slot === slot && this.face === face) return
    this.release()
    this.slot = slot
    this.original = slot.material
    this.face = face
    slot.material = face
  }

  /** Still ours? If someone else put another material on, step aside and leave it. */
  held(): boolean {
    if (!this.slot) return false
    if (this.slot.material === this.face) return true
    const face = this.face
    this.clear()
    face?.dispose()
    return false
  }

  /** Detached or leaving: restore the original and drop the face. */
  release(): void {
    const { slot, original, face } = this
    if (!slot) return
    // Clear first, so the dispose event this raises is not taken for the owner's.
    this.clear()
    if (slot.material === face && original) slot.material = original
    face?.dispose()
  }

  /** The owner disposed the face, believing it was the original. Put the
   * original back and finish what they meant to do. Returns true if handled. */
  ownerDisposed(face: M): boolean {
    const { slot, original } = this
    if (!slot || face !== this.face) return false
    this.clear()
    if (slot.material === face && original) slot.material = original
    original?.dispose()
    return true
  }

  private clear() {
    this.slot = this.original = this.face = undefined
  }
}
