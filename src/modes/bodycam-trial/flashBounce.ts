import { HALL } from './asylum.ts'

// Approximate the lit plaster above the pistol as one diffuse disc.
// Its radius also softens the return at short distances.
const radius = 1.65
const inset = radius / 2
// The disc stands in for a longer strip of illuminated plaster along the hall.
const stripGain = 2.5
const inside = (x: number, low: number, high: number) => Math.max(low + inset, Math.min(high - inset, x))

export function ceilingPatch({ x, y, z }: { x: number; y: number; z: number }) {
  // Pull the centre in near walls, where part of the disc is missing.
  const cx = inside(x, -HALL.wall, HALL.wall), cz = inside(z, HALL.end, HALL.near)
  const gap = Math.max(0, HALL.height - y)
  const coverage = Math.max(0, 1 - Math.hypot(x - cx, z - cz) / radius)
  // Solid angle of the disc divided by pi for a Lambertian reflector.
  const gain = 2 * (1 - gap / Math.hypot(gap, radius)) * coverage
  return { x: cx, y: HALL.height, z: cz, gain }
}

// Add irradiance before the material applies its diffuse colour. The two
// cosines face the ceiling down and the receiver toward it. Use the active
// view matrix so the puddle camera sees the same patch as the chest lens.
export const ceilingLight = /* glsl */ `
  if (patchPower.r > 0.0) {
    vec3 toPatch = (viewMatrix * vec4(patchPosition, 1.0)).xyz - geometryPosition;
    float d2 = dot(toPatch, toPatch);
    float receiver = max(0.0, dot(geometryNormal, toPatch));
    float emitter = max(0.0, dot(viewMatrix[1].xyz, toPatch));
    float spread = max(d2, 0.01) * (d2 + ${radius * radius});
    float local = 1.0 - smoothstep(16.0, 49.0, d2);
    irradiance += patchPower * (${stripGain} * local * receiver * emitter / spread);
  }
`
