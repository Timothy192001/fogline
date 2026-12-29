// What the visible pistol is made of: a black-oxide slide rubbed grey along its
// corners, over a stippled polymer frame. Worked out per pixel at a real size,
// with the same noise as the gloves (viewmodelCloth.ts). No three import.
export interface Gunmetal {
  /** 0 is a mirror, 1 is chalk. */
  rough: number
  /** Light returned head-on, before the finish wears through. */
  sheen: number
  /** Extra light returned at a glance. High values trace every edge in white. */
  rim: number
  /** How readily corners rub through to bare metal. 0 never does. */
  wear: number
  /** Slope of the machining marks (steel) or the stipple (polymer). */
  relief: number
  /** Noise cells per millimetre. Marks run along the bore, so they are long in z. */
  grain: readonly [x: number, y: number, z: number]
}

export const GUNMETAL = {
  oxide: { rough: 0.38, sheen: 0.12, rim: 0.3, wear: 1, relief: 0.05, grain: [0.9, 0.9, 0.05] },
  polymer: { rough: 0.62, sheen: 0.04, rim: 0.08, wear: 0, relief: 0.35, grain: [0.7, 0.7, 0.7] },
} as const satisfies Record<string, Gunmetal>

export type GunmetalName = keyof typeof GUNMETAL

/** Bare steel under the finish: its colour, and how much light it returns. */
export const BARE = { tint: 0.2, sheen: 0.5 } as const

/** A corner starts to show metal at `from` and is rubbed bright by `to`. Flat
 * faces score 0 and the middle of a 45 degree bevel 0.29. */
export const WEAR = { from: 0.14, to: 0.36, patches: 0.3 } as const

/** How far the finish has gone, 0 to 1. `face` is the part's own unit normal
 * and `patch` is noise from 0 to 1. Match `gunWorn` in the shader. */
export function worn(face: readonly [number, number, number], patch: number, wear: number): number {
  const corner = 1 - Math.max(...face.map(Math.abs))
  const t = Math.min(1, Math.max(0, (corner + WEAR.patches * (patch - 0.55) - WEAR.from) / (WEAR.to - WEAR.from)))
  return wear * t * t * (3 - 2 * t)
}

const f = (n: number) => n.toFixed(4)

/** Goes after the map chunk. Leaves `clothSlope` for clothNormal to use. */
export const gunColour = ({ wear, relief, grain }: Gunmetal) => /* glsl */ `
  vec3 clothSlope;
  float gunWorn, gunGrease;
  {
    // Hands and holsters rub along the bore, so prints are drawn out that way.
    vec4 print = clothNoise(vCloth * vec3(0.2, 0.2, 0.035)), mid = clothNoise(vCloth / 6.0 + 7.0);
    const vec3 GRAIN = vec3(${grain.map(f).join(', ')});
    vec4 fine = clothNoise(vCloth * GRAIN + 19.0);
    // Gone before it is finer than the pixels, or it would crawl as the gun sways.
    float close = 1.0 - smoothstep(0.22, 0.55, length(fwidth(vCloth)) / 1.4);
    clothSlope = ${f(relief)} * close * fine.yzw;
    vec3 a = abs(normalize(vClothFace));
    float corner = 1.0 - max(a.x, max(a.y, a.z));
    gunWorn = ${f(wear)} * smoothstep(${f(WEAR.from)}, ${f(WEAR.to)}, corner + ${f(WEAR.patches)} * (mid.x - 0.55));
    gunGrease = print.x - 0.5;
    diffuseColor.rgb *= (0.84 + 0.32 * print.x) * (0.85 + 0.3 * fine.x * close);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.975, 0.925) * ${f(BARE.tint)}, 0.7 * gunWorn);
  }
`

/** Goes after the roughness chunk: oily prints, and corners polished by a holster. */
export const gunRoughness = ({ rough, wear }: Gunmetal) => /* glsl */ `
  roughnessFactor = clamp(${f(rough)} + ${f(0.24 * wear)} * gunGrease - 0.06 * gunWorn, 0.2, 1.0);
`

/** Goes after the physical material is set up. */
export const gunSheen = ({ sheen }: Gunmetal) => /* glsl */ `
  material.specularColor = vec3(mix(${f(sheen)}, ${f(BARE.sheen)}, 0.7 * gunWorn));
`

/** What makes black steel read as steel is what it mirrors: the lit end of the
 * hall, ahead of the lens. Faces that look back at the lens mirror the dark
 * behind it and stay black. An even sheen instead turns the whole gun to grey
 * plastic. `light` is a GLSL colour. */
export const gunReflection = ({ rim }: Gunmetal, light: string) => /* glsl */ `
  {
    vec3 V = normalize(vViewPosition);
    float ahead = dot(reflect(-V, normal), vec3(0.0, 0.2, -0.98));
    ahead = smoothstep(0.75 * roughnessFactor, 1.05, ahead);
    vec3 mirror = material.specularColor + ${f(rim)} * pow(1.0 - max(dot(normal, V), 0.0), 5.0);
    // Handling dulls it in patches, so the light breaks up along the slide.
    reflectedLight.indirectSpecular += ${light} * mirror * (0.02 + 0.17 * ahead * ahead * (0.8 + 0.8 * gunGrease));
  }
`
