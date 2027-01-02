// The host drives the hand in metres. Local workshop dimensions are mm.
// Hold the charger in its guide as the stack continues down into the box.
export function stripTravel(handY: number) {
  const dy = Math.max(0, handY * 1000 - 30)
  return Math.max(0, 60 - dy)
}

export const chamberStep = Math.PI / 3
export function chamber(i: number) {
  return { x: -11 * Math.sin(i * chamberStep), y: 11 * Math.cos(i * chamberStep) }
}

const clamp = (x: number) => Math.max(0, Math.min(1, x))

// Track only visual indexing. The host owns ammo, reload speed and the
// actual spent cases. Using absolute angles is safe on repeated scene passes.
export class Extractor {
  private loadedAt = 0
  private seated = false
  private open = 0
  private reach = 0
  private index = 0

  pose(hinge: number, rotation: number, handY: number) {
    this.open = clamp(-hinge / 0.85)
    this.index = Math.round(rotation / chamberStep)
    this.reach = clamp((handY + 0.06) / 0.14)
    if (this.open === 0) {
      if (this.seated) this.loadedAt = this.index
      this.seated = false
    } else if (this.open > 0.95 && this.reach >= 0.995) {
      this.seated = true
    }
  }

  get lift() {
    return 9 * Math.sin(Math.PI * clamp((this.open - 0.36) / 0.64))
  }

  // mm behind the cylinder, or null for an empty chamber. Bring the fresh
  // rounds in with the loading hand, slightly staggered around the circle.
  offset(i: number) {
    if (this.seated) return 0
    const since = (i + this.index) % 6
    if (since >= this.index - this.loadedAt || this.open < 0.985) return this.lift
    if (this.reach < 0.36) return null
    return 48 * (1 - clamp((this.reach - 0.36 - since * 0.04) / (0.64 - since * 0.04)))
  }
}
