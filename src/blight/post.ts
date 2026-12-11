// The Blighthold frame (Steps 21-23): how the world reaches the screen on each tier.
//  - Low: drawn straight to the screen (the renderer tone maps), no extra passes.
//  - Medium: into a half-float buffer, then tone map (OutputPass), then FXAA.
//  - High: into a 4x MSAA buffer, then tone map.
//  - Ultra: into an 8x MSAA buffer, then tone map and a gentle sharpen.
// Thin alpha-cut things (mail rings, hair cards, grass) use alpha-to-coverage on the MSAA tiers and a plain alpha
// test elsewhere (`cutout`), so they don't crawl. Later steps add their passes here (AO in 22, bloom and grade in 23).
// Review note: the plan asked for TAA on Ultra. three.js has no motion vectors for skinned meshes, so true TAA
// ghosts on moving people. Ultra uses 8x MSAA plus sharpening instead (see BLIGHTHOLD_PROGRESS Step 21).
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { BlightBloomPass, GradeShader, GRADES, mixGrade, setGrade, type Grade, type Moment } from './grade.ts'
import type { TierDef } from './tiers.ts'

export const POSTFX = {
  /** MSAA samples on High and Ultra. */
  msaa: { high: 4, ultra: 8 } as Record<string, number>,
  /** Ultra sharpen strength (0 = off): undoes the slight softness of 8x MSAA on fine detail. */
  sharpen: 0,
}

/** Screen-space ambient occlusion (Step 22, High/Ultra): small radius, for contact detail only. */
export const AO = {
  radius: 0.25,
  distanceExponent: 1,
  thickness: 1,
  scale: 3,
  samples: 16,
  /** How strongly it darkens ambient light (0..1). Direct light (moon, fires) is never touched. */
  strength: 0.9,
}

/** Shared uniforms (array values are shared by every built-in material, like the fog ones). */
export const AO_UNIFORMS = {
  bfAoTex: { value: [null as THREE.Texture | null] },
  bfAoParams: { value: [new THREE.Vector4(0, 0, 0, 0)] }, // 1/width, 1/height, strength (0 = off)
}

let aoInstalled = false
/** Make every lit built-in material take screen AO on its ambient light only (once per page, before compiling). */
export function installAo(): void {
  if (aoInstalled) return
  aoInstalled = true
  const C = THREE.ShaderChunk as Record<string, string>
  C.aomap_pars_fragment = C.aomap_pars_fragment + `
    uniform sampler2D bfAoTex[1];
    uniform vec4 bfAoParams[1];`
  C.aomap_fragment = C.aomap_fragment + `
    if (bfAoParams[0].z > 0.0) {
      float bfAo = mix(1.0, texture2D(bfAoTex[0], gl_FragCoord.xy * bfAoParams[0].xy).r, bfAoParams[0].z);
      reflectedLight.indirectDiffuse *= bfAo;
      #if defined( STANDARD )
        float bfNV = saturate(dot(geometryNormal, geometryViewDir));
        reflectedLight.indirectSpecular *= computeSpecularOcclusion(bfNV, bfAo, material.roughness);
      #endif
    }`
  for (const lib of Object.values(THREE.ShaderLib)) {
    if (lib.fragmentShader.includes('#include <aomap_fragment>')) Object.assign(lib.uniforms, AO_UNIFORMS)
  }
}

export type AaMode = 'none' | 'fxaa' | 'msaa' | 'taa'

/** The anti-aliasing in use right now (for materials made later: `cutout(m, liveAa)`). */
export let liveAa: AaMode = 'none'

/** `?aa=none|fxaa|msaa` overrides the tier's anti-aliasing (comparisons). */
export function aaFor(tier: TierDef, search = typeof location === 'undefined' ? '' : location.search): AaMode {
  const q = new URLSearchParams(search).get('aa') as AaMode | null
  if (q === 'none' || q === 'fxaa' || q === 'msaa') return q
  return tier.post.aa
}

/** Set an alpha-cut material (mail, hair cards, grass) up for the tier's anti-aliasing. */
export function cutout(m: THREE.Material, aa: AaMode, threshold = 0.5): void {
  const msaa = aa === 'msaa' || aa === 'taa'
  // with MSAA the raw alpha becomes coverage (a 30% strand covers 30% of the samples: soft, stable). three's own
  // alpha-to-coverage path sharpens alpha around alphaTest, which brings the crawl back, so alphaTest stays 0 there
  m.alphaTest = msaa ? 0 : threshold
  m.alphaToCoverage = msaa
  m.transparent = false
  m.needsUpdate = true
}

const SharpenShader = {
  name: 'BlightSharpen',
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, uTexel: { value: new THREE.Vector2() }, uAmount: { value: 0.25 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uAmount; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb
             + texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb;
      // contrast-adaptive: sharpen less where the local contrast is already high (no halos on edges)
      vec3 mn = min(c, min(n * 0.25, c)), mx = max(c, n * 0.25);
      float adapt = 1.0 - clamp(length(mx - mn) * 4.0, 0.0, 1.0);
      gl_FragColor = vec4(c + (c - n * 0.25) * uAmount * 4.0 * adapt, 1.0);
    }`,
}

export class BlightPost {
  readonly aa: AaMode
  private composer: EffectComposer | null = null
  private render: RenderPass | null = null
  private fxaa: ShaderPass | null = null
  private gtao: GTAOPass | null = null
  private sharpen: ShaderPass | null = null
  private bloom: BlightBloomPass | null = null
  private grade: ShaderPass | null = null
  private dof: BokehPass | null = null
  private grain = false
  /** The colour grade moment; changes blend over `gradeSeconds`. */
  moment: Moment = 'night'
  private from: Grade = GRADES.night
  private blendT = 1
  private lastT = 0
  gradeSeconds = 3
  /** ?grade=0 / ?bloom=0 turn those off (comparisons). */
  private q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
  private size = new THREE.Vector2()
  private pr = 0
  private renderer: THREE.WebGLRenderer

  constructor(renderer: THREE.WebGLRenderer, tier: TierDef, tierName: string) {
    this.renderer = renderer
    this.aa = aaFor(tier)
    liveAa = this.aa
    if (tierName === 'low' && this.aa === 'none') return // straight to the screen
    const samples = this.aa === 'msaa' || this.aa === 'taa' ? POSTFX.msaa[tierName] ?? 4 : 0
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples })
    this.composer = new EffectComposer(renderer, rt)
    this.render = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera())
    if (tier.post.ao) {
      // AO first: its own depth/normal pass, then AO + denoise into its buffers; the world pass reads the result
      this.gtao = new GTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 1, 1)
      // only solid surfaces go into the AO depth pass: sprites, glow decals, puddles and the sky would print
      // dark boxes into the AO where they sit
      const g = this.gtao as unknown as { scene: THREE.Scene; _visibilityCache: Map<THREE.Object3D, boolean>; overrideVisibility: () => void }
      g.overrideVisibility = () => {
        g.scene.traverse((o) => {
          g._visibilityCache.set(o, o.visible)
          const m = (o as THREE.Mesh).material as THREE.Material | undefined
          if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite || o.name === 'sky' || o.userData.noAo || (m && !Array.isArray(m) && (m.transparent || m.blending === THREE.AdditiveBlending))) o.visible = false
        })
      }
      this.gtao.updateGtaoMaterial({ radius: AO.radius, distanceExponent: AO.distanceExponent, thickness: AO.thickness, scale: AO.scale, samples: AO.samples })
      // ?aoview shows the AO buffer itself (checks); normally it only feeds the materials
      this.gtao.output = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).has('aoview') ? GTAOPass.OUTPUT.Denoise : GTAOPass.OUTPUT.Off
      this.composer.addPass(this.gtao)
      // the normal/depth pass is a full scene render, and every scene render redraws the shadow maps: let it draw
      // them, then hold them for the main render of the same frame (draw() restores autoUpdate). Halves shadow cost.
      const gtao = this.gtao, gRender = gtao.render.bind(gtao)
      gtao.render = (...a: Parameters<GTAOPass['render']>) => { gRender(...a); this.renderer.shadowMap.autoUpdate = false }
    }
    if (!this.gtao || this.gtao.output === GTAOPass.OUTPUT.Off) this.composer.addPass(this.render)
    // depth of field: only the Close-up Bench turns it on (draw(..., { focus }))
    this.dof = new BokehPass(new THREE.Scene(), new THREE.PerspectiveCamera(), { focus: 1, aperture: 0.002, maxblur: 0.008 })
    this.dof.enabled = false
    this.composer.addPass(this.dof)
    if (tier.post.bloom && this.q.get('bloom') !== '0') { this.bloom = new BlightBloomPass(); this.composer.addPass(this.bloom) }
    this.composer.addPass(new OutputPass())
    this.grain = tier.post.grain
    if (this.q.get('grade') !== '0') { this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade) }
    if (this.aa === 'fxaa') { this.fxaa = new ShaderPass(FXAAShader); this.composer.addPass(this.fxaa) }
    if (tierName === 'ultra' && POSTFX.sharpen > 0) { this.sharpen = new ShaderPass(SharpenShader); this.composer.addPass(this.sharpen) }
  }

  /** Set false to compare without AO (?ao=0 does the same). */
  aoOn = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('ao') !== '0'

  /** True when the frame goes through buffers (not straight to the screen). */
  get active(): boolean { return !!this.composer }

  /** Change the colour grade moment (blends over gradeSeconds). */
  setMoment(m: Moment): void {
    if (m === this.moment) return
    this.from = this.currentGrade()
    this.moment = m
    this.blendT = 0
  }

  private currentGrade(): Grade { return mixGrade(this.from, GRADES[this.moment], Math.min(1, this.blendT)) }

  draw(scene: THREE.Scene, camera: THREE.Camera, opts: { focus?: number } = {}): void {
    const r = this.renderer
    if (!this.composer || !this.render) { r.render(scene, camera); return }
    r.getSize(this.size)
    const pr = r.getPixelRatio()
    const c = this.composer
    if (pr !== this.pr || this.size.x !== (c as unknown as { _width: number })._width || this.size.y !== (c as unknown as { _height: number })._height) {
      this.pr = pr
      c.setPixelRatio(pr)
      c.setSize(this.size.x, this.size.y)
    }
    const w = this.size.x * pr, h = this.size.y * pr
    if (this.fxaa) this.fxaa.uniforms.resolution.value.set(1 / w, 1 / h)
    if (this.sharpen) { this.sharpen.uniforms.uTexel.value.set(1 / w, 1 / h); this.sharpen.uniforms.uAmount.value = POSTFX.sharpen }
    this.render.scene = scene
    this.render.camera = camera
    const now = performance.now() / 1000, dt = this.lastT ? Math.min(0.1, now - this.lastT) : 0
    this.lastT = now
    this.blendT += dt / this.gradeSeconds
    if (this.grade) {
      setGrade(this.grade.uniforms, this.currentGrade(), this.grain)
      this.grade.uniforms.uTime.value = now
      this.grade.uniforms.uAspect.value = w / h
      this.grade.uniforms.uRes.value.set(w, h)
    }
    if (this.dof) {
      this.dof.enabled = opts.focus !== undefined
      if (this.dof.enabled) {
        this.dof.scene = scene
        this.dof.camera = camera
        ;(this.dof.uniforms as Record<string, THREE.IUniform>).focus.value = opts.focus
      }
    }
    if (this.gtao) {
      this.gtao.scene = scene
      this.gtao.camera = camera
      AO_UNIFORMS.bfAoTex.value[0] = this.gtao.pdRenderTarget.texture
      AO_UNIFORMS.bfAoParams.value[0].set(1 / w, 1 / h, this.aoOn ? AO.strength : 0, 0)
    }
    const autoShadows = r.shadowMap.autoUpdate
    c.render()
    r.shadowMap.autoUpdate = autoShadows
  }

  dispose(): void {
    AO_UNIFORMS.bfAoParams.value[0].set(0, 0, 0, 0)
    AO_UNIFORMS.bfAoTex.value[0] = null
    if (!this.composer) return
    this.composer.renderTarget1.dispose()
    this.composer.renderTarget2.dispose()
    for (const p of this.composer.passes) (p as unknown as { dispose?: () => void }).dispose?.()
    this.composer = null
  }
}
