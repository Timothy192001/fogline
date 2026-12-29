// What the pistol, gloves and sleeves are made of, and how the hall lights
// them. Millimetres in the part's own space. No three import, so node can test it.
export interface Finish {
  /** 0 is a mirror, 1 is chalk. */
  rough: number
  /** Light returned head-on. Bare metal is far above anything else. */
  sheen: number
  /** Slope of the surface relief at each size: 22, 6 and 1.4 mm lumps. */
  relief: readonly [broad: number, mid: number, fine: number]
}

export const FINISHES = {
  steel: { rough: 0.36, sheen: 0.24, relief: [0.03, 0.015, 0.05] }, // worn black oxide
  polymer: { rough: 0.6, sheen: 0.045, relief: [0, 0.03, 0.42] }, // moulded stipple
  knit: { rough: 0.88, sheen: 0.03, relief: [0.2, 0.26, 0.3] }, // glove, bunched over the joints
  rubber: { rough: 0.5, sheen: 0.045, relief: [0.1, 0.2, 0.12] }, // knuckle and grip pads
  cloth: { rough: 0.95, sheen: 0.025, relief: [0.6, 0.25, 0.2] }, // jacket sleeve
  paint: { rough: 0.55, sheen: 0.04, relief: [0, 0, 0] }, // sight dots
} as const satisfies Record<string, Finish>

export type FinishName = keyof typeof FINISHES
const names = Object.keys(FINISHES) as FinishName[]
export const finishIndex = (name: FinishName): number => names.indexOf(name)

/** Threads per finish that has them, as millimetres between ridges. */
export const WEAVE = { knit: 3.4, cloth: 4.6 } as const

/** Fades detail out before it is finer than the pixels that must carry it,
 * or it would crawl as the hands sway. 1 is full strength. */
export function detail(pixel: number, period: number): number {
  const t = Math.min(1, Math.max(0, (pixel / period - 0.22) / 0.33))
  return 1 - t * t * (3 - 2 * t)
}

/** The gun is drawn a third of its true distance from the lens, so lamps on
 * the body (and the room's own muzzle light) sit at false ranges from it. Only
 * lamps on the walls, never this near, are allowed to light it directly. */
export const LAMP_NEAR = [0.6, 0.72] as const

const f = (n: number) => n.toFixed(4)
const table = (type: string, name: string, row: (finish: Finish) => string) =>
  `const ${type} ${name}[${names.length}] = ${type}[${names.length}](${names.map(n => row(FINISHES[n])).join(', ')});`

export const pistolVertex = /* glsl */ `
  attribute vec4 grain;
  varying vec4 vGrain;
  varying vec3 tint, n, facet, view;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    vGrain = grain;
    tint = color;
    facet = normal;
    n = normalMatrix * normal;
    view = p.xyz;
    gl_Position = projectionMatrix * p;
  }
`

export const pistolFragment = /* glsl */ `
  uniform float pulse;
  uniform vec3 muzzle;
  uniform mat3 normalMatrix;
  varying vec4 vGrain;
  varying vec3 tint, n, facet, view;

  #if NUM_POINT_LIGHTS > 0
    struct PointLight { vec3 position; vec3 color; float distance; float decay; };
    uniform PointLight pointLights[NUM_POINT_LIGHTS];
  #endif

  ${table('float', 'ROUGH', o => f(o.rough))}
  ${table('float', 'SHEEN', o => f(o.sheen))}
  ${table('vec3', 'RELIEF', o => `vec3(${o.relief.map(f).join(', ')})`)}

  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  // Value noise in x and its slope in yzw, so relief costs no extra samples.
  vec4 noised(vec3 x) {
    vec3 i = floor(x), w = x - i;
    vec3 u = w * w * (3.0 - 2.0 * w), du = 6.0 * w * (1.0 - w);
    float a = hash(i), b = hash(i + vec3(1, 0, 0)), c = hash(i + vec3(0, 1, 0)), d = hash(i + vec3(1, 1, 0));
    float e = hash(i + vec3(0, 0, 1)), g = hash(i + vec3(1, 0, 1)), h = hash(i + vec3(0, 1, 1)), k = hash(i + vec3(1, 1, 1));
    float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g;
    float k7 = -a + b + c - d + e - g - h + k;
    return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * (vec3(k1, k2, k3) + k4 * vec3(u.y, u.x, 0.0) + k5 * vec3(0.0, u.z, u.y) + k6 * vec3(u.z, 0.0, u.x) + k7 * u.yzx * u.zxy));
  }
  // Same curve as detail() in pistolSurface.ts.
  float detail(float pixel, float period) { return 1.0 - smoothstep(0.22, 0.55, pixel / period); }

  void main() {
    int kind = int(vGrain.w + 0.5);
    vec3 p = vGrain.xyz;
    float pixel = length(fwidth(p));
    bool metal = kind == ${finishIndex('steel')};
    bool knit = kind == ${finishIndex('knit')}, cloth = kind == ${finishIndex('cloth')};

    vec4 broad = noised(p * 0.045);
    vec4 mid = noised(p * 0.16 + 7.0);
    // Machining marks run the length of the slide. Everything else is even.
    vec4 fine = noised(p * (metal ? vec3(0.9, 0.9, 0.05) : vec3(0.7)) + 19.0);
    float close = detail(pixel, 1.4);
    vec3 relief = RELIEF[kind];
    vec3 slope = relief.x * broad.yzw + relief.y * mid.yzw + relief.z * close * fine.yzw;
    float rough = ROUGH[kind], sheen = SHEEN[kind];
    vec3 base = tint * (0.84 + 0.32 * broad.x);

    if (metal) {
      // The finish rubs off the corners first, in patches, down to grey steel.
      vec3 a = abs(normalize(facet));
      float corner = 1.0 - max(a.x, max(a.y, a.z));
      float worn = smoothstep(0.1, 0.34, corner + 0.3 * (mid.x - 0.55) + 0.14 * (fine.x - 0.5) * close);
      base = mix(base, vec3(0.2, 0.195, 0.185), 0.7 * worn);
      sheen = mix(sheen, 0.5, 0.7 * worn);
      rough += 0.24 * (mid.x - 0.5) - 0.06 * worn; // greasy prints
    } else if (knit || cloth) {
      vec3 a = abs(facet);
      vec2 q = a.x > a.y && a.x > a.z ? p.yz : a.y > a.z ? p.xz : p.xy;
      float period = knit ? ${f(WEAVE.knit)} : ${f(WEAVE.cloth)};
      q = cloth ? vec2(q.x + q.y, q.x - q.y) : q; // twill runs on the bias
      vec2 t = sin(q * 6.2832 / period);
      float thread = detail(pixel, period) * t.x * t.y;
      // Narrow, dark valleys where the material folds.
      float fold = 1.0 - smoothstep(0.0, 0.2, abs(mid.x - 0.5 + 0.35 * (broad.x - 0.5)));
      base *= (1.0 + 0.42 * thread) * (1.0 - 0.3 * fold);
      // Dust and old plaster on the raised parts.
      base += vec3(0.007, 0.006, 0.0045) * smoothstep(0.55, 0.9, broad.x) * (0.5 + 0.5 * mid.x);
    } else {
      base *= 0.8 + 0.4 * fine.x * close;
    }

    // Undo the model scale in the normal matrix, or the slope is lost in it.
    vec3 N = normalize(normalize(n) - normalMatrix * slope / length(normalMatrix[0]) * 0.55);
    vec3 V = normalize(-view);
    N = dot(N, V) < 0.02 ? normalize(N + V * (0.02 - dot(N, V))) : N;
    float gloss = exp2(9.0 * (1.0 - clamp(rough, 0.2, 1.0)) + 1.0);
    float fresnel = sheen + (1.0 - sheen) * pow(1.0 - max(dot(N, V), 0.0), 5.0) * (1.0 - rough);

    // Light the torch throws back off the hall: mostly from ahead and above,
    // hardly any from the floor, which is dark.
    const vec3 cool = vec3(0.84, 0.93, 1.0);
    vec3 key = normalize(vec3(-0.65, 0.8, -0.45));
    vec3 c = cool * base * (0.1 + 0.36 * smoothstep(-0.7, 1.0, N.y) + 1.9 * max(dot(N, key), 0.0));
    c += cool * fresnel * 0.055 * (gloss + 8.0) / 24.0 * pow(max(dot(N, normalize(key + V)), 0.0), gloss);
    vec3 R = reflect(-V, N);
    float ahead = smoothstep(rough * 0.5 - 0.2, 1.05, dot(R, vec3(0.0, 0.2, -0.98)));
    c += cool * fresnel * 0.2 * ahead * ahead;

    #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        vec3 to = pointLights[i].position - view;
        float d = length(to);
        vec3 L = to / max(d, 0.001);
        float reach = clamp(1.0 - pow(d / max(pointLights[i].distance, 0.001), 4.0), 0.0, 1.0);
        vec3 lamp = pointLights[i].color * reach * reach / max(d * d, 0.01) * smoothstep(${LAMP_NEAR.map(f).join(', ')}, d);
        float lit = max(dot(N, L), 0.0);
        c += lamp * lit * (base * 3.6 + fresnel * 0.5 * (gloss + 8.0) / 24.0 * pow(max(dot(N, normalize(L + V)), 0.0), gloss));
      }
    #endif

    // The flash is out past the muzzle, so it rakes back along the slide and
    // over the knuckles, and leaves whatever faces the lens in shade.
    vec3 blast = muzzle - view;
    float range = length(blast) / 0.06;
    float facing = max(dot(N, blast / max(length(blast), 0.0001)) * 0.8 + 0.2, 0.0);
    float edge = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    c += vec3(1.0, 0.52, 0.18) * pulse / (0.35 + range * range) * (facing * (base * 18.0 + fresnel * 1.2) + 0.5 * edge);

    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
