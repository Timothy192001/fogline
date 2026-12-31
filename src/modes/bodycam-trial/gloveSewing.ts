// What makes the wearer's gloves read as gloves: leather fingertips, seams down
// the sides of the fingers, cloth bunched at the knuckles, and shade where the
// hands close round the pistol. All per pixel, on the shapes weaponModel.ts
// builds. No three import, so node can test it.

export const GLOVE = {
  /** Millimetres. Pads run from the end of the finger back to this far short of the last joint. */
  tip: 5,
  /** The palm's leather comes up to here on the edge of the hand, from its middle. */
  palm: 2,
  /** Colour of the leather against the knit, linear. */
  leather: [0.42, 0.36, 0.3],
  /** Ditch either side of a finger, half width and depth in millimetres. */
  seam: { width: 0.9, depth: 0.55 },
  /** Folds across a joint: how far they reach along the finger, their spacing and depth. */
  crease: { reach: 7, pitch: 3.1, depth: 0.5 },
  /** Light lost between two fingers lying side by side. */
  gap: 0.5,
  /** Shade next to the pistol: how far it reaches in metres, and how dark it gets. */
  contact: { reach: 0.02, strength: 0.78 },
} as const

/** The pistol as two boxes in gun space (weaponModel.ts), metres. The second is
 * the grip, raked back by `rake` about X. */
export const PISTOL_BOXES = {
  slide: { centre: [0, 0.027, -0.0625], half: [0.0123, 0.025, 0.0945] },
  grip: { centre: [0, -0.05, 0.02], half: [0.0128, 0.056, 0.024] },
} as const

/** A finger segment's place on the glove, carried in its otherwise unused uv:
 * which bone, how long it is and how far along, in millimetres, and how far
 * round from the pad side, 0 to 1 with the back of the finger at a half. Zero
 * bone means the cuff, whose own uvs stay within 0 to 1, and PALM is the palm. */
export function sewnUv(round: number, along: number, length: number, bone: 1 | 2 | 3): [number, number] {
  return [2 * Math.round(length) + round, 1000 * bone + along]
}

/** The shader's reading of it. */
export function readSewn(u: number, v: number) {
  const bone = Math.floor((v + 500) / 1000)
  const length = 2 * Math.floor(u / 2)
  return { bone, round: u - length, length: length / 2, along: v - 1000 * bone }
}

/** Not a bone: the palm. Its u is the height above the middle of the hand. */
export const PALM = 5

interface Coordinates {
  readonly count: number
  getX(i: number): number
  getY(i: number): number
  getZ(i: number): number
  setXY(i: number, x: number, y: number): unknown
}

/** Mark a finger capsule running from the origin down -Z. Its own u already
 * goes round from the pad side, with a proper break where the ends meet. */
export function markFinger<G extends { attributes: Record<string, unknown> }>(geometry: G, length: number, bone: number): G {
  const position = geometry.attributes.position as Coordinates, uv = geometry.attributes.uv as Coordinates
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, ...sewnUv(uv.getX(i), -1000 * position.getZ(i), 1000 * length, bone as 1 | 2 | 3))
  }
  return geometry
}

/** Mark the block of the palm, the back of the hand up its +Y. */
export function markPalm<G extends { attributes: Record<string, unknown> }>(geometry: G): G {
  const position = geometry.attributes.position as Coordinates, uv = geometry.attributes.uv as Coordinates
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 1000 * position.getY(i), 1000 * PALM)
  return geometry
}

const f = (n: number) => n.toFixed(5)
const vec = (v: readonly number[]) => `vec3(${v.map(f).join(', ')})`
const { slide, grip } = PISTOL_BOXES

export const sewingVertexHead = /* glsl */ `
  varying vec2 vSewn;
`
export const sewingVertexBody = /* glsl */ `
  vSewn = uv;
`

export const sewingHead = /* glsl */ `
  varying vec2 vSewn;
  // Bone, millimetres along it, its length, and the turn round it.
  vec4 sewnAt(vec2 s) {
    float bone = floor((s.y + 500.0) / 1000.0), length2 = 2.0 * floor(s.x / 2.0);
    return vec4(bone, s.y - 1000.0 * bone, 0.5 * length2, s.x - length2);
  }
  // Millimetres from the seams at either side of a finger 20 mm thick.
  float seamAway(float round) { return 62.0 * abs(abs(round - 0.5) - 0.25); }
  // Height of the cloth in millimetres.
  float sewnHeight(vec2 at) {
    vec4 s = sewnAt(at);
    if (s.x < 0.5) return 0.0;
    if (s.x > 4.5) return -${f(GLOVE.seam.depth)} * (1.0 - smoothstep(0.0, ${f(GLOVE.seam.width)}, abs(at.x - ${f(GLOVE.palm)})));
    float ditch = 1.0 - smoothstep(0.0, ${f(GLOVE.seam.width)}, seamAway(s.w));
    // Folds sit at the joints: both ends of a segment, but not the fingertip or knuckle guard.
    float joint = min(s.x > 1.5 ? abs(s.y) : 99.0, s.x < 2.5 ? abs(s.z - s.y) : 99.0);
    float bunched = 1.0 - smoothstep(1.0, ${f(GLOVE.crease.reach)}, joint);
    // They wander a little as they go round.
    float fold = sin((s.y + 0.8 * sin(s.w * 25.1)) * ${f(2 * Math.PI / GLOVE.crease.pitch)});
    return -${f(GLOVE.seam.depth)} * ditch + ${f(GLOVE.crease.depth)} * bunched * fold;
  }
  // Millimetres onto the leather, less than nothing on the knit.
  float ontoLeather(vec4 s) {
    return s.x > 4.5 ? ${f(GLOVE.palm)} - vSewn.x : s.x > 2.5 ? s.y - ${f(GLOVE.tip)} : -99.0;
  }
`

/** Goes after the cloth's own colour. */
export const sewingColour = /* glsl */ `
  vec4 sewn = sewnAt(vSewn);
  if (sewn.x > 0.5) {
    // Millimetres to a pixel. Fine lines go before they turn to shimmer.
    float fine = 1.0 - smoothstep(0.8, 2.0, length(fwidth(vCloth)));
    float onto = ontoLeather(sewn);
    diffuseColor.rgb *= mix(vec3(1.0), ${vec(GLOVE.leather)}, smoothstep(-0.6, 0.6, onto));
    // The stitched edge of the leather, and dirt worked into the folds.
    diffuseColor.rgb *= 1.0 - 0.5 * fine * (1.0 - smoothstep(0.0, 0.9, abs(onto)));
    diffuseColor.rgb *= 1.0 + 0.5 * fine * min(0.0, sewnHeight(vSewn));
    if (sewn.x < 4.5) {
      float away = seamAway(sewn.w);
      diffuseColor.rgb *= 1.0 - 0.55 * fine * (1.0 - smoothstep(0.0, ${f(GLOVE.seam.width)}, away));
      // Neighbours shade each other's flanks.
      diffuseColor.rgb *= 1.0 - ${f(GLOVE.gap)} * (1.0 - smoothstep(0.0, 9.0, away));
    }
  }
`

/** Goes after the cloth's own normals. Same method as three's bump map. */
export const sewingNormal = /* glsl */ `
  if (sewn.x > 0.5) {
    vec2 rise = 0.001 * (vec2(sewnHeight(vSewn + dFdx(vSewn)), sewnHeight(vSewn + dFdy(vSewn))) - sewnHeight(vSewn));
    rise *= 1.0 - smoothstep(0.8, 2.0, length(fwidth(vCloth)));
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px);
    float det = dot(px, r1);
    vec3 tipped = abs(det) * normal - sign(det) * (rise.x * r1 + rise.y * r2);
    if (dot(tipped, tipped) > 0.0) normal = normalize(tipped);
  }
`

export const contactHead = /* glsl */ `
  uniform mat4 gunFromView;
  // How much of the sky over a point the box takes away.
  float besideBox(vec3 p, vec3 n, vec3 half3) {
    vec3 gap = clamp(p, -half3, half3) - p;
    float d = length(gap);
    // Pressed right into it, there is no telling which way it lies.
    float facing = d > 0.0005 ? 0.5 + 0.5 * dot(n, gap / d) : 1.0;
    return (1.0 - smoothstep(0.0, ${f(GLOVE.contact.reach)}, d)) * facing;
  }
  float besideGun(vec3 view, vec3 n) {
    vec3 p = (gunFromView * vec4(view, 1.0)).xyz;
    n = mat3(gunFromView) * n;
    float shade = besideBox(p - ${vec(slide.centre)}, n, ${vec(slide.half)});
    // Undo the rake of the grip.
    const mat3 upright = mat3(1.0, 0.0, 0.0, 0.0, RAKE_COS, -RAKE_SIN, 0.0, RAKE_SIN, RAKE_COS);
    shade = max(shade, besideBox(upright * (p - ${vec(grip.centre)}), upright * n, ${vec(grip.half)}));
    return 1.0 - ${f(GLOVE.contact.strength)} * shade;
  }
`

/** Takes the grip's rake, which weaponAnim.ts owns. */
export const contactFor = (rake: number) =>
  contactHead.replaceAll('RAKE_COS', f(Math.cos(rake))).replaceAll('RAKE_SIN', f(Math.sin(rake)))

/** Goes where three applies an occlusion map. */
export const contactShade = /* glsl */ `
  {
    float open = besideGun(-vViewPosition, normal);
    reflectedLight.directDiffuse *= open;
    reflectedLight.indirectDiffuse *= open;
    reflectedLight.directSpecular *= open;
    reflectedLight.indirectSpecular *= open;
  }
`
