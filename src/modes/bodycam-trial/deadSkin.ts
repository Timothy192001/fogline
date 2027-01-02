// What makes the trial's zombies look dead: a jaw that hangs open, and rot
// painted over their skin and clothes. Metres and radians in the bind pose, a
// T-pose with its feet at 0 facing +Z. No three import, so node can test it.
export const JAW = {
  hinge: { y: 1.655, z: 0.015 }, // just in front of the ear
  widest: 0.5,
  corner: 0.025, // from the middle of the mouth to either end of it
} as const

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Where the lips part, as v down the head's texture, by distance from the
 * middle. All of these heads share one layout, whatever their detail. */
const SEAM = [[0, 0.4035], [0.009, 0.40355], [0.0168, 0.40465], [0.025, 0.4065]] as const

function seam(x: number) {
  let i = 1
  while (i < SEAM.length - 1 && x > SEAM[i][0]) i++
  const [[a, from], [b, to]] = [SEAM[i - 1], SEAM[i]]
  return from + (to - from) * clamp((x - a) / (b - a))
}

/** Height of the closed lips, or null if this is not one of those heads. */
export function lipHeight(position: ArrayLike<number>, uv: ArrayLike<number>): number | null {
  for (let i = 0; i < uv.length / 2; i++) {
    if (Math.abs(position[i * 3]) < 0.001 && Math.abs(uv[i * 2] - 0.5) < 0.002
      && Math.abs(uv[i * 2 + 1] - SEAM[0][1]) < 0.0004) return position[i * 3 + 1]
  }
  return null
}

/** How far each point follows the jaw, 0 to 1. The lips touch when closed, so
 * only the texture tells the upper one from the lower. */
export function jawWeight(x: number, y: number, z: number, u: number, v: number, lip: number): number {
  const across = Math.abs(x)
  // Both lips meet half way at the corners, which rounds the open mouth.
  const corner = Math.min(1, across / JAW.corner) ** 2.5
  if (v > 0.6 && u < 0.2) {
    // Inside the mouth: tongue, teeth, then the linings behind the lips.
    if (v > 0.78 && v < 0.845 && u < 0.11) return 1
    if (y < lip - 0.0025 && u < 0.115) return u > 0.07 ? 1 - 0.5 * corner : 1
    if (u > 0.115 || (v > 0.731 && v < 0.8945)) return u < 0.065 ? 1 : 0
    return (u > 0.07 ? 1 : 0) * (1 - corner) + 0.5 * corner
  }
  if (v > 0.86 && u > 0.2 && u < 0.33) return 0 // eyes
  const below = v - seam(across)
  const cheek = smooth(below, -0.05, 0.05)
  const parted = below > 0 ? 1 : 0
  return (parted + (cheek - parted) * corner) * smooth(z, 0, 0.055) * smooth(y, 1.515, 1.572)
}

export interface Gape { open: number; phase: number }
export const makeGape = (phase = 0): Gape => ({ open: 0.3, phase })

/** Hangs slack, stretches wide for a charge, and snaps at anyone in reach.
 * `cry` is how open the mouth making its cry is, null between cries. Left out,
 * nothing can be heard, and a charge holds the scream it would have made. */
export function advanceGape(o: Gape, now: { alive: boolean; speed: number; distance: number; cry?: number | null }, dt: number): number {
  if (dt <= 0) return o.open
  const biting = now.alive && now.distance < 1.35
  o.phase += dt * (biting ? 10 : 1.9)
  const wave = Math.sin(o.phase)
  const want = now.cry ?? (!now.alive ? 0.62
    : biting ? 0.6 + 0.4 * wave
      : Math.max(0.36 + 0.1 * wave, (now.cry === null ? 0.5 + 0.08 * wave : 0.95) * smooth(now.speed, 1.3, 2.6)))
  const quick = now.cry != null ? 30 : now.alive ? 13 : 5
  o.open += (want - o.open) * (1 - Math.exp(-quick * dt))
  return o.open
}

export const jawVertexHead = /* glsl */ `
  attribute float jaw;
  uniform float gape;
  // Opening is a turn about the hinge, so the chin swings down and back.
  vec3 openJaw(vec3 p) {
    float a = jaw * gape * ${JAW.widest.toFixed(3)}, c = cos(a), s = sin(a);
    return vec3(p.x, p.y * c - p.z * s, p.z * c + p.y * s);
  }
  const vec3 HINGE = vec3(0.0, ${JAW.hinge.y.toFixed(3)}, ${JAW.hinge.z.toFixed(3)});
`

const helpers = /* glsl */ `
  varying vec3 vBind;
  uniform sampler2D rot;
  uniform vec2 variant;
  float rotLuma(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
  // Brown where it has dried thin, near black where it is thick and wet.
  vec3 gore(float depth) { return mix(vec3(0.03, 0.0032, 0.0018), vec3(0.011, 0.0008, 0.0006), depth); }
`

export const skinHead = /* glsl */ `
  ${helpers}
  uniform float lip;
  float sloughing(vec2 p) {
    return 0.6 * texture2D(rot, p * 2.3 + variant).r + 0.4 * texture2D(rot, p * 9.0 + variant).g;
  }
`

/** Each body sets albedo in diffuseColor, `wet` (0..1) and `relief`, a slope. */
export const skinBody = /* glsl */ `
  vec2 q = vMapUv;
  vec3 tone = diffuseColor.rgb;
  float wet = 0.0;
  vec2 relief = vec2(0.0);
  if (q.y > 0.86 && q.x > 0.2 && q.x < 0.33) {
    // Clouded over. The pupil is a smudge behind the milk.
    float r = length(q - vec2(0.2635, 0.932));
    float vessel = smoothstep(0.1, 0.0, abs(texture2D(rot, q * 7.0 + variant).r - 0.5));
    vec3 white = mix(vec3(0.19, 0.155, 0.095), vec3(0.12, 0.022, 0.012), 0.8 * vessel * smoothstep(0.02, 0.045, r));
    vec3 iris = mix(vec3(0.12, 0.13, 0.115), vec3(0.27, 0.28, 0.245), smoothstep(0.004, 0.012, r));
    tone = mix(iris, white, smoothstep(0.0165, 0.021, r));
    tone *= mix(1.0, 0.45, smoothstep(0.0135, 0.0175, r) * (1.0 - smoothstep(0.0185, 0.022, r)));
    wet = 0.9;
  } else if (q.y > 0.6 && q.x < 0.2) {
    // Teeth and tongue, fading to nothing down the throat.
    float stain = texture2D(rot, q * 5.0 + variant).g;
    float bright = smoothstep(0.05, 0.2, rotLuma(tone));
    tone = mix(tone * vec3(0.55, 0.2, 0.18), rotLuma(tone) * vec3(1.5, 1.15, 0.62), bright);
    tone = mix(tone, gore(0.6), smoothstep(0.46, 0.7, stain) * 0.7);
    tone *= smoothstep(0.07, 0.125, vBind.z);
    wet = 0.75;
  } else {
    float light = rotLuma(tone);
    float flesh = smoothstep(0.02, 0.075, light); // not the painted hair
    float blotch = texture2D(rot, q * 2.6 + variant).b, fine = texture2D(rot, q * 11.0).r;
    tone = mix(tone, light * vec3(0.98, 1.02, 0.86), 0.75 * flesh);
    // Blood settles in patches once nothing is moving it.
    tone *= mix(vec3(1.0), vec3(0.52, 0.4, 0.46), flesh * smoothstep(0.44, 0.68, blotch + 0.12 * (fine - 0.5)));
    float line = texture2D(rot, q * 3.7 + 0.31 + variant).g + 0.07 * texture2D(rot, q * 17.0).b;
    float vein = (1.0 - smoothstep(0.0, 0.012 + fwidth(line), abs(line - 0.53)))
      * smoothstep(0.4, 0.6, texture2D(rot, q * 2.1 + 0.7).r);
    tone *= mix(vec3(1.0), vec3(0.42, 0.42, 0.52), 0.75 * vein * flesh);

    float front = smoothstep(0.03, 0.07, vBind.z);
    vec2 eye = vec2(abs(vBind.x) - 0.031, vBind.y - 1.684) / vec2(0.027, 0.021);
    float socket = front * (1.0 - smoothstep(0.55, 1.45, length(eye) + 0.35 * (fine - 0.5)));
    tone *= mix(vec3(1.0), vec3(0.17, 0.1, 0.105), 0.92 * socket);
    vec2 hollow = vec2(abs(vBind.x) - 0.056, vBind.y - lip - 0.012) / vec2(0.02, 0.034);
    tone *= 1.0 - 0.6 * front * (1.0 - smoothstep(0.2, 1.3, length(hollow)));
    float grime = smoothstep(0.45, 0.8, texture2D(rot, q * 6.0 + 0.5).b);
    tone *= mix(vec3(1.0), vec3(0.45, 0.37, 0.28), 0.6 * grime);

    // Where the skin has come away. It keeps a raised, pale lip.
    float field = sloughing(q);
    float threshold = 0.63 + 0.3 * socket + 0.4 * (1.0 - flesh);
    float raw = smoothstep(threshold, threshold + 0.014, field);
    float edge = smoothstep(threshold - 0.035, threshold, field) * (1.0 - raw);
    float deep = smoothstep(0.0, 0.075, field - threshold + 0.05 * (fine - 0.5));
    // Dried and bruised for some way around it.
    tone *= mix(vec3(1.0), vec3(0.46, 0.27, 0.26), smoothstep(threshold - 0.11, threshold - 0.01, field));
    const float e = 0.0015;
    vec2 slope = vec2(sloughing(q + vec2(e, 0.0)), sloughing(q + vec2(0.0, e))) - field;
    relief = slope * (raw * 16.0 - edge * 22.0);
    tone = mix(tone * (1.0 + 0.35 * edge), mix(vec3(0.075, 0.012, 0.008), vec3(0.014, 0.003, 0.0025), deep), raw);
    wet = raw * mix(0.3, 0.8, fine);

    // It has been eating. Runs from the mouth, down the chin and throat.
    float below = lip - vBind.y;
    float run = texture2D(rot, vec2(vBind.x * 9.0, vBind.y * 0.9) + variant).r;
    float reach = length(vec2(vBind.x / 0.036, below / (below > 0.0 ? 0.034 : 0.017)));
    float feast = 1.25 - reach + 1.1 * (texture2D(rot, q * 6.5 + variant).g - 0.5);
    feast = max(feast, 2.4 * (run - 0.5) + 0.75 - abs(vBind.x) / 0.05 - 3.0 * below);
    feast = front * smoothstep(0.32, 0.5, feast) * smoothstep(-0.03, -0.012, below);
    tone = mix(tone, gore(fine), 0.94 * feast);
    wet = max(wet, feast * mix(0.35, 0.95, fine));
    relief *= 1.0 - 0.6 * feast;
  }
  diffuseColor.rgb = tone;
`

export const clothBody = /* glsl */ `
  vec2 q = vMapUv;
  vec3 tone = diffuseColor.rgb;
  float wet = 0.0;
  vec2 relief = vec2(0.0);
  {
    float coarse = texture2D(rot, q * 3.1 + variant).r, fine = texture2D(rot, q * 13.0 + variant).g;
    float light = rotLuma(tone), out_ = abs(vBind.x);
    // The painted stains are soft discs. Take them up, and put them back torn.
    float painted = smoothstep(0.85, 1.7, tone.r / (tone.g + tone.b + 0.0008));
    tone = mix(tone, light * vec3(2.1, 1.95, 1.65), painted);
    float stain = smoothstep(0.56, 0.7, painted * 0.85 + 1.5 * (coarse - 0.5) + 0.7 * (fine - 0.5));

    // Wrists and hands, out at the ends of the bind pose.
    float hand = smoothstep(0.49, 0.53, out_);
    tone = mix(tone, rotLuma(tone) * vec3(0.82, 0.84, 0.7), hand);
    stain = max(stain, smoothstep(0.42, 0.54, 0.75 * smoothstep(0.47, 0.67, out_) + 0.8 * (coarse - 0.38) + 0.35 * (fine - 0.5)));

    // What ran off the chin.
    float down = 1.5 - vBind.y;
    float run = texture2D(rot, vec2(vBind.x * 3.4, vBind.y * 0.42) + variant).b;
    float bib = 0.95 - down * 1.9 - out_ * 5.2 + 1.5 * (run - 0.5) + 0.5 * (fine - 0.5);
    stain = max(stain, smoothstep(0.02, 0.07, vBind.z) * smoothstep(0.28, 0.42, bib));

    float dirt = smoothstep(0.4, 0.8, texture2D(rot, q * 5.0 + 0.4).b + 0.45 * smoothstep(0.6, 0.0, vBind.y));
    tone *= mix(vec3(1.0), vec3(0.4, 0.33, 0.25), 0.7 * dirt);
    float depth = smoothstep(0.35, 0.7, 0.5 * coarse + 0.5 * fine);
    tone = mix(tone, gore(depth), 0.9 * stain);
    wet = stain * mix(0.15, 0.6, depth);
  }
  diffuseColor.rgb = tone;
`
export const clothHead = helpers
