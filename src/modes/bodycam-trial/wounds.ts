// Bullet wounds that stay on a zombie. Each is kept in the model's bind pose,
// so it moves with the skin through every step, stagger and fall. Metres and
// seconds. No three import, so node can test it.

/** Two for each round it can take, and a few over. The shader loops over them. */
export const MOST = 12

export const WOUND = {
  soakTime: 1.1, // seconds for the cloth around it to darken
  runTime: 2.4, // seconds for the runs to reach full length
} as const

export type Vec = readonly [number, number, number]

/** One mesh in its bind pose, with the bone that moves each vertex most. */
export interface Hide { points: Float32Array; index: ArrayLike<number>; bone: ArrayLike<number> }
/** The shot, seen from one bone's bind pose. `way` is a unit vector. */
export interface Ray { from: Vec; way: Vec }
/** `out` points out of the skin. */
export interface Mark { at: Vec; out: Vec; bone: number; distance: number }
/** `miss` is 0 for a hit, and greater the further from the skin it passed. */
export interface Track { entry: Mark; exit: Mark | null; miss: number }

/** Where a round goes in and comes out. The mesh stays in its bind pose and
 * every triangle is tried against the ray as its own bone sees it, which costs
 * one pass and no skinning. The game's hitboxes are a little wider than the
 * body, so a round that clips one but not the skin marks the nearest part.
 * `beyond` leaves out everything up to that distance, to pick the round up again
 * behind an arm it has already been through. There it marks skin or nothing. */
export function trace(hide: Hide, rays: readonly (Ray | null)[], beyond = 0): Track | null {
  const { points: p, index, bone } = hide
  let entry: Mark | null = null
  const out: Mark[] = []
  for (let i = 0; i + 2 < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3
    const ray = rays[bone[index[i]]]
    if (!ray) continue
    const [ox, oy, oz] = ray.from, [dx, dy, dz] = ray.way
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const facing = dx * nx + dy * ny + dz * nz
    if (Math.abs(facing) < 1e-12) continue
    const t = ((p[a] - ox) * nx + (p[a + 1] - oy) * ny + (p[a + 2] - oz) * nz) / facing
    if (t <= beyond) continue
    // Barycentric, from the point's offset to the first corner.
    const qx = ox + dx * t - p[a], qy = oy + dy * t - p[a + 1], qz = oz + dz * t - p[a + 2]
    const nn = nx * nx + ny * ny + nz * nz
    const s = ((qy * vz - qz * vy) * nx + (qz * vx - qx * vz) * ny + (qx * vy - qy * vx) * nz) / nn
    const r = ((uy * qz - uz * qy) * nx + (uz * qx - ux * qz) * ny + (ux * qy - uy * qx) * nz) / nn
    if (s < 0 || r < 0 || s + r > 1) continue
    const n = Math.sqrt(nn)
    const mark: Mark = {
      at: [ox + dx * t, oy + dy * t, oz + dz * t], out: [nx / n, ny / n, nz / n], bone: bone[index[i]], distance: t,
    }
    if (facing > 0) out.push(mark)
    else if (!entry || t < entry.distance) entry = mark
  }
  if (!entry) return beyond > 0 ? null : graze(hide, rays)
  // The first way out behind the hole. Anything nearer is a fold of cloth.
  let exit: Mark | null = null
  for (const o of out) {
    const depth = o.distance - entry.distance
    if (depth > 0.02 && depth < 0.45 && (!exit || o.distance < exit.distance)) exit = o
  }
  return { entry, exit, miss: 0 }
}

function graze({ points: p, bone }: Hide, rays: readonly (Ray | null)[]): Track | null {
  let entry: Mark | null = null, best = Infinity
  for (let i = 0; i < bone.length; i++) {
    const ray = rays[bone[i]]
    if (!ray) continue
    const at: Vec = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], { from, way } = ray
    const x = at[0] - from[0], y = at[1] - from[1], z = at[2] - from[2]
    const distance = x * way[0] + y * way[1] + z * way[2]
    // Between two that are about as close, the one facing the gun.
    const rank = Math.hypot(x - distance * way[0], y - distance * way[1], z - distance * way[2]) + 0.05 * distance
    if (distance <= 0 || rank >= best) continue
    best = rank
    entry = { at, out: [-way[0], -way[1], -way[2]], bone: bone[i], distance }
  }
  return entry && { entry, exit: null, miss: best }
}

/** One wound as the shader reads it, and what it is growing towards. */
export interface Wound {
  at: Vec
  out: Vec
  /** Which way was down along the skin when it was made: the way it bleeds. */
  down: Vec
  hole: number
  soak: number
  run: number
  age: number
}

/** A small neat hole in front, a torn one behind. `gore` is 0 to 1. */
export function wound({ at, out }: Mark, down: Vec, leaving: boolean, gore: number, random: () => number): Wound {
  const size = 0.85 + 0.3 * random()
  // Blood clings. Where the skin faces the floor it has nowhere to run.
  const lean = down[0] * out[0] + down[1] * out[1] + down[2] * out[2]
  const slope: Vec = [down[0] - lean * out[0], down[1] - lean * out[1], down[2] - lean * out[2]]
  return {
    at, out, down: slope, age: 0,
    hole: size * (leaving ? 0.017 : 0.0085),
    soak: size * (leaving ? 0.078 : 0.05) * (0.55 + 0.45 * gore),
    run: (leaving ? 0.12 : 0.17) * (0.7 + 0.6 * random()) * gore,
  }
}

export class Wounds {
  readonly list: Wound[] = []
  /** Packed for the shader: centre and stain radius, run and hole radius, normal. */
  readonly at = new Float32Array(MOST * 4)
  readonly run = new Float32Array(MOST * 4)
  readonly out = new Float32Array(MOST * 3)
  private next = 0
  private flowing = true

  add(w: Wound) {
    this.list[this.next] = w
    this.next = (this.next + 1) % MOST
    this.pack(w)
  }

  /** Cloth goes on soaking after a death. Runs stop: down is somewhere else now. */
  update(dt: number, alive: boolean) {
    if (!alive && this.flowing) {
      for (const w of this.list) w.run *= grown(w.age, WOUND.runTime)
    }
    this.flowing = alive
    for (const w of this.list) {
      if (w.age > WOUND.runTime) continue
      w.age += dt
      this.pack(w)
    }
  }

  /** A new body in the same skin. */
  clear() {
    this.list.length = this.next = 0
    this.flowing = true
  }

  private pack(w: Wound) {
    const i = this.list.indexOf(w) * 4
    const length = w.run * (this.flowing ? grown(w.age, WOUND.runTime) : 1)
    this.at.set([...w.at, w.soak * (0.35 + 0.65 * grown(w.age, WOUND.soakTime))], i)
    this.run.set([w.down[0] * length, w.down[1] * length, w.down[2] * length, w.hole], i)
    this.out.set(w.out, i / 4 * 3)
  }
}

/** Fast at first, then creeping. Exactly 1 once the time is up. */
export function grown(age: number, time: number): number {
  return 1 - (1 - Math.min(1, Math.max(0, age / time))) ** 3
}

export const woundVertexHead = /* glsl */ `
  varying vec3 vWound;
`
export const woundVertex = /* glsl */ `
  vWound = (bindMatrix * vec4(position, 1.0)).xyz;
`

export const woundHead = /* glsl */ `
  varying vec3 vWound;
  uniform int woundCount;
  uniform vec4 woundAt[${MOST}];
  uniform vec4 woundRun[${MOST}];
  uniform vec3 woundOut[${MOST}];
  float woundHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float woundNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 o = vec2(0.0, 1.0);
    i += 211.0; // keep the hash clear of zero and of negative cells
    return mix(
      mix(mix(woundHash(i), woundHash(i + o.yxx), f.x), mix(woundHash(i + o.xyx), woundHash(i + o.yyx), f.x), f.y),
      mix(mix(woundHash(i + o.xxy), woundHash(i + o.yxy), f.x), mix(woundHash(i + o.xyy), woundHash(i + o.yyy), f.x), f.y),
      f.z);
  }
`

/** Goes in after every other change to diffuseColor. Leaves `woundWet` (0..1)
 * and `woundRise`, a height in metres. */
export const woundBody = /* glsl */ `
  float woundWet = 0.0, woundRise = 0.0;
  if (woundCount > 0) {
    float coarse = woundNoise(vWound * 62.0), fine = woundNoise(vWound * 260.0);
    float stain = 0.0, thick = 0.0, torn = 0.0, pit = 0.0;
    for (int i = 0; i < ${MOST}; i++) {
      if (i >= woundCount) break;
      vec4 at = woundAt[i], run = woundRun[i];
      vec3 d = vWound - at.xyz;
      float r = length(d), fall = length(run.xyz);
      if (r > at.w * 1.3 + fall) continue;
      // Soaked in, with an edge that follows the weave.
      float soak = 1.0 - smoothstep(0.62, 0.8, r / at.w + 0.75 * (coarse - 0.5) + 0.2 * (fine - 0.5));
      // Runs wander a little and thin out as they go.
      if (fall > 0.004) {
        float along = clamp(dot(d, run.xyz) / fall, 0.0, fall);
        vec3 aside = d - run.xyz * (along / fall);
        // The body curves away under a straight line. Follow it round.
        aside -= woundOut[i] * dot(aside, woundOut[i]) * 0.8;
        float wide = mix(0.013, 0.0035, along / fall) * (0.45 + 1.1 * woundNoise(vWound * vec3(95.0, 24.0, 95.0)));
        soak = max(soak, 1.0 - smoothstep(wide * 0.75, wide, length(aside)));
      }
      float edge = r + run.w * 0.9 * (fine - 0.5);
      float deep = 1.0 - smoothstep(run.w * 0.55, run.w * 0.8, edge);
      float flesh = 1.0 - smoothstep(run.w * 1.25, run.w * 1.6, edge);
      stain = max(stain, soak);
      thick = max(thick, 1.0 - smoothstep(0.1, 0.75, r / at.w + 0.3 * (coarse - 0.5)));
      torn = max(torn, flesh);
      pit = max(pit, deep);
    }
    // Thin blood is red. Soaked through, it is close to black.
    vec3 blood = mix(vec3(0.058, 0.0042, 0.003), vec3(0.016, 0.0012, 0.001), thick);
    diffuseColor.rgb = mix(diffuseColor.rgb, blood, 0.93 * stain);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.012, 0.008) * (0.5 + fine), torn);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.0025, 0.0006, 0.0005), pit);
    woundWet = max(stain * mix(0.45, 0.85, thick), torn) * (1.0 - 0.8 * pit);
    woundRise = 0.0022 * torn * (0.6 + 0.8 * fine) - 0.006 * pit;
  }
`

/** Tilts the normal by the slope of `woundRise`, whatever the mesh's UVs do. */
export const woundNormal = /* glsl */ `
  {
    vec3 across = dFdx(-vViewPosition), up = dFdy(-vViewPosition);
    float slopeX = dFdx(woundRise), slopeY = dFdy(woundRise);
    if (woundWet > 0.0) {
      vec3 r1 = cross(up, normal), r2 = cross(normal, across);
      float area = dot(across, r1);
      vec3 tilt = sign(area) * (slopeX * r1 + slopeY * r2);
      normal = normalize(max(abs(area), 1e-9) * normal - tilt);
    }
  }
`
