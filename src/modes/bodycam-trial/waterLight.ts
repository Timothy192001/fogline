// Light the chest lamp throws up off the wet floor, onto the walls and ceiling.
// Metres, Y up, the floor at y = 0. No three import, so node can test it.
import { HALL } from './asylum.ts'
import { PUDDLES } from './puddles.ts'

export const WATER_LIGHT = {
  /** 1 is what still water really returns. The camera's crushed shadows would hide that. */
  gain: 2.4,
  /** How sharply ripples gather the light into lines. 0 leaves an even patch. */
  focus: 1.35,
  /** Slope of the ripples a draught keeps going, and of the rings from footfalls. */
  draught: 0.012,
  rings: 0.05,
} as const

/** Shared by every surface the light can land on. Dark until
 * modules/waterLight.ts finds a lamp and a floor. */
export function waterUniforms() {
  return {
    lampAt: { value: [0, 0, 0] }, lampWay: { value: [0, 0, -1] },
    /** Colour times candela. */
    lampPower: { value: [0, 0, 0] },
    /** Cosine at the cone's edge and at full strength, tangent of the edge, range. */
    lampBeam: { value: [1, 1, 1, 1] },
    lampDecay: { value: 2 }, waterTime: { value: 0 },
    lampDepth: { value: null as unknown }, lampMatrix: { value: new Array(16).fill(0) as ArrayLike<number> },
    waterRings: { value: new Float32Array(PUDDLES.rings * 4) },
  }
}
export type WaterUniforms = ReturnType<typeof waterUniforms>

/** The low spots that hold water, as tileSurface in asylumMaterials.ts has them. */
export const PUDDLE_MASK = 'smoothstep(0.57, 0.68, texture2D(decay, p * 0.13 + 0.41).b + 0.1 * (fine - 0.5))'

const number = (n: number) => n.toFixed(4)

/** Needs the `decay` noise the asylum's surfaces already read. A flat floor is
 * a mirror, so light that comes up off it leaves from the lamp's own image
 * below, and passes the floor where the line from there crosses it. */
export const waterLightPars = /* glsl */ `
  varying vec3 vWaterAt;
  uniform vec3 lampAt, lampWay, lampPower;
  uniform vec4 lampBeam;
  uniform float lampDecay, waterTime;
  uniform sampler2D lampDepth;
  uniform mat4 lampMatrix;
  uniform vec4 waterRings[${PUDDLES.rings}];

  // How much the surface at p bends light together (below 0) or apart.
  float waterCurve(vec2 p) {
    // Wander, or three straight waves cross in a grid.
    vec2 q = p + 0.11 * sin(p.yx * 3.7 + waterTime * vec2(0.31, -0.23)) + 0.04 * sin(p.yx * 9.1 - waterTime * 0.6);
    float draught = 21.0 * sin(dot(q, vec2(19.0, 9.0)) + 1.9 * waterTime)
      + 26.0 * sin(dot(q, vec2(-11.0, 23.5)) - 1.6 * waterTime)
      + 34.0 * sin(dot(q, vec2(31.0, -14.0)) + 2.3 * waterTime);
    float ring = 0.0;
    for (int i = 0; i < ${PUDDLES.rings}; i++) {
      vec4 r = waterRings[i];
      if (r.w <= 0.0) continue;
      float wave = distance(p, r.xy) - ${number(PUDDLES.spread)} * r.z;
      float fade = 1.0 - r.z / ${number(PUDDLES.life)};
      ring += r.w * fade * fade * 75.0 * cos(wave * 75.0) * exp(-wave * wave * 160.0);
    }
    return ${number(WATER_LIGHT.draught)} * draught + ${number(WATER_LIGHT.rings)} * ring;
  }

  vec3 waterLight(vec3 at, vec3 facing) {
    if (lampPower.g <= 0.0 || at.y < 0.02 || lampAt.y < 0.02 || abs(at.x) > ${number(HALL.wall + 0.05)}) return vec3(0.0);
    vec3 image = vec3(lampAt.x, -lampAt.y, lampAt.z);
    vec3 path = at - image;
    float span = length(path);
    vec3 way = path / span;
    float square = -dot(facing, way);
    float aim = dot(vec3(way.x, -way.y, way.z), lampWay);
    if (square <= 0.0 || aim <= lampBeam.x || span >= lampBeam.w) return vec3(0.0);
    vec3 spot = image + path * (lampAt.y / (lampAt.y + at.y));
    vec2 p = spot.xz;

    // Only the doorway lets it on into the wing.
    float over = (${number(HALL.far)} - image.z) / min(path.z, -0.0001);
    vec3 door = image + path * over;
    if (at.z < ${number(HALL.far - 0.1)} && p.y > ${number(HALL.far)} && (abs(door.x) > 0.86 || door.y > 2.76)) return vec3(0.0);

    float fine = textureLod(decay, p * 1.3, 0.0).g;
    float water = ${PUDDLE_MASK.replace('texture2D(decay, p * 0.13 + 0.41)', 'textureLod(decay, p * 0.13 + 0.41, 0.0)')};
    if (water <= 0.0) return vec3(0.0);
    // Legs and furniture stand in the beam before it gets to the water.
    vec4 lit = lampMatrix * vec4(spot, 1.0);
    lit.xyz /= lit.w;
    if (lit.z - 0.0005 > unpackRGBAToDepth(textureLod(lampDepth, lit.xy, 0.0))) return vec3(0.0);

    // The same hot spot and shoulder as reflector() in lighting.ts.
    float r = sqrt(max(0.0, 1.0 - aim * aim)) / (aim * lampBeam.z);
    float beam = smoothstep(lampBeam.x, lampBeam.y, aim)
      * min(1.0, exp(-5.6 * r * r) + 0.21 * exp(-22.0 * (r - 0.54) * (r - 0.54)));
    float fresnel = 0.02 + 0.98 * pow(1.0 - way.y, 5.0);
    float edge = clamp(1.0 - pow(span / lampBeam.w, 4.0), 0.0, 1.0);
    // Ripples need some distance to gather the light, and blur it after that.
    float throwAway = distance(spot, at);
    float lines = exp(clamp(-${number(WATER_LIGHT.focus)} * waterCurve(p) * min(throwAway, 2.0), -1.6, 1.6)) * 0.75;
    return lampPower * (${number(WATER_LIGHT.gain)} * water * beam * fresnel * lines * square * edge * edge * pow(span, -lampDecay));
  }
`

interface Shader { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }

/** Add the light to one of the asylum's surfaces as it compiles. */
export function addWaterLight(shader: Shader, uniforms: WaterUniforms) {
  Object.assign(shader.uniforms, uniforms)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWaterAt;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWaterAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <packing>', `#include <packing>\n${waterLightPars}`)
    .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      totalEmissiveRadiance += RECIPROCAL_PI * diffuseColor.rgb
        * waterLight(vWaterAt, inverseTransformDirection(normal, viewMatrix));
    `)
}
