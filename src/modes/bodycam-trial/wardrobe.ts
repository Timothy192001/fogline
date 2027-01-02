// Three bodies play every zombie in the hall, and each comes back after it is
// put down. This redresses one on its way back, so that the next through the
// dark is somebody else. No three import, so node can test it.
type Rgb = readonly [number, number, number]

export interface Outfit {
  /** Linear tint of the shirt. The cloth keeps its own folds, wear and dirt. */
  shirt: Rgb
  trousers: Rgb
}

/** The trousers in the scans are near black, so they need far more than a
 * shirt to end up the same shade. Plain cloth only: stripes on bodies like
 * these would look like a camp uniform. */
export const OUTFITS = {
  pyjamas: { shirt: [0.54, 0.63, 0.73], trousers: [2.1, 2.4, 2.75] },
  gown: { shirt: [1.12, 1.1, 1], trousers: [3.6, 3.4, 2.9] },
  scrubs: { shirt: [0.3, 0.46, 0.38], trousers: [1.5, 2.3, 1.9] },
  porter: { shirt: [0.13, 0.16, 0.22], trousers: [0.75, 0.8, 0.9] },
  cardigan: { shirt: [0.42, 0.24, 0.14], trousers: [1.5, 1.45, 1.3] },
} as const satisfies Record<string, Outfit>
export type OutfitName = keyof typeof OUTFITS
const NAMES = Object.keys(OUTFITS) as OutfitName[]

/** Multiplies what the rot leaves of their colour. */
export const PALLORS: readonly Rgb[] = [[1, 1, 1], [1.12, 1.02, 0.74], [0.8, 0.86, 1.02], [0.7, 0.6, 0.55]]
/** Black, brown as scanned, sandy, grey. */
export const HAIR: readonly Rgb[] = [[0.35, 0.35, 0.38], [1, 1, 1], [2.3, 1.7, 1.05], [3, 3.1, 3.2]]

export const HEIGHT = { least: 0.94, most: 1.055 } as const

export interface Look {
  /** Null is the clothes the body was scanned in. */
  outfit: OutfitName | null
  pallor: number
  hair: number
  /** Against the body's own height. */
  height: number
  /** Moves the sores and stains to other places. Null leaves them. */
  decay: readonly [number, number] | null
}

/** How each body first walks in. The three of them already differ. */
export const FIRST: Look = { outfit: null, pallor: 0, hair: 1, height: 1, decay: null }

/** Somebody new. Never dressed as this body last was, or as anyone else is. */
export function nextLook(last: Look, others: readonly Look[], random: () => number): Look {
  const pick = <T>(from: readonly T[]) => from[Math.min(from.length - 1, Math.floor(random() * from.length))]
  const worn = new Set([last, ...others].map(look => look.outfit))
  const fresh = NAMES.filter(name => !worn.has(name))
  const besides = (list: readonly unknown[], taken: number) => list.map((_, i) => i).filter(i => i !== taken)
  // Pull away from the last height too, or two in a row can look the same.
  const middle = (HEIGHT.least + HEIGHT.most) / 2
  const [from, to] = last.height > middle ? [HEIGHT.least, middle] : [middle, HEIGHT.most]
  return {
    outfit: pick(fresh.length ? fresh : NAMES.filter(name => name !== last.outfit)),
    pallor: pick(besides(PALLORS, last.pallor)),
    hair: pick(besides(HAIR, last.hair)),
    height: from + (to - from) * random(),
    decay: [random(), random()],
  }
}

/** Where the sleeves end, as v down the outfit's texture. All three outfits
 * are laid out alike, but the labourer's sleeves are short. */
export const cuff = (model: string) => model === 'rb_zombie' ? 0.733 : 0.83

export const dressVertexHead = 'varying vec3 vDress;'
export const dressVertex = 'vDress = position;'

export const outfitHead = /* glsl */ `
  varying vec3 vDress;
  uniform vec4 dyeShirt; // rgb, and how much of it
  uniform vec3 dyeTrousers, pallor;
  uniform float cuffAt;
`
/** After the rot, which lifts the blood out of the scan and paints its own.
 * Before the bullet wounds. */
export const outfitBody = /* glsl */ `
  {
    vec2 c = vMapUv;
    vec3 cloth = diffuseColor.rgb;
    // The body of the shirt runs down the middle of the sheet, the sleeves
    // down both sides of it below the trousers. Hands, bare arms and shoes
    // fill the bottom corners and are not dyed.
    float side = 1.0 - step(0.29, c.x) * step(c.x, 0.73);
    float shoe = 1.0 - smoothstep(0.1, 0.13, vDress.y);
    float bare = side * step(cuffAt, c.y) * (1.0 - shoe);
    vec3 dye = mix(dyeShirt.rgb, dyeTrousers, side * step(c.y, 0.425));
    // Blood is far redder than any of the cloth, however dirty.
    float bloody = smoothstep(0.85, 1.7, cloth.r / (cloth.g + cloth.b + 0.0008));
    cloth = mix(cloth, dot(cloth, vec3(0.3, 0.59, 0.11)) * dye, dyeShirt.a * (1.0 - bloody) * (1.0 - shoe) * (1.0 - bare));
    diffuseColor.rgb = cloth * mix(vec3(1.0), pallor, bare);
  }
`

export const faceHead = /* glsl */ `
  uniform vec3 pallor, hairDye;
`
/** Straight after the texture is read, while hair is still the darkest thing
 * on it. */
export const faceBody = /* glsl */ `
  // The eyes and the inside of the mouth sit apart, at the foot of the sheet.
  float dressFace = 1.0 - step(0.6, vMapUv.y) * step(vMapUv.x, 0.33);
  float dressHair = dressFace * (1.0 - smoothstep(0.02, 0.075, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))));
`
/** After the rot, which takes most of the colour out of skin. */
export const faceTone = 'diffuseColor.rgb *= mix(vec3(1.0), mix(pallor, hairDye, dressHair), dressFace);'
