// What the water on the floor reflects. Metres, Y up, the floor at y = 0.
// No three import, so node can test it.

export const PUDDLES = {
  /** Seconds a ring from a footstep lasts, and how fast it spreads (m/s). */
  life: 1.5,
  spread: 0.55,
  /** Rings alive at once. The oldest gives way. */
  rings: 6,
  /** Metres between footfalls of anything that isn't the player. */
  step: 0.7,
} as const

export const WATER_PATCH = { scale: 0.13, offset: 0.41, edge: 0.57, deep: 0.68 } as const

const TORSO_RADIUS = 0.16
export interface WaterMap { data: Uint8Array; width: number }

/** Average the water displaced by a torso over a 32 cm disc. Sample at
 * texel centres of the floor's repeating blue channel. The fine grain of
 * the waterline averages out across the patch. Only run on first contact. */
export function displacedWater({ data, width }: WaterMap, x: number, z: number) {
  const { scale, offset, edge, deep } = WATER_PATCH
  const u = (x * scale + offset) * width - 0.5
  const v = (z * scale + offset) * width - 0.5
  const radius = TORSO_RADIUS * scale * width
  const wrap = (i: number) => (i % width + width) % width
  let wet = 0, count = 0
  for (let j = Math.ceil(v - radius); j <= v + radius; j++) {
    for (let i = Math.ceil(u - radius); i <= u + radius; i++) {
      if ((i - u) ** 2 + (j - v) ** 2 > radius ** 2) continue
      const depth = data[4 * (wrap(j) * width + wrap(i)) + 2] / 255
      const t = Math.min(1, Math.max(0, (depth - edge) / (deep - edge)))
      wet += t * t * (3 - 2 * t)
      count++
    }
  }
  return count ? wet / count : 0
}

/** Height of the mirror image as a fraction of the picture. 0 turns it off.
 * Auto includes phones, so only an explicit high gets the sharper one. */
export function mirrorScale(quality: string): number {
  return quality === 'low' ? 0 : quality === 'high' ? 1 / 2 : 1 / 3
}

type Matrix = ArrayLike<number>

/** Reflect a camera's column-major world matrix in the floor. Flipping its own
 * Y as well keeps it a plain rotation, so front faces stay front faces. The
 * image then comes out upside down: a floor point at (u, v) in the picture has
 * its reflection at (u, 1 - v). */
export function mirrorPose(world: Matrix): number[] {
  return Array.from({ length: 16 }, (_, i) => {
    const row = i % 4 === 1 ? -1 : 1, column = i >> 2 === 1 ? -1 : 1
    return world[i] * row * column
  })
}

/** Move the near plane of a projection onto the floor (Lengyel's oblique
 * frustum), so nothing under it gets in. `world` is the mirrored camera's
 * matrix. Returns null if that camera isn't below the floor. */
export function clipAtFloor(projection: Matrix, world: Matrix, lift = 0.004): number[] | null {
  if (world[13] >= -lift) return null
  // World-space up, and the camera's depth under the plane, as it sees them.
  const x = world[1], y = world[5], z = world[9], w = world[13] - lift
  const p = Array.from(projection)
  const qx = (Math.sign(x) + p[8]) / p[0], qy = (Math.sign(y) + p[9]) / p[5]
  const scale = 2 / (x * qx + y * qy - z + w * (1 + p[10]) / p[14])
  p[2] = x * scale
  p[6] = y * scale
  p[10] = z * scale + 1
  p[14] = w * scale
  return p
}

/** x, z, age and strength of each ring, packed for the shader. */
export class Rings {
  readonly data = new Float32Array(PUDDLES.rings * 4)
  private next = 0

  add(x: number, z: number, strength: number, radius = 0) {
    this.data.set([x, z, radius / PUDDLES.spread, strength], this.next * 4)
    this.next = (this.next + 1) % PUDDLES.rings
  }

  /** The wave starts at the edge of the body, already clear of the torso. */
  land(water: WaterMap, x: number, z: number) {
    const wet = displacedWater(water, x, z)
    if (wet > 0.05) this.add(x, z, 0.8 * wet, TORSO_RADIUS)
  }

  advance(dt: number) {
    const { data } = this
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue
      data[i + 2] += dt
      if (data[i + 2] >= PUDDLES.life) data[i + 3] = 0
    }
  }
}

/** Counts footfalls from distance covered. A jump is a respawn, not a step. */
export class Pacer {
  private x = NaN
  private z = NaN
  private walked = 0
  foot = 1

  /** True on the frame a foot lands. */
  move(x: number, z: number): boolean {
    const far = Math.hypot(x - this.x, z - this.z)
    this.x = x
    this.z = z
    if (!(far < 1)) {
      this.walked = 0
      return false
    }
    this.walked += far
    if (this.walked < PUDDLES.step) return false
    this.walked %= PUDDLES.step
    this.foot = -this.foot
    return true
  }
}

/** Declared by the floor's fragment shader. `mirrorLevel` is 0 until there is
 * an image to show, which is also how it stays when the module is off. */
export const mirrorPars = /* glsl */ `
  varying vec3 vMirror;
  uniform sampler2D mirror;
  uniform float mirrorLevel;
  uniform vec4 rings[${PUDDLES.rings}];
  // Slope of the water where feet have just landed.
  vec2 ringSlope(vec2 p) {
    vec2 slope = vec2(0.0);
    for (int i = 0; i < ${PUDDLES.rings}; i++) {
      vec4 ring = rings[i];
      if (ring.w <= 0.0) continue;
      vec2 d = p - ring.xy;
      float r = length(d), wave = r - ${PUDDLES.spread.toFixed(2)} * ring.z;
      float fade = 1.0 - ring.z / ${PUDDLES.life.toFixed(2)};
      slope += d / max(r, 0.01) * ring.w * fade * fade * sin(wave * 75.0) * exp(-wave * wave * 160.0);
    }
    return slope;
  }
`

/** After the tile sets `relief` and `water`. */
export const mirrorRipple = /* glsl */ `
  if (mirrorLevel > 0.0 && water > 0.0) relief += water * ringSlope(p);
`

/** After the normal is known. A puddle underfoot is black glass and one down
 * the hall is a mirror. The curve rises sooner than clean water's: under a
 * flashlight the true one is lost against the lit tile. Glazed tile that has
 * kept its shine returns a little too, smeared towards the viewer. */
export const mirrorSurface = /* glsl */ `
  if (mirrorLevel > 0.0) {
    vec2 at = vMirror.xy / vMirror.z * 0.5 + 0.5;
    vec2 tilt = (normal - normalize(vNormal)).xy;
    at = vec2(at.x + tilt.x * 0.12, 1.0 - at.y + tilt.y * 0.3);
    float facing = clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 3.0);
    float glazed = (1.0 - dirt) * (1.0 - max(joint, crack)) * (1.0 - water);
    vec3 seen = vec3(0.0);
    if (water > 0.01) seen += water * textureLod(mirror, at, 1.5 * (1.0 - water)).rgb;
    if (glazed > 0.01) {
      vec3 smear = vec3(0.0);
      for (int i = -2; i <= 2; i++) smear += textureLod(mirror, at + vec2(0.0, 0.022 * float(i)), 3.0).rgb;
      seen += 0.35 * glazed * 0.2 * smear;
    }
    diffuseColor.rgb *= 1.0 - 0.6 * water * mirrorLevel; // murk
    totalEmissiveRadiance += mirrorLevel * fresnel * seen;
  }
`
