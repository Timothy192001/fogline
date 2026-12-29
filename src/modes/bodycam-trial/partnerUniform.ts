// The partner's duty uniform: a living soldier's body from the main game, whose
// khaki is dyed here. No three import, so node can test it.

/** Relative to the page's base. The clips and skeleton match the zombies'. */
export const PARTNER_MODEL = 'models/rb_soldier_2.json'

type Rgb = readonly [number, number, number]

/** Mean linear colour of the cloth in the model's own textures. */
const KHAKI: Rgb = [0.125, 0.087, 0.033]

/** What each part should average instead, as linear reflectance. Nearly neutral,
 * because the cool lamps bring the blue out. Much lighter bleaches in the beam. */
export const DUTY = {
  cloth: [0.03, 0.032, 0.038], // charcoal navy shirt, vest, trousers and boots
  pouches: [0.016, 0.0165, 0.0175], // black nylon
} as const satisfies Record<string, Rgb>

/** Material tint for one mesh of the model, at any of its detail levels, or
 * null for skin. A tint keeps the scanned folds, wear and stitching. */
export function dutyTint(mesh: string, material: string): Rgb | null {
  if (material !== 'mh_outfit') return null
  const [r, g, b] = mesh.startsWith('body_2') ? DUTY.pouches : DUTY.cloth
  return [r / KHAKI[0], g / KHAKI[1], b / KHAKI[2]]
}
