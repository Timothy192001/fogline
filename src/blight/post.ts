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
import type { TierDef } from './tiers.ts'

export const POSTFX = {
  /** MSAA samples on High and Ultra. */
  msaa: { high: 4, ultra: 8 } as Record<string, number>,
  /** Ultra sharpen strength (0 = off): undoes the slight softness of 8x MSAA on fine detail. */
  sharpen: 0,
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
  private sharpen: ShaderPass | null = null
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
    this.composer.addPass(this.render)
    this.composer.addPass(new OutputPass())
    if (this.aa === 'fxaa') { this.fxaa = new ShaderPass(FXAAShader); this.composer.addPass(this.fxaa) }
    if (tierName === 'ultra' && POSTFX.sharpen > 0) { this.sharpen = new ShaderPass(SharpenShader); this.composer.addPass(this.sharpen) }
  }

  /** True when the frame goes through buffers (not straight to the screen). */
  get active(): boolean { return !!this.composer }

  draw(scene: THREE.Scene, camera: THREE.Camera): void {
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
    c.render()
  }

  dispose(): void {
    if (!this.composer) return
    this.composer.renderTarget1.dispose()
    this.composer.renderTarget2.dispose()
    for (const p of this.composer.passes) (p as unknown as { dispose?: () => void }).dispose?.()
    this.composer = null
  }
}
