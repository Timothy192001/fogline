import { DOORS, HALL } from './asylum.ts'

// On Auto and Low the partner's torch has no shadow map, so it lit the ward
// alcove's bed and back wall straight through the plaster. This file holds
// the geometry of the one way in (the ajar left doorway and its leaf), a
// reference version of the visibility test and the GLSL that repeats it per
// fragment. Metres, Y up, world space. No three import, so node can test it.

export type Vec3 = readonly [number, number, number]

/** An upright cut through a wall slab at constant x. Rays cross it inside
 * `centre ± half` along z and below `lintel`. The floor closes the bottom. */
export interface Face { x: number; centre: number; half: number; lintel: number }

/** The door leaf as an upright panel, hinged at `hinge` and reaching
 * `length` along `along` (unit, in xz). `back` carries it into the jamb so
 * no seam of light opens at the hinge. */
export interface Leaf { hinge: readonly [number, number]; along: readonly [number, number]; length: number; back: number; top: number }

export interface Alcove {
  /** Hall side first. */
  faces: readonly Face[]
  leaf: Leaf
  /** The ward box including its own wall slabs. Inside is where a surface
   * can only see the hall through the doorway. */
  room: { low: Vec3; high: Vec3 }
  /** Penumbra half-width at the aperture: `min + lens * (1 - s)`, where `s`
   * is how far along the torch→surface segment the aperture lies. A disc of
   * radius `lens`, seen from the surface, covers that much of the plane. */
  edge: { min: number; lens: number }
}

// Dimensions as asylum.ts builds them. The ward box mirrors its private ROOM.
const WALL = 0.12 // plaster slab, inner face at HALL.wall
const CASING = { proud: 0.07, lip: 0.01, head: 0.005 } // architrave in front of the slab
const WARD = { x: -4.7, near: -2.7, far: -5.1 } as const
const door = DOORS.find(d => d.side < 0 && d.ajar > 0 && !d.boarded)!

function measure(): Alcove {
  const side = door.side
  const yaw = -Math.PI / 2 + side * door.ajar
  const hallFace = side * (HALL.wall - CASING.proud)
  const roomFace = side * (HALL.wall + WALL)
  return {
    faces: [
      // The architrave narrows the opening by its lip and drops the head.
      { x: hallFace, centre: door.at, half: door.width / 2 - CASING.lip, lintel: door.height - CASING.head },
      { x: roomFace, centre: door.at, half: door.width / 2, lintel: door.height },
    ],
    leaf: {
      hinge: [side * (HALL.wall + 0.05), door.at - door.width / 2],
      along: [Math.cos(yaw), -Math.sin(yaw)],
      length: door.width - 0.01,
      back: 0.1,
      top: 0.01 + door.height - 0.02,
    },
    room: {
      low: [WARD.x - WALL - 0.03, -0.12, WARD.far - WALL - 0.03],
      high: [roomFace + 0.002, HALL.height + 0.12, WARD.near + WALL + 0.03],
    },
    // The partner's lens is 23 mm across its radius (modules/partner.ts).
    edge: { min: 0.006, lens: 0.024 },
  }
}

export const ALCOVE: Alcove = measure()

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const band = (d: number, soft: number) => smooth(-soft, soft, d)
const penumbra = (s: number, a: Alcove) => a.edge.min + a.edge.lens * (1 - s)

export function inAlcove(p: Vec3, a: Alcove = ALCOVE): boolean {
  const { low, high } = a.room
  return p[0] > low[0] && p[0] < high[0] && p[1] > low[1] && p[1] < high[1] && p[2] > low[2] && p[2] < high[2]
}

/** Share of the lens a surface sees through one face of the doorway. */
export function faceLight(torch: Vec3, point: Vec3, f: Face, a: Alcove = ALCOVE): number {
  const da = torch[0] - f.x, db = point[0] - f.x
  if (da * db >= 0) return 1 // the segment never crosses this face
  const s = da / (da - db)
  const z = torch[2] + s * (point[2] - torch[2]), y = torch[1] + s * (point[1] - torch[1])
  const soft = penumbra(s, a)
  return band(f.half - Math.abs(z - f.centre), soft) * band(f.lintel - y, soft)
}

/** Share of the lens not hidden by the swung-in door leaf. */
export function leafLight(torch: Vec3, point: Vec3, a: Alcove = ALCOVE): number {
  const { hinge, along, length, back, top } = a.leaf
  const dx = point[0] - torch[0], dz = point[2] - torch[2]
  const denom = dx * along[1] - dz * along[0]
  if (Math.abs(denom) < 1e-5) return 1 // edge on
  const hx = hinge[0] - torch[0], hz = hinge[1] - torch[2]
  const s = (hx * along[1] - hz * along[0]) / denom
  if (s <= 0 || s >= 1) return 1 // behind the torch or past the surface
  const u = (hx * dz - hz * dx) / denom
  const y = torch[1] + s * (point[1] - torch[1])
  const soft = penumbra(s, a)
  return 1 - band(length - u, soft) * band(u + back, soft) * band(top - y, soft)
}

/** Reference for the shader: how much unshadowed torch light reaches
 * `point`. 1 unless one end is in the alcove and the other is not. */
export function alcoveVisibility(torch: Vec3, point: Vec3, a: Alcove = ALCOVE): number {
  if (!inAlcove(point, a) && !inAlcove(torch, a)) return 1
  let light = 1
  for (const face of a.faces) light *= faceLight(torch, point, face, a)
  return light && light * leafLight(torch, point, a)
}

// GLSL ------------------------------------------------------------------------

const f = (x: number) => {
  const s = (Math.round(x * 1e5) / 1e5).toString()
  return /[.e]/.test(s) ? s : `${s}.0`
}
const v2 = (p: readonly number[]) => `vec2(${p.map(f).join(', ')})`
const v3 = (p: readonly number[]) => `vec3(${p.map(f).join(', ')})`

export const TORCH_UNIFORM = 'alcoveTorch'
export const AIM_UNIFORM = 'alcoveTorchAim'

/** Uniforms, the same test as alcoveVisibility and the light matcher. Goes
 * after lights_pars_begin, which declares SpotLight. */
export function alcoveSpillGlsl(a: Alcove = ALCOVE): string {
  const { low, high } = a.room, { hinge, along, length, back, top } = a.leaf
  const faces = a.faces.map(face =>
    `light *= alcoveFace(torch, p, ${f(face.x)}, ${f(face.centre)}, ${f(face.half)}, ${f(face.lintel)});`)
  return /* glsl */ `
#if NUM_SPOT_LIGHTS > 0
  // World position of the unshadowed partner torch; w is 1 while it is masked.
  uniform vec4 ${TORCH_UNIFORM};
  // World (position - target), as three stores a spot's direction; w is range.
  uniform vec4 ${AIM_UNIFORM};
  float alcoveBand(float d, float soft) { return smoothstep(-soft, soft, d); }
  float alcoveSoft(float s) { return ${f(a.edge.min)} + ${f(a.edge.lens)} * (1.0 - s); }
  bool alcoveInside(vec3 p) {
    return all(greaterThan(p, ${v3(low)})) && all(lessThan(p, ${v3(high)}));
  }
  float alcoveFace(vec3 torch, vec3 p, float x, float centre, float halfWidth, float lintel) {
    float da = torch.x - x, db = p.x - x;
    if (da * db >= 0.0) return 1.0;
    float s = da / (da - db);
    vec3 c = mix(torch, p, s);
    float soft = alcoveSoft(s);
    return alcoveBand(halfWidth - abs(c.z - centre), soft) * alcoveBand(lintel - c.y, soft);
  }
  float alcoveLeaf(vec3 torch, vec3 p) {
    const vec2 hinge = ${v2(hinge)};
    const vec2 along = ${v2(along)};
    vec2 d = p.xz - torch.xz;
    float denom = d.x * along.y - d.y * along.x;
    if (abs(denom) < 1e-5) return 1.0;
    vec2 h = hinge - torch.xz;
    float s = (h.x * along.y - h.y * along.x) / denom;
    if (s <= 0.0 || s >= 1.0) return 1.0;
    float u = (h.x * d.y - h.y * d.x) / denom;
    float y = mix(torch.y, p.y, s);
    float soft = alcoveSoft(s);
    return 1.0 - alcoveBand(${f(length)} - u, soft) * alcoveBand(u + ${f(back)}, soft) * alcoveBand(${f(top)} - y, soft);
  }
  // Spot positions and the fragment are in the view space of whichever
  // camera is drawing, the puddle mirror's included. The view matrix is
  // rigid, so its transpose takes both back to the world.
  float alcoveTorchLight(const in SpotLight lamp, const in vec3 viewPosition) {
    if (${TORCH_UNIFORM}.w < 0.5) return 1.0;
    mat3 turn = mat3(viewMatrix);
    vec3 eye = viewMatrix[3].xyz;
    vec3 torch = ${TORCH_UNIFORM}.xyz;
    if (abs(lamp.distance - ${AIM_UNIFORM}.w) > 0.01 || distance((lamp.position - eye) * turn, torch) > 0.02 ||
        dot(lamp.direction * turn, ${AIM_UNIFORM}.xyz) < 0.999) return 1.0;
    vec3 p = (viewPosition - eye) * turn;
    if (!alcoveInside(p) && !alcoveInside(torch)) return 1.0;
    float light = 1.0;
    ${faces.join('\n    ')}
    return light > 0.0 ? light * alcoveLeaf(torch, p) : 0.0;
  }
#endif
`
}

export const SPOT_LINE = 'getSpotLightInfo( spotLight, geometryPosition, directLight );'
const PARS = '#include <lights_pars_begin>'
const BEGIN = '#include <lights_fragment_begin>'
const count = (text: string, part: string) => text.split(part).length - 1

/** Masks each spot right after its incident light is worked out, before the
 * cookie, the shadow map (none for this torch) and the BRDF. Expands three's
 * lights_fragment_begin chunk in place so the hook does not depend on how
 * another patch has redefined getSpotLightInfo. Null if the chunk has moved. */
export function patchFragment(fragment: string, chunk: string, a: Alcove = ALCOVE): string | null {
  if (count(chunk, SPOT_LINE) !== 1 || count(fragment, PARS) !== 1 || count(fragment, BEGIN) !== 1) return null
  const loop = chunk.replace(SPOT_LINE,
    () => `${SPOT_LINE}\n\t\tdirectLight.color *= alcoveTorchLight( spotLight, geometryPosition );`)
  return fragment
    .replace(PARS, () => `${PARS}\n${alcoveSpillGlsl(a)}`)
    .replace(BEGIN, () => loop)
}

// Lifecycle -------------------------------------------------------------------

/** Only Auto and Low leave the partner's torch without a shadow map. */
export function unshadowedTier(quality: string): boolean {
  return quality === 'auto' || quality === 'low'
}

/** Mask only while the hall and an unshadowed partner torch are both live. */
export function spillWanted(s: { hall: boolean; torch: boolean; shadowed: boolean }): boolean {
  return s.hall && s.torch && !s.shadowed
}

/** Uniform values from the torch and its target, both in world space. */
export function torchUniforms(position: Vec3, target: Vec3, range: number) {
  const d = [position[0] - target[0], position[1] - target[1], position[2] - target[2]]
  const length = Math.hypot(d[0], d[1], d[2])
  if (!(length > 1e-6) || !position.every(Number.isFinite)) return null
  return {
    torch: [position[0], position[1], position[2], 1] as const,
    aim: [d[0] / length, d[1] / length, d[2] / length, range] as const,
  }
}

export interface Hookable<S, R> {
  onBeforeCompile(shader: S, renderer: R): void
  customProgramCacheKey(): string
  needsUpdate: boolean
}

interface Hook<M, S, R> {
  hook: (this: M, shader: S, renderer: R) => void
  key: () => string
  before: (shader: S, renderer: R) => void
  ownHook: boolean
  ownKey: boolean
  priorKey: (this: M) => string
  active: boolean
}

export const SPILL_TAG = 'bodycam-alcove-torch-v1'

/** Wraps a material's compile hook and program key in place and puts back
 * exactly what was there. If somebody wrapped on top in the meantime, the
 * wrapper stays in their chain but stops patching. */
export class SpillHooks<S extends { fragmentShader: string; uniforms: Record<string, unknown> }, R,
  M extends Hookable<S, R> = Hookable<S, R>> {
  private readonly hooks = new Map<M, Hook<M, S, R>>()
  private readonly patch: (fragment: string) => string | null
  private readonly uniforms: Record<string, unknown>
  private readonly missed: () => void

  constructor(patch: (fragment: string) => string | null, uniforms: Record<string, unknown>, missed = () => {}) {
    this.patch = patch
    this.uniforms = uniforms
    this.missed = missed
  }

  get size() { return this.hooks.size }
  has(material: M) { return this.hooks.has(material) }

  install(material: M) {
    if (this.hooks.has(material)) return
    const own = (name: string) => Object.prototype.hasOwnProperty.call(material, name)
    const before = material.onBeforeCompile, priorKey = material.customProgramCacheKey
    const base = priorKey.call(material)
    const { patch, uniforms, missed } = this
    const entry: Hook<M, S, R> = {
      before, priorKey, ownHook: own('onBeforeCompile'), ownKey: own('customProgramCacheKey'), active: true,
      // Other materials borrow the ward's hooks (wardGenerator.ts calls the
      // iron hook for its own casing). Patch only the material we own.
      hook(this: M, shader: S, renderer: R) {
        before.call(this, shader, renderer)
        if (!entry.active || this !== material) return
        const fragment = patch(shader.fragmentShader)
        if (fragment === null) return missed()
        shader.fragmentShader = fragment
        Object.assign(shader.uniforms, uniforms)
      },
      key: () => entry.active ? `${base}|${SPILL_TAG}` : base,
    }
    material.onBeforeCompile = entry.hook
    material.customProgramCacheKey = entry.key
    this.hooks.set(material, entry)
    material.needsUpdate = true
  }

  restore(material: M) {
    const entry = this.hooks.get(material)
    if (!entry) return
    this.hooks.delete(material)
    entry.active = false
    if (material.onBeforeCompile === entry.hook) {
      if (entry.ownHook) material.onBeforeCompile = entry.before
      else Reflect.deleteProperty(material, 'onBeforeCompile')
    }
    if (material.customProgramCacheKey === entry.key) {
      if (entry.ownKey) material.customProgramCacheKey = entry.priorKey
      else Reflect.deleteProperty(material, 'customProgramCacheKey')
    }
    material.needsUpdate = true
  }

  restoreAll() {
    for (const material of [...this.hooks.keys()]) this.restore(material)
  }
}
