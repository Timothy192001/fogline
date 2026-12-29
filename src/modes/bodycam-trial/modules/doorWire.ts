import * as THREE from 'three'
import { FILTER, WIRE, fitDoorWire, insertSheet, strandHalf, type MeshData } from '../doorWire.ts'

// Structural subset of the trial registry, so this file builds without it.
interface WireHooks {
  order: number
  onUpdate(dt: number): void
  dispose(): void
}

interface WireHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  register(hooks: WireHooks): void
}

/** Names the asylum module gives its hall and merged sheets. */
const HOST = { hall: 'Asylum corridor', glass: 'Asylum glass', wood: 'Asylum wood' } as const

const f = (x: number) => x.toFixed(6)

// GLSL twins of strandCoverage(), wireCoverage() and wireOpacity() in
// ../doorWire.ts, with each footprint from fwidth() instead of a number.
// Weathering only ever thins wire or takes it away, so the filtering bounds
// tested there still hold here.
const functions = /* glsl */ `
  varying vec2 vWire;
  flat varying vec4 vPane;
  flat varying float vSeed;
  varying vec3 vWireU;
  varying vec3 vWireV;
  #define WIRE_ACROSS ${f(WIRE.across)}
  #define WIRE_TALL ${f(WIRE.tall)}
  #define WIRE_HALF ${f(strandHalf)}
  #define WIRE_KNUCKLE ${f(WIRE.knuckle)}
  #define WIRE_ROD_HALF ${f(WIRE.gauge * WIRE.rod / 2)}
  #define WIRE_RESOLVED ${f(FILTER.resolved)}
  #define WIRE_SETTLED ${f(FILTER.settled)}
  #define WIRE_DARK_FROM ${f(FILTER.dark[0])}
  #define WIRE_DARK_TO ${f(FILTER.dark[1])}
  #define WIRE_VEIL ${f(FILTER.veil)}
  #define WIRE_DIM ${f(FILTER.dim)}

  float wirePulses(float y, float duty) {
    float whole = floor(y);
    return whole * duty + min(y - whole, duty);
  }
  float wireStrand(float x, float hw, float footprint, float fade) {
    float duty = min(1.0, 2.0 * hw);
    float fp = max(footprint, 1e-4);
    float y = x + hw;
    float box = clamp((wirePulses(y + 0.5 * fp, duty) - wirePulses(y - 0.5 * fp, duty)) / fp, 0.0, 1.0);
    return mix(box, duty, fade);
  }
  float wireOverlap(float edge, float m, float low, float high) {
    return max(0.0, min(high, edge + 0.5 * m) - max(low, edge - 0.5 * m)) / m;
  }
  float wireHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wireNoise(vec2 p) {
    vec2 i = floor(p), t = fract(p);
    t = t * t * (3.0 - 2.0 * t);
    return mix(mix(wireHash(i), wireHash(i + vec2(1.0, 0.0)), t.x),
      mix(wireHash(i + vec2(0.0, 1.0)), wireHash(i + 1.0), t.x), t.y);
  }
`

/** Fills in albedo and alpha, and leaves `wireRough`, `wireMetal` and
 * `wireTilt` for the later roughness, metalness and normal chunks. */
const surface = /* glsl */ `
  vec2 wp = vWire;
  float phase = vSeed;
  float a = wp.x / WIRE_ACROSS + wp.y / WIRE_TALL + phase;
  float b = wp.x / WIRE_ACROSS - wp.y / WIRE_TALL + phase;
  float fa = fwidth(a), fb = fwidth(b);
  float footprint = max(fa, fb);
  float fade = smoothstep(WIRE_RESOLVED, WIRE_SETTLED, footprint);
  float metres = max(max(fwidth(wp.x), fwidth(wp.y)), 1e-6);

  // Weathering, all at least a few centimetres across so it never aliases:
  // oxide blooms, worse where water stands on the bottom rail.
  vec2 wn = wp * 6.0 + vSeed * 37.0;
  float blotch = 0.65 * wireNoise(wn) + 0.35 * wireNoise(wn * 3.7 + 11.0);
  float sill = 1.0 - smoothstep(0.0, 0.1, wp.y - vPane.y);
  float rust = clamp(smoothstep(0.5, 0.8, blotch) + 0.6 * sill * blotch, 0.0, 1.0);
  float thin = 1.0 - 0.22 * rust;
  float hw = WIRE_HALF * thin;

  // Both families settle together even on an oblique pane. Otherwise one
  // diagonal can remain visible as stripes when the other has disappeared.
  float ca = wireStrand(a, hw, fa, fade), cb = wireStrand(b, hw, fb, fade);
  float mesh = ca + cb - ca * cb;
  float tear = 0.0;
  #ifndef WIRE_LITE
    mesh = max(mesh, wireStrand(a, hw * WIRE_KNUCKLE, fa, fade) * wireStrand(b, hw * WIRE_KNUCKLE, fb, fade));
    // Now and then a pane has been jemmied: a ragged hole of cut strands.
    // No branch: fwidth() must run in uniform control flow.
    vec2 holeId = vPane.xy * 13.1 + vSeed * 5.3;
    vec2 holeAt = mix(vPane.xy, vPane.zw, 0.25 + 0.5 * vec2(wireHash(holeId + 1.7), wireHash(holeId + 3.1)));
    float holeSize = 0.022 + 0.03 * wireHash(holeId + 5.9);
    float holeEdge = length((wp - holeAt) * vec2(1.0, 0.8)) + 0.014 * (wireNoise(wp * 45.0 + vSeed * 9.0) - 0.5);
    tear = step(wireHash(holeId), 0.3) * (1.0 - smoothstep(holeSize - fwidth(holeEdge) - 0.0015, holeSize, holeEdge));
  #endif
  mesh *= 1.0 - tear;

  float edge = min(min(wp.x - vPane.x, vPane.z - wp.x), min(wp.y - vPane.y, vPane.w - wp.y));
  float rod = wireOverlap(edge, metres, 0.0, 2.0 * WIRE_ROD_HALF);
  float inside = wireOverlap(edge, metres, WIRE_ROD_HALF, 1e3);
  float coverage = min(1.0, max(rod, mesh * inside));
  float alpha = coverage * mix(1.0, WIRE_VEIL, fade) * (1.0 - WIRE_DIM * smoothstep(WIRE_DARK_FROM, WIRE_DARK_TO, footprint));
  if (alpha < 0.002) discard;

  // Dull galvanising going to oxide, each strand run a slightly different
  // shade. The per-run shade would flicker once runs shrink under a pixel,
  // so it fades with the detail.
  float run = wireHash(floor(vec2(a, b) + 0.5) + vSeed);
  vec3 tone = mix(vec3(0.3, 0.295, 0.28), vec3(0.15, 0.072, 0.034), rust);
  tone *= mix(1.0, 0.82 + 0.36 * run, 1.0 - fade);
  tone = mix(tone, tone * 0.7, rod * (1.0 - inside));
  diffuseColor.rgb *= tone;
  diffuseColor.a *= alpha;
  float wireRough = mix(0.36, 0.86, rust);
  float wireMetal = mix(0.78, 0.15, rust);

  // Round wire: lean the normal across whichever strand is nearest so the
  // beam slides along it. Only once a strand is a few pixels wide; thinner
  // than that the curve would sparkle, so its spread goes into roughness.
  vec2 wireTilt = vec2(0.0);
  #ifndef WIRE_LITE
    float da = a - floor(a + 0.5), db = b - floor(b + 0.5);
    bool family = abs(da) < abs(db);
    float off = clamp((family ? da : db) / hw, -1.0, 1.0);
    vec2 across = normalize(family ? vec2(1.0 / WIRE_ACROSS, 1.0 / WIRE_TALL) : vec2(1.0 / WIRE_ACROSS, -1.0 / WIRE_TALL));
    float pixels = 2.0 * hw / max(family ? fa : fb, 1e-4);
    float bend = smoothstep(1.2, 3.5, pixels) * (1.0 - fade) * (1.0 - rod);
    wireTilt = across * off * 0.85 * bend;
    wireRough = mix(max(wireRough, 0.62), wireRough, bend);
  #else
    wireRough = max(wireRough, 0.6);
  #endif
`

// The asylum meters its spot hotspot the same way so the screen sits at the
// same exposure as the door it is fixed to.
function meterBeam(source: string) {
  return source
    .replace('#include <lights_pars_begin>', /* glsl */ `
      #include <lights_pars_begin>
      #if NUM_SPOT_LIGHTS > 0
        void wireSpot(const in SpotLight lamp, const in vec3 p, out IncidentLight light) {
          getSpotLightInfo(lamp, p, light);
          vec3 delta = lamp.position - p;
          float knee = 3.0 + 0.7 * dot(delta, delta);
          float peak = max3(light.color);
          float excess = max(peak - knee, 0.0);
          light.color *= (knee + 3.0 * excess / (3.0 + excess)) / max(knee, peak);
        }
      #endif
    `)
    .replace('#include <lights_fragment_begin>', /* glsl */ `
      #define getSpotLightInfo wireSpot
      #include <lights_fragment_begin>
      #undef getSpotLightInfo
    `)
}

function wireMaterial(lite: boolean) {
  const material = new THREE.MeshStandardMaterial({
    name: 'door wire', color: 0xffffff, transparent: true, depthWrite: false,
    // A hair proud of the glass in depth as well as in space.
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  })
  if (lite) material.defines = { ...material.defines, WIRE_LITE: '' }
  material.customProgramCacheKey = () => `bodycam-door-wire${lite ? '-lite' : ''}`
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec2 wireCoord;
        attribute vec4 wirePane;
        attribute vec3 wireAcross;
        attribute vec3 wireRise;
        attribute float wireSeed;
        varying vec2 vWire;
        // Constant per pane. Tiny perspective interpolation errors would
        // otherwise change the weathering hash as the camera moves.
        flat varying vec4 vPane;
        flat varying float vSeed;
        varying vec3 vWireU;
        varying vec3 vWireV;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vWire = wireCoord;
        vPane = wirePane;
        vSeed = wireSeed;
        vWireU = normalize(normalMatrix * wireAcross);
        vWireV = normalize(normalMatrix * wireRise);`)
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', `#include <common>\n${functions}`)
      .replace('#include <map_fragment>', surface)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wireRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = wireMetal;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        normal = normalize(normal * sqrt(max(0.0, 1.0 - dot(wireTilt, wireTilt)))
          + normalize(vWireU) * wireTilt.x + normalize(vWireV) * wireTilt.y);
      `)
  }
  return material
}

/** Mesh data in `space`'s local frame, whatever frame it was built in. */
function meshData(mesh: THREE.Mesh, space: THREE.Object3D): MeshData {
  const position = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.index?.array ?? null
  space.updateWorldMatrix(true, false)
  mesh.updateWorldMatrix(true, false)
  const relative = new THREE.Matrix4().copy(space.matrixWorld).invert().multiply(mesh.matrixWorld)
  if (position instanceof THREE.BufferAttribute && position.itemSize === 3 && relative.equals(new THREE.Matrix4())) {
    return { position: position.array, index }
  }
  const moved = new Float32Array(position.count * 3)
  const p = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) p.fromBufferAttribute(position, i).applyMatrix4(relative).toArray(moved, i * 3)
  return { position: moved, index }
}

/** Bumps whenever the positions are rewritten in place. */
function stamp(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  if (!position) return -1
  return position instanceof THREE.InterleavedBufferAttribute ? position.data.version : position.version
}

function inScene(node: THREE.Object3D, scene: THREE.Scene) {
  for (let o: THREE.Object3D | null = node; o; o = o.parent) if (o === scene) return true
  return false
}

function buildInserts(glass: THREE.Mesh, wood: THREE.Mesh | null, lite: boolean) {
  const fitted = fitDoorWire(meshData(glass, glass), wood ? meshData(wood, glass) : null)
  const sheet = insertSheet(fitted)
  if (!sheet.index.length) return null
  const geometry = new THREE.BufferGeometry()
  const attributes = [
    ['position', sheet.position, 3], ['normal', sheet.normal, 3], ['wireCoord', sheet.coord, 2],
    ['wirePane', sheet.pane, 4], ['wireAcross', sheet.across, 3], ['wireRise', sheet.rise, 3], ['wireSeed', sheet.seed, 1],
  ] as const
  for (const [name, list, size] of attributes) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
  geometry.setIndex(sheet.index)
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, wireMaterial(lite))
  mesh.name = 'Door wire inserts'
  // Lit and shadowed with the door, but it neither shades the glass it is
  // pressed against nor blocks a bullet, a sight line or the tracker.
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.userData.bodycamNoCollide = true
  mesh.raycast = () => {}
  return mesh
}

export function registerBodycamModule(api: WireHost): void {
  const { scene, camera, renderer, settings } = api
  const lite = settings.quality === 'low'
  /** The glass it was fitted to, and that glass as it was. Null mesh: the
   * hall has no far-door glass to fit, so don't keep searching it. */
  let fit: { glass: THREE.Mesh; geometry: THREE.BufferGeometry; version: number; mesh: THREE.Mesh | null } | undefined
  let search = 0, generation = 0

  function release() {
    generation++
    if (!fit) return
    const { mesh } = fit
    fit = undefined
    if (!mesh) return
    mesh.removeFromParent()
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
  }

  function attach(glass: THREE.Mesh, wood: THREE.Mesh | null) {
    const built = buildInserts(glass, wood, lite)
    const geometry = glass.geometry
    fit = { glass, geometry, version: stamp(geometry), mesh: built }
    if (!built) return
    const ticket = ++generation
    // Compile off to the side, then hang it on the glass: it moves with the
    // leaves and leaves with the hall.
    renderer.compileAsync(built, camera, scene).catch(() => {}).then(() => {
      if (ticket === generation && fit?.mesh === built && inScene(glass, scene)) glass.add(built)
    })
  }

  api.register({
    order: 60,
    onUpdate(dt) {
      if (fit) {
        const { glass, geometry, version } = fit
        // The host hall went, or its glass was rebuilt: drop the inserts.
        if (inScene(glass, scene) && glass.geometry === geometry && stamp(geometry) === version) return
        release()
      }
      search -= dt
      if (search > 0) return
      search = 0.25
      const hall = scene.getObjectByName(HOST.hall)
      const glass = hall?.getObjectByName(HOST.glass)
      if (!hall || !(glass instanceof THREE.Mesh) || !glass.geometry.getAttribute('position')) return
      const wood = hall.getObjectByName(HOST.wood)
      attach(glass, wood instanceof THREE.Mesh ? wood : null)
    },
    dispose() {
      release()
    },
  })
}
