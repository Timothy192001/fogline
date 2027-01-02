// Close-up cloth for the point-shooting viewmodel's gloves and sleeves. The
// hands fill the bottom of every frame, so the weave, creases and wear are
// worked out per pixel at a real size in millimetres, and fade out before they
// are finer than the pixels that carry them. No three import.
import { tailoringColour, tailoringHead } from './tailoring.ts'

export interface Cloth {
  /** Millimetres between ridges, and how much they shade. 0 has no weave. */
  weave: number
  thread: number
  /** Height in millimetres of lumps 26 mm and 8 mm across. */
  relief: readonly [broad: number, mid: number]
  /** How dark the bottom of a fold goes. */
  crease: number
  /** Plaster dust and rubbed fibre on the raised parts. */
  dust: number
  /** Gloss, against 1 for a smooth surface. Any more than a little lays a flat
   * grey film over dark cloth. */
  sheen: number
  /** Hem, strap, seam and hard creases (tailoring.ts). Sleeves only. */
  tailored?: boolean
}

export const CLOTH = {
  /** Knitted glove back, bunched over the joints. */
  knit: { weave: 1.9, thread: 0.24, relief: [6, 2.2], crease: 0.6, dust: 0.012, sheen: 0.03 },
  /** Twill jacket. Its big folds are in the sleeve's shape (armSleeve.ts). */
  twill: { weave: 1.2, thread: 0.16, relief: [8, 1.8], crease: 0.7, dust: 0.007, sheen: 0.02, tailored: true },
  /** Moulded pads on the knuckles and the wrist strap. */
  rubber: { weave: 0, thread: 0, relief: [0.5, 0.35], crease: 0.25, dust: 0.01, sheen: 0.16 },
} as const satisfies Record<string, Cloth>

export type ClothName = keyof typeof CLOTH

const f = (n: number) => n.toFixed(4)

export const clothVertexHead = /* glsl */ `
  #ifdef USE_CLOTH_GRAIN
    attribute vec3 grain;
    attribute float fold;
  #endif
  varying vec3 vCloth, vClothFace;
  varying float vFold;
`
/** Millimetres on the cloth itself, so nothing swims as the hands move. */
export const clothVertexBody = /* glsl */ `
  #ifdef USE_CLOTH_GRAIN
    vCloth = grain;
    vFold = fold;
    vClothFace = vec3(grain.xy / 45.0, 0.0);
  #else
    vCloth = position * 1000.0;
    vClothFace = normal;
    vFold = 0.0;
  #endif
`

export const clothFragmentHead = /* glsl */ `
  varying vec3 vCloth, vClothFace;
  varying float vFold;
  float clothHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  // Value noise in x, its slope in yzw.
  vec4 clothNoise(vec3 x) {
    vec3 i = floor(x), w = x - i;
    vec3 u = w * w * (3.0 - 2.0 * w), du = 6.0 * w * (1.0 - w);
    float a = clothHash(i), b = clothHash(i + vec3(1, 0, 0)), c = clothHash(i + vec3(0, 1, 0)), d = clothHash(i + vec3(1, 1, 0));
    float e = clothHash(i + vec3(0, 0, 1)), g = clothHash(i + vec3(1, 0, 1)), h = clothHash(i + vec3(0, 1, 1)), k = clothHash(i + vec3(1, 1, 1));
    float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g;
    float k7 = -a + b + c - d + e - g - h + k;
    return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * (vec3(k1, k2, k3) + k4 * vec3(u.y, u.x, 0.0) + k5 * vec3(0.0, u.z, u.y) + k6 * vec3(u.z, 0.0, u.x) + k7 * u.yzx * u.zxy));
  }
  ${tailoringHead}
`

/** Goes after the map chunk: tints diffuseColor and leaves the slope for later. */
export const clothColour = ({ weave, thread, relief, crease, dust, tailored }: Cloth) => /* glsl */ `
  vec3 clothSlope;
  {
    vec4 broad = clothNoise(vCloth / 26.0), mid = clothNoise(vCloth / 8.0 + 7.0);
    clothSlope = ${f(relief[0] / 26)} * broad.yzw + ${f(relief[1] / 8)} * mid.yzw;
    float shade = (0.8 + 0.4 * broad.x) * (0.88 + 0.24 * mid.x);
    // Little light reaches down between the folds, or into the dips of the knit.
    shade *= 1.0 - ${f(crease)} * smoothstep(0.1, -0.9, vFold + 1.6 * (broad.x - 0.62));
    shade *= 1.0 + 0.22 * max(vFold, 0.0);
    ${tailored ? tailoringColour() : ''}
    ${weave ? /* glsl */ `
      const float WEAVE = ${f(2 * Math.PI / weave)};
      vec3 a = abs(vClothFace);
      #ifdef USE_CLOTH_GRAIN
        vec2 q = vec2(atan(vCloth.y, vCloth.x) * 45.0, vCloth.z);
        float ridge = sin((q.x + 0.6 * q.y) * WEAVE); // twill runs on the bias
      #else
        vec2 q = a.x > a.y && a.x > a.z ? vCloth.yz : a.y > a.z ? vCloth.xz : vCloth.xy;
        float ridge = sin(q.x * WEAVE) * sin(q.y * WEAVE);
      #endif
      float pixel = length(fwidth(vCloth));
      shade *= 1.0 + ${f(thread)} * ridge * (1.0 - smoothstep(0.22, 0.55, pixel / ${f(weave)}));` : ''}
    diffuseColor.rgb *= shade;
    diffuseColor.rgb += vec3(1.0, 0.9, 0.72) * ${f(dust)} * smoothstep(0.55, 0.9, broad.x) * mid.x;
  }
`

/** Goes after the normal maps: tips the normal by the slope of the relief. The
 * cloth's millimetres vary linearly over a triangle, so this has no facets. */
export const clothNormal = /* glsl */ `
  {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px);
    float det = dot(px, r1);
    // Slope is mm per mm. View space is in metres.
    vec2 rise = 0.001 * vec2(dot(clothSlope, dFdx(vCloth)), dot(clothSlope, dFdy(vCloth)));
    vec3 tipped = abs(det) * normal - sign(det) * (rise.x * r1 + rise.y * r2);
    if (dot(tipped, tipped) > 0.0) normal = normalize(tipped);
  }
`
