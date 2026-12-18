// Graphics pass (Dec 11, GRAPHICS_PLAN.md): the look of the line, kept in one place so the Fogline plan chat's
// gameplay work and this rarely touch the same lines.
//
// - Surfaces: the shared map materials (revetment planks, timber, sandbags, mud) get Poly Haven (CC0) 1K photo
//   sets with normal, roughness and ambient-occlusion maps (public/textures/hd_*), on every quality tier but low.
// - Wet: rain soaks everything a little darker and glossier, and puddles gather in the low, flat parts of the mud
//   (world-space noise), mirror-smooth so the fires, lamps and flares shine in them.
// - Sky: drives the sky dome's clock (drifting clouds, twinkling stars), the warm glow of the burning line far off
//   and artillery flashes on the horizon that light the cloud base and, faintly, the field.
import * as THREE from 'three'
import type { Stage } from '../engine/stage.ts'
import { outsideHeight, type MapBuild } from './map.ts'
import { stylePeople, type peopleUniforms } from './look-people.ts'
import { Glows } from './look-glow.ts'
import { terrainGround, placeFieldKit } from './terrain.ts'
import { PASS2, tuneAtmosphere, placePuddles, placeKit2 } from './pass2.ts'
import { settings } from '../engine/settings.ts'

export const LOOK = {
  /** How wet everything is in the rain (0..1): darker and glossier. */
  wet: 0.65,
  /** Share of the flat mud under water (0..1). */
  puddles: 0.42,
  /** The burning line on the far horizon (direction x/z, brightness). */
  burn: { x: 0.35, z: -1, glow: 0.55 },
  /** Far artillery: seconds between flashes (min, max), and how bright on the clouds / the field. */
  gun: { every: [2.5, 9] as [number, number], sky: 1.6, field: 0.35 },
  /** Ground mist over no-man's-land: layers (height above the ground, opacity), colour (moonlit), drift (m/s). */
  /** Wait before the photo textures start loading (ms). */
  texDelayMs: 3000,
  mist: { layers: [[0.35, 0.3], [1.1, 0.2], [2.6, 0.12]] as [number, number][], color: PASS2.mist, drift: 0.6, from: -4, to: -175, half: 150 },
}

/** The ground height of no-man's-land baked into a small texture (8 bits over -4..+4 m), so the mist can fade
 *  softly where the ground meets it instead of cutting a hard line through it. */
let groundTex: THREE.DataTexture | null = null
function groundHeightTexture(): THREE.DataTexture {
  if (groundTex) return groundTex
  const M = LOOK.mist, W = 512, H = 256
  const data = new Uint8Array(W * H * 4)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = -M.half + (i + 0.5) / W * M.half * 2
    const z = M.to + (j + 0.5) / H * (M.from - M.to)
    const v = Math.max(0, Math.min(255, Math.round((outsideHeight(x, z) + 4) / 8 * 255)))
    data.set([v, v, v, 255], (j * W + i) * 4)
  }
  groundTex = new THREE.DataTexture(data, W, H)
  groundTex.magFilter = groundTex.minFilter = THREE.LinearFilter
  groundTex.needsUpdate = true
  return groundTex
}

/** A sheet of mist hugging the ground of no-man's-land at height h (a grid, so craters never cut through it). */
function mistSheet(h: number, opacity: number, seed: number, uTime: { value: number }, uFlash: { value: number }, segX: number, segZ: number): THREE.Mesh {
  const M = LOOK.mist
  const g = new THREE.PlaneGeometry(M.half * 2, M.from - M.to, segX, segZ)
  g.rotateX(-Math.PI / 2)
  g.translate(0, 0, (M.from + M.to) / 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) p.setY(i, outsideHeight(p.getX(i), p.getZ(i)) + h)
  g.deleteAttribute('normal'); g.deleteAttribute('uv')
  g.computeBoundingSphere()
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color(M.color) },
      uOpacity: { value: opacity },
      uSeed: { value: seed },
      uGround: { value: groundHeightTexture() },
      uH: { value: h },
    }]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform vec3 uColor; uniform float uOpacity, uSeed, uTime, uFlash, uH;
      uniform sampler2D uGround;
      varying vec3 vW;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y); }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * n2(p); p = p * 2.07 + 3.1; a *= 0.5; } return v; }
      void main() {
        vec2 q = vW.xz * 0.035 + vec2(uSeed, uSeed * 1.7);
        vec2 drift = vec2(uTime * ${M.drift.toFixed(2)} * 0.035, uTime * 0.008);
        float a = fbm(q + drift + fbm(q * 1.7 - drift) * 0.8);
        a = smoothstep(0.3, 0.85, a);
        // soft where the ground comes up to meet the sheet (no hard line through the bumps)
        vec2 gUv = vec2((vW.x + ${M.half.toFixed(1)}) / ${(M.half * 2).toFixed(1)}, (vW.z - (${M.to.toFixed(1)})) / ${(M.from - M.to).toFixed(1)});
        float gy = texture2D(uGround, gUv).r * 8.0 - 4.0;
        a *= smoothstep(0.0, uH * 0.9, vW.y - gy);
        float camD = distance(cameraPosition.xz, vW.xz);
        a *= smoothstep(4.0, 30.0, camD); // thin out near you: mist reads at a distance, not as a sheet at your feet
        a *= 1.0 - smoothstep(${(M.from - 8).toFixed(1)}, ${M.from.toFixed(1)}, vW.z); // fade in past the wire
        a *= 1.0 - smoothstep(${(M.half - 30).toFixed(1)}, ${M.half.toFixed(1)}, abs(vW.x));
        vec3 col = uColor * (0.75 + 0.5 * n2(q * 3.0 + drift * 2.0)) + vec3(1.0, 0.7, 0.45) * uFlash * 0.6;
        gl_FragColor = vec4(col, a * uOpacity);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  mat.uniforms.uTime = uTime
  mat.uniforms.uFlash = uFlash
  const m = new THREE.Mesh(g, mat)
  m.name = 'ground-mist'
  m.renderOrder = 2
  return m
}

type Tier = 'low' | 'medium' | 'high'

interface Hd { col: THREE.Texture; nor: THREE.Texture; orm: THREE.Texture }
const loader = new THREE.TextureLoader()
const cache = new Map<string, Hd>()
function hd(name: string, like?: THREE.Texture | null): Hd {
  const key = name + (like ? `:${like.repeat.x},${like.repeat.y},${like.rotation}` : '')
  const got = cache.get(key)
  if (got) return got
  const one = (kind: string, srgb: boolean) => {
    const t = loader.load(`./textures/hd_${name}_${kind}.jpg`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
    if (like) { t.repeat.copy(like.repeat); t.rotation = like.rotation; t.offset.copy(like.offset); t.center.copy(like.center) }
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const set = { col: one('col', true), nor: one('nor', false), orm: one('orm', false) }
  cache.set(key, set)
  return set
}

/** Put a photo set on a material, keeping its tiling (the map's repeat and rotation). */
function dress(m: THREE.MeshStandardMaterial, name: string, o: { tint?: number; rough?: number; normal?: number; ao?: number; scale?: number; matte?: boolean } = {}): void {
  const like = m.map ?? m.normalMap
  const s = hd(name, like)
  if (o.scale && like) for (const t of [s.col, s.nor, s.orm]) t.repeat.set(like.repeat.x * o.scale, like.repeat.y * o.scale)
  m.map = s.col
  m.normalMap = s.nor
  m.roughnessMap = o.matte ? null : s.orm // matte: cloth, the photo's roughness is too glossy for sacking
  m.aoMap = s.orm
  m.aoMapIntensity = o.ao ?? 0.85
  m.roughness = o.rough ?? 1
  m.normalScale.set(o.normal ?? 1, o.normal ?? 1)
  if (o.tint !== undefined) m.color.setHex(o.tint)
  m.needsUpdate = true
}

/**
 * Rain-wet surfaces. `puddles` > 0 also pools water on the flat, upward-facing parts (mud).
 * The material's own onBeforeCompile (if any) still runs first.
 */
function wetten(m: THREE.MeshStandardMaterial, puddles: number, uWet: { value: number }, gloss = 1): void {
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r)
    sh.uniforms.uWet = uWet
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLookW;\nvarying vec3 vLookN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        {
          vec4 lw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lw = instanceMatrix * lw;
          #endif
          vLookW = (modelMatrix * lw).xyz;
          vLookN = normalize(mat3(modelMatrix) * objectNormal);
        }`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLookW;
        varying vec3 vLookN;
        uniform float uWet;
        float lookHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float lookNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(lookHash(i), lookHash(i + vec2(1, 0)), u.x), mix(lookHash(i + vec2(0, 1)), lookHash(i + vec2(1, 1)), u.x), u.y);
        }
        float lookPuddle() {
          float up = smoothstep(0.82, 0.97, vLookN.y);
          float n = lookNoise(vLookW.xz * 0.32) * 0.65 + lookNoise(vLookW.xz * 1.3 + 7.0) * 0.35;
          return up * smoothstep(${(1 - puddles).toFixed(3)}, ${(1 - puddles + 0.16).toFixed(3)}, n) * uWet;
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lookP = lookPuddle();
        // wet things go darker (water fills the pores), standing water darker still
        diffuseColor.rgb *= mix(1.0, 0.62, uWet * 0.8) * mix(1.0, 0.55, lookP);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, uWet * ${gloss.toFixed(2)});
        roughnessFactor = mix(roughnessFactor, 0.07, lookP);`)
      // standing water mirrors the sky less than a polished floor would (murky, rippled by the rain)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        radiance *= mix(1.0, 0.45, lookP);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n        vec3 lookGeoN = normal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, lookGeoN, lookP * 0.92));`)
  }
  const key = m.customProgramCacheKey?.bind(m)
  m.customProgramCacheKey = () => `${key ? key() : ''}|look-wet-${puddles}-${gloss}`
  m.needsUpdate = true
}

export class Look {
  // Cool sky reflection at grazing angles, broken up by the actual normal map.
  patrolMud(m: THREE.MeshStandardMaterial): void {
    const previous = m.onBeforeCompile
    const key = m.customProgramCacheKey.bind(m)
    m.customProgramCacheKey = () => key() + '|patrol'
    m.onBeforeCompile = (shader, renderer) => {
      previous.call(m, shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace('roughnessFactor = mix(roughnessFactor, 0.07, lookP)', 'roughnessFactor = mix(0.88, 0.15, smoothstep(0.16,0.56,lookP))').replace('#include <opaque_fragment>', `
        float skyEdge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        float pools = smoothstep(0.24, 0.67, lookP) * smoothstep(0.75, 0.99, vLookN.y);
        // Cooler, less mirror-like mud. Keep a broad sky streak broken up
        // by the surface normal, and ground the wall and both burning drums.
        vec2 foot=vLookW.xz;
        vec2 base=max(abs(foot-vec2(4.,-11.2))-vec2(.38,4.85),vec2(0.));
        vec2 drum=foot-(foot.y<16.?vec2(2.66,-6.85):vec2(-1.7,33.));
        float contact=(1.-smoothstep(.01,.98,dot(base,base)))*.51
                    +(1.-smoothstep(.07,.62,dot(drum,drum)))*.68;
        vec3 reflected=reflect(-normalize(vViewPosition),normal);
        float silver=max(0.,dot(reflected,mat3(viewMatrix)*normalize(vec3(-.77,.365,-1.))));
        outgoingLight += skyEdge * (vec3(.09,.155,.22) * (.04+pools*.89)
                       +vec3(.33,.46,.59)*pow(silver,44.)*(.08+pools));
        outgoingLight *= 1.-min(.76,contact);

        #include <opaque_fragment>`)
    }
    m.needsUpdate = true
  }

  private readonly uWet = { value: LOOK.wet }
  private t = 0
  private gunT = 3
  private flash = 0
  private flashDir = new THREE.Vector3(0, 0, -1)
  private sky: THREE.ShaderMaterial
  /** Extra light on the field from far gunfire (multiplier on the hemisphere light, read by game.ts). */
  fieldFlash = 0

  private readonly uTime = { value: 0 }
  private readonly uFlash = { value: 0 }
  /** Character look (graphics pass 2, look-people.ts): tune live with fogline.look.people.uRim.value etc. */
  people?: typeof peopleUniforms
  /** Haze around fires and lanterns (graphics pass 2, look-glow.ts). */
  glows?: Glows

  /** Light in the wet air around the fires and lanterns (call once the fires exist). */
  glow(scene: THREE.Scene, fires: ConstructorParameters<typeof Glows>[1], lamps: readonly THREE.Vector3[]): void {
    this.glows = new Glows(scene, fires, lamps)
  }

  constructor(stage: Stage, map: MapBuild, tier: Tier) {
    // soldiers and zombies: wool weave, mud, colder skin, moonlit edge (set before any character loads)
    if (tier !== 'low') this.people = stylePeople()
    // ground mist (2 draw calls; coarser grid on phones)
    const seg: [number, number] = tier === 'high' ? [96, 64] : [48, 32]
    LOOK.mist.layers.slice(0, tier === 'low' ? 2 : 3).forEach(([h, o], i) => stage.scene.add(mistSheet(h, o, i * 13.7, this.uTime, this.uFlash, seg[0], seg[1])))
    this.sky = stage.sky.material as THREE.ShaderMaterial
    if (!settings.daylight) tuneAtmosphere(stage.scene, this.sky, stage.hemi, stage.sun, tier) // map pass 2: dusk haze, horizon band, burn rim light
    const u = this.sky.uniforms
    u.uBurn?.value.set(LOOK.burn.x, LOOK.burn.glow, LOOK.burn.z)
    const M = map.mats as MapBuild['mats'] & { bark?: THREE.MeshStandardMaterial }
    // the photo sets start loading a few seconds in, so the squad's lighter detail models (which stream in after
    // Play and until then are drawn at full detail) get the bandwidth first; until then the old textures show
    if (tier !== 'low') setTimeout(() => {
      dress(M.planks, 'rev', { tint: 0xd8ccbc, normal: 1.2 })
      dress(M.wood, 'rev', { tint: 0xb6a690, normal: 1, scale: 2 })
      dress(M.burlap, 'sack', { tint: 0xa49478, normal: 1.8, ao: 1, scale: 1.6, rough: 1, matte: true })
      M.burlap.envMapIntensity = 0.25
      dress(M.mud, 'fmud', { tint: 0xa89a8a, normal: 1.3 })
      terrainGround(M.mud) // terrain pass (terrain.ts): wet mud in the hollows, grass patches, no visible tiling
    }, LOOK.texDelayMs)
    // terrain pass: shattered trees, broken fences, ruined farmhouses (baked in Blender), every tier (fewer on low)
    setTimeout(() => { void placeFieldKit(stage.scene, tier) }, LOOK.texDelayMs + 500)
    // map pass 2: puddle shader water, wire coils/pickets/stakes, trench sandbag slumps and braces (lazy, instanced)
    setTimeout(() => { placePuddles(stage.scene, this.sky, tier, this.uTime, this.uFlash); void placeKit2(stage.scene, tier) }, LOOK.texDelayMs + 1000)
    // standing water (crater pools, the trench sump): it was dark because the old sky was black; under the lit sky
    // it would mirror it white, so it keeps a murky, dim reflection (fires still shine in it)
    stage.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const m = mesh.material as THREE.MeshStandardMaterial
      if (m?.isMeshStandardMaterial && m.roughness < 0.2 && m.envMapIntensity > 1) { m.envMapIntensity = 0.35; m.color.multiplyScalar(0.7) }
    })
    wetten(M.mud, LOOK.puddles, this.uWet)
    for (const m of [M.planks, M.wood]) wetten(m, 0, this.uWet)
    wetten(M.burlap, 0, this.uWet, 0.15) // soaked cloth goes dark, hardly glossy
  }

  /** Rain on or off (Settings > Rain, Last Stand weather): wet fades in and dries out slowly. */
  wetTarget = LOOK.wet

  update(dt: number): void {
    this.t += dt
    this.glows?.update(dt)
    this.uWet.value += (this.wetTarget - this.uWet.value) * Math.min(1, dt * 0.05)
    const u = this.sky.uniforms
    u.uTime.value = this.t
    // far artillery: a quick double flash somewhere along the enemy's horizon
    this.gunT -= dt
    if (this.gunT <= 0) {
      const [a, b] = LOOK.gun.every
      this.gunT = a + Math.random() * (b - a)
      this.flash = 0.6 + Math.random() * 0.6
      const ang = (Math.random() - 0.5) * 2.2
      this.flashDir.set(Math.sin(ang), 0, -Math.cos(ang))
    }
    const f = this.flash > 0 ? this.flash * (0.55 + 0.45 * Math.abs(Math.sin(this.flash * 31))) : 0
    this.flash = Math.max(0, this.flash - dt * 2.2)
    u.uFlash?.value.set(this.flashDir.x, 0, this.flashDir.z, f * LOOK.gun.sky)
    this.fieldFlash = f * LOOK.gun.field
    this.uTime.value = this.t
    this.uFlash.value = this.fieldFlash
  }
}
