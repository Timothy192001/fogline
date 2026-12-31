// Light for the things in the air: raindrops, smoke and dust are drawn with
// their own small shaders, so they gather the light themselves. The overcast
// daylight (the trench's sky and cloud lights) reaches every mote evenly, as
// it reaches the trench; on top of it the brightest lights near the camera
// (the muzzle flash, the hurricane lamps, a shell's flash, the body lamp's
// cone whenever it is lit) scatter forward toward the lens, so a flash or a
// burst still shows in the rain and smoke without anything darkening the day.
import * as THREE from 'three'
import { TRENCH } from './layout.ts'
import { skyAmbient, type SkyLight } from './atmosphere.ts'

export const FIELD_LIGHTS = 6

export function fieldLightUniforms() {
  return {
    uLightPos: { value: Array.from({ length: FIELD_LIGHTS }, () => new THREE.Vector3()) },
    uLightCol: { value: Array.from({ length: FIELD_LIGHTS }, () => new THREE.Vector3()) },
    /** Spot direction and the cosine of its outer edge (w < -1: a point light). */
    uLightDir: { value: Array.from({ length: FIELD_LIGHTS }, () => new THREE.Vector4(0, -1, 0, -2)) },
    /** Inner cosine, decay exponent, cut-off distance (0 none), 1 if the light is down in the trench. */
    uLightFall: { value: Array.from({ length: FIELD_LIGHTS }, () => new THREE.Vector4(1, 2, 0, 0)) },
    /** The daylight every mote receives (Lambert radiance off white). */
    uAmbient: { value: new THREE.Vector3() },
  }
}
export type FieldLightUniforms = ReturnType<typeof fieldLightUniforms>

/** GLSL: `fieldLight(p, view, forward)` is the light reaching world point p,
 * seen along `view` (camera to p, normalised), with `forward` the strength of
 * the forward-scattering lobe. */
export const FIELD_LIGHT_GLSL = /* glsl */ `
  uniform vec3 uLightPos[${FIELD_LIGHTS}];
  uniform vec3 uLightCol[${FIELD_LIGHTS}];
  uniform vec4 uLightDir[${FIELD_LIGHTS}];
  uniform vec4 uLightFall[${FIELD_LIGHTS}];
  uniform vec3 uAmbient;
  vec3 fieldLight(vec3 p, vec3 view, float forward) {
    vec3 sum = uAmbient;
    for (int i = 0; i < ${FIELD_LIGHTS}; i++) {
      vec3 d = uLightPos[i] - p;
      float r2 = max(dot(d, d), 0.04);
      vec3 l = d * inversesqrt(r2);
      float k = 1.0 / pow(r2, 0.5 * uLightFall[i].y);
      if (uLightFall[i].z > 0.0) {
        float w = clamp(1.0 - pow(r2 / (uLightFall[i].z * uLightFall[i].z), 2.0), 0.0, 1.0);
        k *= w * w;
      }
      if (uLightDir[i].w > -1.5) k *= smoothstep(uLightDir[i].w, uLightFall[i].x, dot(-l, uLightDir[i].xyz));
      // A light down in the trench cannot reach rain or smoke out over the parapet (no shadows here to stop it).
      if (uLightFall[i].w > 0.5) k *= 1.0 - smoothstep(${TRENCH.ground.toFixed(2)}, ${(TRENCH.parapet + 0.1).toFixed(2)}, p.y);
      float lobe = 0.35 + forward * pow(max(dot(l, view), 0.0), 5.0);
      sum += uLightCol[i] * k * lobe;
    }
    // Bounded: the grade's render target is half float, and one infinite pixel
    // would turn the whole bloom (and the frame) to NaN.
    return min(sum, vec3(400.0));
  }
`

const v = new THREE.Vector3(), t = new THREE.Vector3(), e = new THREE.Vector3()
/** Never quite black, even when the sky lights are missing (the trench skipped). */
const FLOOR = [0.004, 0.0045, 0.0055] as const

/** Collect lights from the scene (re-scanned now and then) and load the
 * brightest at the camera into the uniforms each frame. */
export function createFieldLights(scene: THREE.Scene) {
  let lights: THREE.Light[] = []
  let rescan = 0
  const scored: { light: THREE.Light; score: number }[] = []
  const sky: SkyLight[] = []
  return {
    update(dt: number, camera: THREE.Camera, targets: FieldLightUniforms[], dark: boolean) {
      if ((rescan -= dt) <= 0) {
        rescan = 0.5
        lights = []
        scene.traverseVisible(o => { if ((o as THREE.Light).isLight) lights.push(o as THREE.Light) })
      }
      const eye = camera.getWorldPosition(e)
      scored.length = 0
      sky.length = 0
      for (const light of lights) {
        if (!light.visible || !(light.intensity > 0)) continue
        const hemi = light as THREE.HemisphereLight
        if (hemi.isHemisphereLight) {
          sky.push({ kind: 'hemisphere', intensity: hemi.intensity, color: [hemi.color.r, hemi.color.g, hemi.color.b],
            ground: [hemi.groundColor.r, hemi.groundColor.g, hemi.groundColor.b] })
          continue
        }
        if ((light as THREE.DirectionalLight).isDirectionalLight) {
          sky.push({ kind: 'directional', intensity: light.intensity, color: [light.color.r, light.color.g, light.color.b] })
          continue
        }
        if (!(light as THREE.PointLight).isPointLight && !(light as THREE.SpotLight).isSpotLight) continue
        light.getWorldPosition(v)
        scored.push({ light, score: light.intensity / Math.max(1, v.distanceToSquared(eye)) })
      }
      const [ar, ag, ab] = skyAmbient(sky)
      scored.sort((a, b) => b.score - a.score)
      for (const u of targets) {
        if (dark) u.uAmbient.value.set(0, 0, 0)
        else u.uAmbient.value.set(FLOOR[0] + ar, FLOOR[1] + ag, FLOOR[2] + ab)
        for (let i = 0; i < FIELD_LIGHTS; i++) {
          const s = scored[i]
          if (!s || dark) {
            u.uLightCol.value[i].set(0, 0, 0)
            continue
          }
          const light = s.light as THREE.PointLight & THREE.SpotLight
          light.getWorldPosition(u.uLightPos.value[i])
          const sunk = u.uLightPos.value[i].y < TRENCH.ground ? 1 : 0
          u.uLightCol.value[i].set(light.color.r, light.color.g, light.color.b).multiplyScalar(light.intensity)
          if (light.isSpotLight) {
            light.target.getWorldPosition(t)
            t.sub(u.uLightPos.value[i]).normalize()
            u.uLightDir.value[i].set(t.x, t.y, t.z, Math.cos(light.angle))
            u.uLightFall.value[i].set(Math.cos(light.angle * (1 - light.penumbra)), light.decay, light.distance, sunk)
          } else {
            u.uLightDir.value[i].set(0, -1, 0, -2)
            u.uLightFall.value[i].set(1, light.decay, light.distance, sunk)
          }
        }
      }
    },
  }
}

const GLOW_VERTEX = /* glsl */ `
  uniform vec3 uAt;
  uniform float uSize;
  uniform float uMinAngle;
  varying vec2 vUv;
  void main() {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // Never smaller than a few pixels' worth of angle, however far.
    float size = max(uSize, uMinAngle * distance(uAt, cameraPosition));
    vec3 world = uAt + (right * position.x + up * position.y) * size;
    vUv = position.xy * 2.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`
const GLOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform float uPower;
  uniform float uFalloff;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float k = pow(max(0.0, 1.0 - r), uFalloff) + 0.25 * exp(-r * r * 60.0);
    gl_FragColor = vec4(uColour * uPower * k, 1.0);
    #include <colorspace_fragment>
  }
`

/** A camera-facing additive glow: a flare's star and the glare round it in
 * the wet air, or a shell burst lighting the haze. Unfogged: it is the light
 * itself, seen through whatever lies between. */
export function glowCard(size: number, minAngle: number, falloff: number) {
  const material = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT,
    uniforms: {
      uAt: { value: new THREE.Vector3() }, uSize: { value: size }, uMinAngle: { value: minAngle },
      uColour: { value: new THREE.Color() }, uPower: { value: 0 }, uFalloff: { value: falloff },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  return mesh
}
