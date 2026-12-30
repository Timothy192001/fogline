import { HALL } from './asylum.ts'

// The open pair in buildAsylum. Keep the penumbra inside the opening so no
// ray that hits solid plaster contributes, even looking along the shaft.
const HALF_WIDTH = 1.72 / 2, LINTEL = 2.76, FEATHER = 0.04

interface Point { x: number; y: number; z: number }

/** Reference for the fragment test, in world metres. Only the part of the
 * ray between the lens and this particular piece of air can cast a shadow. */
export function jambTransmission(torch: Point, point: Point) {
  const reach = HALL.far - torch.z
  if (reach * (HALL.far - point.z) >= 0) return 1
  const t = reach / (point.z - torch.z)
  const x = torch.x + t * (point.x - torch.x)
  const y = torch.y + t * (point.y - torch.y)
  const clearance = Math.min(HALF_WIDTH - Math.abs(x), y, LINTEL - y)
  const u = Math.min(1, Math.max(0, clearance / FEATHER))
  return u * u * (3 - 2 * u)
}

const VARYINGS = 'varying vec3 wardOrigin, wardRay;'
const COORD = 'lightCoord = lightMatrix * modelMatrix * vec4(local, 1.0);'
const OUTPUT = 'gl_FragColor = vec4(tint * 0.13, weight * strength * edge * falloff);'

// Interpolate the world displacement, never the projected hit or a mask at
// the disc centre. A single billboard can straddle the plane and both jambs.
const WORLD = /* glsl */ `
        wardOrigin = modelMatrix[3].xyz;
        wardRay = mat3(modelMatrix) * local;`

const MASK = /* glsl */ `
        if (!shadowed) {
          float reach = ${HALL.far.toFixed(1)} - wardOrigin.z;
          // Opposite sides only. Parallel rays never reach the division.
          if (reach * (reach - wardRay.z) < 0.0) {
            vec2 hit = wardOrigin.xy + wardRay.xy * (reach / wardRay.z);
            float clearance = min(${HALF_WIDTH} - abs(hit.x), min(hit.y, ${LINTEL} - hit.y));
            gl_FragColor.a *= smoothstep(0.0, ${FEATHER}, clearance);
          }
        }`

/** Patch only the known pair of partnerHaze shaders. The shadow sampler,
 * cone profile, billboard overlap and colour conversion remain the owner's. */
export function jambShaders(vertex: string, fragment: string) {
  if (!vertex.includes(COORD) || !fragment.includes(OUTPUT) || !fragment.includes('uniform bool shadowed;')
    || vertex.includes('wardOrigin') || fragment.includes('wardOrigin')) return null
  return {
    vertexShader: VARYINGS + '\n' + vertex.replace(COORD, COORD + WORLD),
    fragmentShader: VARYINGS + '\n' + fragment.replace(OUTPUT, OUTPUT + MASK),
  }
}
