import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { FLASH_AIR, airShows, airSlab, airSlices } from '../flashAir.ts'
import { FLASHLIGHT } from '../lighting.ts'
import type { BodycamAPI } from '../registry.ts'

const vertexShader = /* glsl */ `
  attribute vec2 slab;
  varying vec3 ray;
  varying vec2 vSlab;
  void main() {
    // Through this pixel, one metre deep, turned into the world.
    vec3 eye = vec3(position.xy / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -1.0);
    ray = eye * mat3(viewMatrix);
    vSlab = slab;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  #include <packing>
  uniform mat4 projectionMatrix;
  uniform sampler2D noise, shadowMap;
  uniform vec3 flashAt, light;
  uniform vec2 shadowRange;
  uniform float shadowTexel, frame;
  varying vec3 ray;
  varying vec2 vSlab;

  // Three's layout for the six faces of a point light's shadow map.
  vec2 cubeToUV(vec3 v) {
    vec3 a = abs(v);
    float scale = 1.0 / max(a.x, max(a.y, a.z));
    a *= scale;
    v *= scale * (1.0 - 2.0 * shadowTexel);
    float edge = 1.0 - 1.5 * shadowTexel;
    vec2 p = v.xy;
    if (a.z >= edge) {
      if (v.z > 0.0) p.x = 4.0 - v.x;
    } else if (a.x >= edge) {
      p.x = (v.z + 2.0) * sign(v.x);
    } else {
      p = vec2(v.x + 2.0 * sign(v.y) + 2.0, v.z * sign(v.y) - 2.0);
    }
    return vec2(0.125, 0.25) * p + vec2(0.375, 0.75);
  }

  float reaches(vec3 p) {
    if (shadowTexel <= 0.0) return 1.0;
    vec3 way = p - flashAt;
    float d = (length(way) - shadowRange.x) / (shadowRange.y - shadowRange.x);
    if (d <= 0.0 || d >= 1.0) return 1.0;
    return step(d - 0.002, unpackRGBAToDepth(texture2D(shadowMap, cubeToUV(way))));
  }

  void main() {
    float stretch = length(ray);
    vec3 way = ray / stretch;
    // Test each pixel somewhere else within the slice, so that walls and
    // bodies cut through it as grain and not as contour lines.
    vec2 dither = gl_FragCoord.xy + 5.588238 * frame + 31.7 * vSlab.x;
    float t = mix(vSlab.x, vSlab.y, fract(52.9829189 * fract(dot(dither, vec2(0.06711056, 0.00583715)))));
    float z = t / stretch;
    gl_FragDepth = 0.5 + 0.5 * (projectionMatrix[3][2] / z - projectionMatrix[2][2]);

    vec3 to = flashAt - cameraPosition, p = cameraPosition + way * t;
    float ahead = dot(to, way);
    float h = sqrt(max(dot(to, to) - ahead * ahead, 0.0) + CORE * CORE);
    float glow = (atan((vSlab.y - ahead) / h) - atan((vSlab.x - ahead) / h)) / h;
    vec2 flow = p.xy * vec2(1.0, 1.6) + p.z * vec2(0.61, -0.74);
    float cloud = 0.6 * texture2D(noise, flow * 0.13).r + 0.4 * texture2D(noise, flow * 0.41).g;
    glow *= 1.0 + WISPS * (2.0 * cloud - 1.0);
    gl_FragColor = vec4(light * glow * reaches(p), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function makeAir(quality: string) {
  const count = airSlices(quality)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const slabs = Array.from({ length: count }, (_, i) => airSlab(i, count)).flat()
  geometry.setAttribute('slab', new THREE.InstancedBufferAttribute(new Float32Array(slabs), 2))
  geometry.instanceCount = count

  const side = 64
  const noise = new THREE.DataTexture(decayNoise(side), side, side)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = noise.minFilter = THREE.LinearFilter
  noise.needsUpdate = true
  const uniforms = {
    noise: { value: noise },
    shadowMap: { value: null as THREE.Texture | null },
    shadowTexel: { value: 0 }, // 0 with no shadow map to read
    shadowRange: { value: new THREE.Vector2(0, 1) },
    flashAt: { value: new THREE.Vector3() },
    light: { value: new THREE.Color(0) },
    frame: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    name: 'Air in the muzzle flash', uniforms, vertexShader, fragmentShader,
    defines: { CORE: FLASH_AIR.core.toFixed(3), WISPS: FLASH_AIR.wisps.toFixed(3) },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Air in the muzzle flash'
  mesh.frustumCulled = false // the vertices are already on the screen
  mesh.renderOrder = 2 // over the flashlight's haze
  return { mesh, uniforms }
}

/** A shot indoors lights the air as well as the walls: a warm veil, thickest
 * around the muzzle, with the shadows of whoever stands in it. */
export function registerBodycamModule(api: BodycamAPI): void {
  // It makes each flash brighter. Leave that out for anyone who asked for less.
  if (api.reducedMotion) return
  const { scene, settings } = api
  let air: ReturnType<typeof makeAir> | undefined
  let flash: THREE.PointLight | undefined
  let warm = true

  api.register({
    order: 45, // the lighting module sets the flash at 40
    onInit() {
      flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
      if (!flash) return
      const { shadow } = flash
      const { mesh, uniforms } = air = makeAir(settings.quality)
      // The shot's shadow map is drawn after onBeforeRender below. On low
      // quality there is none.
      mesh.onBeforeRender = () => {
        const map = uniforms.shadowMap.value = shadow.map?.texture ?? null
        uniforms.shadowTexel.value = map ? 1 / (shadow.mapSize.y * 2) : 0
        uniforms.shadowRange.value.set(shadow.camera.near, shadow.camera.far)
      }
      scene.add(mesh)
    },
    onBeforeRender() {
      if (!air || !flash) return
      const { mesh, uniforms } = air
      const lit = flash.parent !== null && airShows(flash.intensity, FLASHLIGHT.muzzleIntensity)
      // Draw it once while black, or the first shot would stop to compile.
      mesh.visible = lit || warm
      warm = false
      if (!mesh.visible) return
      uniforms.light.value.copy(flash.color).multiplyScalar(lit ? flash.intensity * FLASH_AIR.density : 0)
      uniforms.flashAt.value.copy(flash.position)
      uniforms.frame.value = (uniforms.frame.value + 1) % 64
    },
    dispose() {
      if (!air) return
      air.mesh.removeFromParent()
      air.mesh.geometry.dispose()
      air.mesh.material.dispose()
      air.uniforms.noise.value.dispose()
      air = undefined
    },
  })
}
