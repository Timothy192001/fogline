// Rain: a fine drizzle out of the low cloud, its streaks slanting on the wind,
// splashes jumping off the boards and the mud, and rings spreading on the
// standing water. The drops move on the card (no per-drop work on the page).
// By day they catch the overcast: faint pale streaks against the dark walls
// and the mud, all but lost against the bright sky, as in a real daytime
// recording; a muzzle flash or a lamp close by picks out the near ones.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { BUDGET, RAIN, rainfall, tier, wind } from '../atmosphere.ts'
import { localX } from '../assault.ts'
import { FIELD_LIGHT_GLSL, createFieldLights, fieldLightUniforms } from '../fieldLights.ts'
import { floorAt, inTrench } from '../layout.ts'

const DROP_VERTEX = /* glsl */ `
  attribute vec4 seed;
  uniform float uTime;
  uniform vec3 uCenter;
  uniform vec3 uBox;
  uniform vec3 uVel;
  uniform float uStreak;
  uniform float uWidth;
  varying vec3 vLight;
  varying float vEdge;
  varying float vAlong;
  varying float vFade;
  ${FIELD_LIGHT_GLSL}
  void main() {
    vec3 vel = uVel * (0.82 + 0.36 * seed.w);
    vec3 lo = uCenter - 0.5 * uBox;
    vec3 p = lo + mod(seed.xyz * uBox + vel * uTime - lo, uBox);
    vec3 dir = normalize(vel);
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(dir, toCam));
    float range = distance(p, cameraPosition);
    // Far drops are widened a touch so they do not shimmer below a pixel.
    float width = uWidth * (1.0 + 0.12 * range);
    vec3 world = p - dir * length(vel) * uStreak * position.y + side * position.x * width;
    vLight = fieldLight(p, -toCam, 2.0);
    vEdge = position.x;
    vAlong = position.y;
    vec3 q = abs(p - uCenter) / (0.5 * uBox);
    vFade = (1.0 - smoothstep(0.7, 1.0, max(q.x, max(q.y, q.z)))) * smoothstep(0.3, 0.9, range) / (1.0 + 0.4 * range);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`
const DROP_FRAGMENT = /* glsl */ `
  uniform float uAlpha;
  uniform float uGain;
  varying vec3 vLight;
  varying float vEdge;
  varying float vAlong;
  varying float vFade;
  void main() {
    float across = 1.0 - vEdge * vEdge;
    float along = smoothstep(0.0, 0.12, vAlong) * (1.0 - smoothstep(0.55, 1.0, vAlong));
    float a = across * along * vFade * uAlpha;
    gl_FragColor = vec4(min(vLight * uGain, vec3(12.0)) * vec3(0.9, 0.94, 1.0), a);
    #include <colorspace_fragment>
  }
`

const SPLASH_VERTEX = /* glsl */ `
  attribute vec4 spot;
  varying vec2 vUv;
  varying float vAge;
  varying vec3 vLight;
  ${FIELD_LIGHT_GLSL}
  void main() {
    vec3 p = spot.xyz;
    vec3 toCam = normalize(cameraPosition - p);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    float size = 0.07;
    vec3 world = p + right * position.x * size + vec3(0.0, 1.0, 0.0) * (position.y + 0.5) * size;
    vUv = position.xy + vec2(0.5, 0.5);
    vAge = spot.w;
    vLight = fieldLight(p, -toCam, 2.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`
const SPLASH_FRAGMENT = /* glsl */ `
  uniform float uAlpha;
  uniform float uGain;
  varying vec2 vUv;
  varying float vAge;
  varying vec3 vLight;
  void main() {
    // A crown of a few droplets thrown out and falling back.
    float t = vAge;
    float a = 0.0;
    for (int k = 0; k < 5; k++) {
      float s = float(k) - 2.0;
      vec2 c = vec2(0.5 + s * 0.11 * t * 2.2, 0.08 + (2.2 * t - 2.6 * t * t) * (0.75 - 0.08 * abs(s)));
      float r = 0.035 * (1.0 - 0.5 * t);
      a += smoothstep(r, r * 0.3, distance(vUv, c));
    }
    // The flat ring where it struck.
    float ring = smoothstep(0.05, 0.0, abs(distance(vUv * vec2(1.0, 4.0), vec2(0.5, 0.32)) - 0.3 * t)) * (1.0 - t);
    a = (min(a, 1.0) + 0.5 * ring) * (1.0 - t) * uAlpha;
    gl_FragColor = vec4(min(vLight * uGain, vec3(2.0)) * vec3(0.9, 0.93, 1.0), a);
    #include <colorspace_fragment>
  }
`

const RIPPLE_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const RIPPLE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform sampler2D uMask;
  varying vec3 vWorld;
  varying vec2 vUv;
  ${FIELD_LIGHT_GLSL}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float rings = 0.0;
    // Two staggered grids of drops, each landing at its own moment.
    for (int g = 0; g < 2; g++) {
      vec2 q = vWorld.xz / 0.13 + float(g) * vec2(0.5, 0.37);
      vec2 cell = floor(q);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 c = cell + vec2(float(i), float(j));
        float h = hash(c + float(g) * 17.0);
        float age = fract(uTime * (0.9 + 0.5 * h) + h * 7.0);
        vec2 centre = c + vec2(hash(c + 3.1), hash(c + 5.7));
        float d = distance(q, centre) * 0.13;
        float radius = age * 0.075;
        // A ring never thinner than a pixel's footprint, dimmer as it widens, so far pools do not sparkle.
        float width = max(0.006, 1.5 * fwidth(d));
        rings += exp(-pow((d - radius) / width, 2.0)) * (1.0 - age) * (1.0 - age) * (0.006 / width);
      }
    }
    float mask = texture2D(uMask, vUv).r;
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 light = fieldLight(vWorld + vec3(0.0, 0.05, 0.0), view, 3.0);
    // Rings catch the cloud as a dull sheen, never a glint brighter than the sky in the water.
    gl_FragColor = vec4(min(light * 0.05, vec3(0.6)), clamp(rings, 0.0, 1.0) * mask * uAlpha);
    #include <colorspace_fragment>
  }
`

/** How much of the daylight a streak or a splash gives back toward the lens. */
const DROP_GAIN = 0.16
const SPLASH_GAIN = 0.22

declare global {
  interface Window {
    /** For checks: the rain's material and meshes. */
    bodycamTrenchRain?: { drops: THREE.ShaderMaterial; streaks: THREE.Mesh; splashes: THREE.Mesh }
  }
}

function createRain(ctx: TrenchContext) {
  const { scene, settings, state } = ctx
  const budget = BUDGET[tier(settings.quality, matchMedia('(pointer: coarse)').matches)]
  const root = new THREE.Group()
  root.name = 'Rain'
  const lights = createFieldLights(scene)
  const disposables: { dispose(): void }[] = []

  // ---- streaks
  const quad = new THREE.InstancedBufferGeometry()
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3))
  quad.setIndex([0, 1, 2, 2, 1, 3])
  const seeds = new Float32Array(budget.drops * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  quad.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  quad.instanceCount = budget.drops
  const dropLights = fieldLightUniforms()
  const drops = new THREE.ShaderMaterial({
    vertexShader: DROP_VERTEX, fragmentShader: DROP_FRAGMENT,
    uniforms: {
      ...dropLights,
      uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...RAIN.box) },
      uVel: { value: new THREE.Vector3(0, -RAIN.fall, 0) }, uStreak: { value: RAIN.streak }, uWidth: { value: 0.0028 },
      uAlpha: { value: 1 }, uGain: { value: DROP_GAIN },
    },
    // Which way round a streak's card faces depends on the wind and the view: draw both.
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
  const streaks = new THREE.Mesh(quad, drops)
  streaks.frustumCulled = false
  streaks.renderOrder = 5
  streaks.name = 'Rain streaks'
  root.add(streaks)
  disposables.push(quad, drops)

  // ---- splashes round the feet
  const splashGeometry = new THREE.InstancedBufferGeometry()
  splashGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3))
  splashGeometry.setIndex([0, 1, 2, 2, 1, 3])
  const spots = new Float32Array(budget.splashes * 4)
  const spotAttr = new THREE.InstancedBufferAttribute(spots, 4)
  spotAttr.setUsage(THREE.DynamicDrawUsage)
  splashGeometry.setAttribute('spot', spotAttr)
  splashGeometry.instanceCount = budget.splashes
  const splashLights = fieldLightUniforms()
  const splashMaterial = new THREE.ShaderMaterial({
    vertexShader: SPLASH_VERTEX, fragmentShader: SPLASH_FRAGMENT,
    uniforms: { ...splashLights, uAlpha: { value: 1 }, uGain: { value: SPLASH_GAIN } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  const splashes = new THREE.Mesh(splashGeometry, splashMaterial)
  splashes.frustumCulled = false
  splashes.renderOrder = 5
  splashes.name = 'Rain splashes'
  root.add(splashes)
  disposables.push(splashGeometry, splashMaterial)
  const life = new Float32Array(budget.splashes).map(() => Math.random() * 0.2)
  const LIFE = 0.2
  const place = (i: number, eye: THREE.Vector3) => {
    const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 4.5
    const x = eye.x + Math.cos(a) * r, z = eye.z + Math.sin(a) * r
    // In the trench, on the boards or the mud; up on the parapet's bags; or out on the field.
    const lx = localX(x)
    const y = inTrench(lx, z) ? floorAt(lx, z) + 0.005
      : Math.abs(lx) < 4 ? 2.0 + 0.62 * Math.random() ** 3 : state.assault.field.height(x, z) + 0.005
    spots.set([x, y, z, 0], i * 4)
  }

  // ---- rings on the pools
  const rippleLights = fieldLightUniforms()
  const rippleUniforms = { ...rippleLights, uTime: { value: 0 }, uAlpha: { value: 1 }, uMask: { value: null as THREE.Texture | null } }
  const ripples: THREE.Mesh[] = []
  if (budget.ripples) {
    // Every puddle mesh of every copy of the line (and the flooded shell
    // holes) gets a ring layer as its child, so it shows and hides with the
    // stretch it lies in and moves with its field strip.
    const pools: THREE.Mesh[] = []
    scene.traverse(o => {
      const pool = o as THREE.Mesh
      if (pool.isMesh && !(pool as THREE.InstancedMesh).isInstancedMesh &&
        (pool.material as THREE.Material | undefined)?.name === 'Standing water') pools.push(pool)
    })
    const mask = pools.length ? (pools[0].material as THREE.MeshStandardMaterial).alphaMap : null
    if (mask) {
      const material = new THREE.ShaderMaterial({
        vertexShader: RIPPLE_VERTEX, fragmentShader: RIPPLE_FRAGMENT,
        uniforms: { ...rippleUniforms, uMask: { value: mask } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      })
      disposables.push(material)
      for (const pool of pools) {
        const ring = new THREE.Mesh(pool.geometry, material)
        ring.renderOrder = 2
        ring.name = 'Rain rings'
        pool.add(ring)
        ripples.push(ring)
      }
    }
  }
  scene.add(root)
  window.bodycamTrenchRain = { drops, streaks, splashes }
  const eye = new THREE.Vector3()
  // The pools all share one set of light and time uniforms.
  const targets = [dropLights, splashLights, rippleLights]
  return {
    update(dt: number, s: TrenchState) {
      root.visible = !s.dark
      for (const ring of ripples) ring.visible = !s.dark
      if (s.dark) return
      ctx.camera.getWorldPosition(eye)
      lights.update(dt, ctx.camera, targets, s.dark)
      const t = s.time, w = wind(t), rain = rainfall(t)
      const u = drops.uniforms
      u.uTime.value = t
      u.uCenter.value.copy(eye)
      u.uVel.value.set(w.x * RAIN.carry, -RAIN.fall, w.z * RAIN.carry)
      u.uAlpha.value = 0.35 + 0.65 * rain
      // Sheets of it in a downpour, a thin drizzle between.
      quad.instanceCount = Math.max(1, Math.round(budget.drops * (0.45 + 0.55 * rain)))
      splashMaterial.uniforms.uAlpha.value = 0.6 + 0.4 * rain
      rippleUniforms.uTime.value = t
      rippleUniforms.uAlpha.value = 0.5 + 0.5 * rain
      for (let i = 0; i < life.length; i++) {
        life[i] += dt
        if (life[i] >= LIFE) {
          life[i] = -Math.random() * 0.25 * (1.4 - rain)
          place(i, eye)
        }
        spots[i * 4 + 3] = life[i] < 0 ? 1 : life[i] / LIFE
      }
      spotAttr.needsUpdate = true
    },
    dispose() {
      scene.remove(root)
      for (const ring of ripples) ring.removeFromParent()
      delete window.bodycamTrenchRain
      for (const d of disposables) d.dispose()
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let rain: ReturnType<typeof createRain> | undefined
  api.register({
    // After the lamp (40) has aimed, so the drops in its beam light up this frame.
    order: 45,
    onInit(ctx) { rain = createRain(ctx) },
    onUpdate(dt, state) { rain?.update(dt, state) },
    dispose() {
      rain?.dispose()
      rain = undefined
    },
  })
}
