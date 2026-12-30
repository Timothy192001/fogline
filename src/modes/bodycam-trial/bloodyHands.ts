// Blood thrown back over the wearer's gloves, sleeves and pistol by rounds
// that go in at arm's length. Metres and seconds, but the drops themselves are
// measured in millimetres on the cloth. No three import, so node can test it.
import type { Part } from './zombieBrain.ts'

export const BLOODY = {
  /** From the lens. The muzzle is already half a metre nearer the wound. */
  full: 0.95,
  reach: 2.1,
  /** Share of the spots still clean that one hit at full range fills. */
  part: { head: 0.42, torso: 0.26, limb: 0.13 } as Record<Part, number>,
  most: 0.8, // of all the spots there are. Never a solid coat.
  flight: 0.05, // seconds for most of a spray to arrive
  dries: 22, // seconds for most of it to turn brown
  /** Millimetres up the sleeve over which the spray thins out. */
  sleeve: 150,
} as const

/** What one hit leaves on hands that are clean, 0 to 1. */
export function backsplash(part: Part, distance: number, gore: number): number {
  const t = Math.min(1, Math.max(0, (BLOODY.reach - distance) / (BLOODY.reach - BLOODY.full)))
  return BLOODY.part[part] * t * t * (3 - 2 * t) * gore
}

/** Every spot on the hands has a rank from 0 to 1 and fills when `shown`
 * passes it. So a new hit only ever adds drops, the old ones stay where they
 * are, and the first to land are the first to dry. */
export class Stains {
  shown = 0
  dried = 0
  private landed = 0

  add(splash: number) {
    this.landed += (BLOODY.most - this.landed) * Math.min(1, Math.max(0, splash))
  }

  update(dt: number) {
    if (dt <= 0) return
    this.shown += (this.landed - this.shown) * (1 - Math.exp(-dt / BLOODY.flight))
    this.dried += (this.shown - this.dried) * (1 - Math.exp(-dt / BLOODY.dries))
  }
}

/** `handSeed` is 0 on anything that stays clean, like a fresh magazine. */
export const stainVertexHead = /* glsl */ `
  attribute float handSeed;
  varying vec3 vStainAt;
  varying float vStainSeed, vStainShare;
`
/** Fixed to the cloth and the steel, so nothing swims as the hands move. */
export const stainVertex = /* glsl */ `
  vStainSeed = handSeed;
  vStainShare = step(0.5, handSeed);
  #ifdef USE_CLOTH_GRAIN
    vStainAt = grain;
    vStainShare *= exp(-max(grain.z, 0.0) / ${BLOODY.sleeve.toFixed(1)});
  #else
    vStainAt = position * 1000.0;
  #endif
`

export const stainHead = /* glsl */ `
  uniform float stainShown, stainDried;
  varying vec3 vStainAt;
  varying float vStainSeed, vStainShare;
  float stainDepth = 0.0, stainFresh = 0.0;

  vec4 stainHash(vec3 p) {
    vec4 q = fract(p.xyzx * vec4(0.1031, 0.1030, 0.0973, 0.1099));
    q += dot(q, q.wzxy + 33.33);
    return fract((q.xxyz + q.yzzw) * q.zywx);
  }
  // At most one drop to a cell and never over its edge, so no neighbours to read.
  void stainDrops(vec3 p, float cell, float share, float pixel) {
    vec3 q = p / cell;
    vec3 id = floor(q) + 19.0 * floor(vStainSeed + 0.5);
    vec4 a = stainHash(id);
    float rank = a.w / max(share, 0.001);
    if (rank >= stainShown) return;
    vec4 b = stainHash(id + 71.7);
    float radius = 0.24 + 0.24 * b.x * b.x;
    vec3 off = fract(q) - 0.5 - (a.xyz - 0.5) * (1.0 - 2.0 * radius);
    // Cloth draws it out into a soft edge. It stands proud on steel.
    #ifdef STAIN_SOAKS
      float soft = 0.55 * radius;
    #else
      float soft = 0.2 * radius;
    #endif
    float drop = 1.0 - smoothstep(radius - max(soft, pixel / cell), radius, length(off));
    if (drop <= stainDepth) return;
    stainDepth = drop;
    stainFresh = smoothstep(stainDried - 0.02, stainDried + 0.06, rank);
  }
`

/** Goes after the surface has its own colour. */
export const stainColour = /* glsl */ `
  if (stainShown > 0.001 && vStainShare > 0.02) {
    float pixel = length(fwidth(vStainAt));
    // Drawn out a little the way it was thrown, back along the arms.
    vec3 p = vStainAt * vec3(1.0, 1.0, 0.78);
    // It lands in patches, thick in one place and barely there in the next.
    vec3 s = sin(p.yzx * 0.071 + 2.4 * vStainSeed + 1.3 * sin(p.zxy * 0.053));
    float share = vStainShare * (0.4 + 2.1 * smoothstep(-0.9, 1.3, s.x + s.y * s.z));
    vec3 ragged = sin(p.yzx * 0.61 + vStainSeed) + 0.5 * sin(p.zxy * 1.7);
    stainDrops(p + 1.4 * ragged, 15.0, 0.75 * share, pixel);
    stainDrops(p + 0.5 * ragged + 5.3, 6.5, share, pixel);
    stainDrops(p + 11.9, 3.2, 1.2 * share, pixel);
    // Thin at the rim and nearly black where it is thick.
    vec3 fresh = mix(vec3(0.085, 0.006, 0.005), vec3(0.05, 0.0022, 0.002), stainDepth);
    vec3 blood = mix(vec3(0.024, 0.0085, 0.0055), fresh, stainFresh);
    diffuseColor.rgb = mix(diffuseColor.rgb, blood, 0.94 * stainDepth);
  }
`
/** Goes once roughness and metalness are known. */
export const stainGloss = /* glsl */ `
  roughnessFactor = mix(roughnessFactor, mix(0.7, 0.22, stainFresh), stainDepth);
  metalnessFactor *= 1.0 - stainDepth;
`
