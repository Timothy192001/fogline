// Screen effects drawn over the finished frame: glow around fires, lanterns and muzzle flashes (bloom),
// a cold-night colour grade, darkened screen edges and light film grain.
// Cheap by design for phones: the glow is worked out on a small copy of the frame (a quarter or an eighth
// of the pixels), and on the 'low' quality tier everything here is skipped and the frame is drawn as before.
// The world is drawn into the buffer exactly as it would be drawn to the screen (same ACES curve, same sRGB
// colours, same blending of fire, smoke and rain), so with the effects at zero the picture is unchanged.
import * as THREE from 'three'

export type PostTier = 'low' | 'medium' | 'high'

/** Tuning, all in one place. */
export const POST = {
  /** Screen brightness (0..1) above which things start to glow. */
  threshold: 0.72,
  /** Soft start of the glow below the threshold (0 = hard edge). */
  knee: 0.15,
  /** How strong the glow is. */
  bloom: 0.7,
  /** Edge darkening, 0..1. */
  vignette: 0.3,
  /** Film grain strength (mostly in the dark parts). */
  grain: 0.045,
  /** 0..1: shadows towards cold green-grey, highlights keep their warm colour. */
  grade: 0.55,
  /** Graphics pass: unsharp mask on the finished frame (crisper edges, mud and cloth detail). */
  sharpen: 0.35,
  /** Graphics pass: gentle filmic S-curve (deeper blacks, brighter fire) 0..1. */
  contrast: 0.22,
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`

// soft-threshold: keep only the bright parts of the frame
const PREFILTER = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold, uKnee;
  varying vec2 vUv;
  void main() {
    // 4 taps = a small blur while halving the size, which also stops single bright pixels flickering
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
           + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
    c *= 0.25;
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    float w = max(soft, br - uThreshold) / max(br, 1e-4);
    gl_FragColor = vec4(c * w, 1.0);
  }`

// dual-filter (Kawase) blur: down 5 taps, up 8 taps - smooth wide glow for very few texture reads
const DOWN = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
    s += texture2D(tSrc, vUv - uTexel).rgb;
    s += texture2D(tSrc, vUv + uTexel).rgb;
    s += texture2D(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb;
    s += texture2D(tSrc, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
    gl_FragColor = vec4(s / 8.0, 1.0);
  }`
const UP = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec2 h = uTexel;
    vec3 s = texture2D(tSrc, vUv + vec2(-h.x * 2.0, 0.0)).rgb;
    s += texture2D(tSrc, vUv + vec2(-h.x, h.y)).rgb * 2.0;
    s += texture2D(tSrc, vUv + vec2(0.0, h.y * 2.0)).rgb;
    s += texture2D(tSrc, vUv + vec2(h.x, h.y)).rgb * 2.0;
    s += texture2D(tSrc, vUv + vec2(h.x * 2.0, 0.0)).rgb;
    s += texture2D(tSrc, vUv + vec2(h.x, -h.y)).rgb * 2.0;
    s += texture2D(tSrc, vUv + vec2(0.0, -h.y * 2.0)).rgb;
    s += texture2D(tSrc, vUv + vec2(-h.x, -h.y)).rgb * 2.0;
    gl_FragColor = vec4(s / 12.0, 1.0);
  }`

// the frame + glow, tone mapped (same ACES curve and exposure the renderer used before), graded, to the screen
// the frame + glow, graded, to the screen (all in screen colours: the frame is already tone mapped)
const FINAL = /* glsl */ `
  uniform sampler2D tScene, tBloom;
  uniform float uBloom, uVignette, uGrain, uGrade, uTime, uAspect, uSharp, uContrast;
  uniform vec2 uPx;
  varying vec2 vUv;
  float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    // sharpen (graphics pass): push each pixel away from the average of its 4 neighbours
    vec3 nb = texture2D(tScene, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(tScene, vUv - vec2(uPx.x, 0.0)).rgb
            + texture2D(tScene, vUv + vec2(0.0, uPx.y)).rgb + texture2D(tScene, vUv - vec2(0.0, uPx.y)).rgb;
    c = max(c + (c - nb * 0.25) * uSharp, 0.0);
    vec3 g = texture2D(tBloom, vUv).rgb * uBloom;
    c = 1.0 - (1.0 - c) * (1.0 - min(g, vec3(1.0))); // screen blend: glows without burning to white
    // grade: cold green-grey in the shadows, warm light left alone, a little less colour overall (old film)
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float warm = clamp((c.r - c.b) / max(l, 0.02) * 0.8, 0.0, 1.0); // how firelit this pixel is
    vec3 cold = vec3(l) * vec3(0.84, 0.97, 1.0);
    c = mix(c, cold, uGrade * (1.0 - smoothstep(0.04, 0.45, l)) * 0.55 * (1.0 - warm));
    // warm light (fire, lanterns) a touch richer, cold dark a touch flatter
    c = mix(vec3(l), c, 1.0 + uGrade * (0.25 * warm - 0.12 * (1.0 - warm)));
    // filmic S-curve (graphics pass)
    vec3 cc = clamp(c, 0.0, 1.0);
    c = mix(c, cc * cc * (3.0 - 2.0 * cc), uContrast);
    // edges darker
    vec2 d = (vUv - 0.5) * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0));
    c *= 1.0 - uVignette * smoothstep(0.25, 0.95, dot(d, d) * 1.6);
    // grain, stronger in the dark
    float n = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5;
    c += n * uGrain * (1.0 - l * 0.7);
    gl_FragColor = vec4(c, 1.0);
  }`

export class Post {
  private scene?: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private quad: THREE.Mesh
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private prefilter: THREE.ShaderMaterial
  private down: THREE.ShaderMaterial
  private up: THREE.ShaderMaterial
  private final: THREE.ShaderMaterial
  private size = new THREE.Vector2()
  private builtFor = ''
  private time = 0
  private floatGlow: boolean
  /** The tuning numbers (handy from the browser console: fogline.post.tune.bloom = 1). */
  readonly tune = POST
  /** Set false to draw the plain frame (for comparisons). */
  enabled = true

  constructor(private renderer: THREE.WebGLRenderer, private tier: () => PostTier) {
    const ext = renderer.extensions
    this.floatGlow = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'))
    const mat = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false })
    this.prefilter = mat(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.5 } })
    this.down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } })
    this.up = mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } })
    this.up.blending = THREE.AdditiveBlending
    this.final = mat(FINAL, {
      tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, uVignette: { value: 0 },
      uGrain: { value: 0 }, uGrade: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 },
      uSharp: { value: 0 }, uContrast: { value: 0 }, uPx: { value: new THREE.Vector2() },
    })
    // one triangle that covers the screen
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    this.quad = new THREE.Mesh(g, this.final)
    this.quad.frustumCulled = false
  }

  /** Are the effects on right now? */
  get active(): boolean {
    return this.enabled && this.tier() !== 'low'
  }

  /** Draw one frame. `draw` renders the world (and the gun) as usual; this wraps it with the effects. */
  render(draw: () => void, dt = 1 / 60): void {
    const r = this.renderer
    if (!this.active) { draw(); return }
    this.time += dt
    this.fit()
    const target = this.scene!
    r.setRenderTarget(target)
    r.clear()
    draw()
    // the game's per-frame counts (renderer.info) should show the world only, not these screen passes
    const info = r.info.render, calls = info.calls, tris = info.triangles
    // glow
    const mips = this.mips
    this.prefilter.uniforms.uThreshold.value = POST.threshold
    this.prefilter.uniforms.uKnee.value = POST.knee
    this.pass(this.prefilter, target.texture, mips[0], 1 / target.width, 1 / target.height)
    for (let i = 1; i < mips.length; i++) this.pass(this.down, mips[i - 1].texture, mips[i], 0.5 / mips[i - 1].width, 0.5 / mips[i - 1].height)
    r.autoClear = false
    for (let i = mips.length - 1; i > 0; i--) this.pass(this.up, mips[i].texture, mips[i - 1], 0.5 / mips[i].width, 0.5 / mips[i].height, false)
    r.autoClear = true
    // to the screen
    const u = this.final.uniforms
    u.tScene.value = target.texture
    u.tBloom.value = mips[0].texture
    u.uBloom.value = POST.bloom
    u.uVignette.value = POST.vignette
    u.uGrain.value = POST.grain
    u.uGrade.value = POST.grade
    u.uTime.value = this.time
    u.uAspect.value = target.width / target.height
    u.uPx.value.set(1 / target.width, 1 / target.height)
    u.uSharp.value = POST.sharpen
    u.uContrast.value = POST.contrast
    this.quad.material = this.final
    r.setRenderTarget(null)
    r.render(this.quad, this.cam)
    info.calls = calls
    info.triangles = tris
  }

  private pass(m: THREE.ShaderMaterial, src: THREE.Texture, dst: THREE.WebGLRenderTarget, tx: number, ty: number, clear = true): void {
    m.uniforms.tSrc.value = src
    m.uniforms.uTexel.value.set(tx, ty)
    this.quad.material = m
    this.renderer.setRenderTarget(dst)
    if (clear) this.renderer.clear()
    this.renderer.render(this.quad, this.cam)
  }

  /** (Re)make the buffers when the screen size or quality tier changes. */
  private fit(): void {
    const r = this.renderer
    r.getDrawingBufferSize(this.size)
    const w = Math.max(1, this.size.x), h = Math.max(1, this.size.y)
    const tier = this.tier()
    const key = `${w}x${h}:${tier}`
    if (key === this.builtFor) return
    this.builtFor = key
    this.scene?.dispose()
    for (const m of this.mips) m.dispose()
    const desktop = !matchMedia('(pointer: coarse)').matches
    this.scene = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType, depthBuffer: true, samples: desktop && tier === 'high' && r.capabilities.isWebGL2 ? 4 : 0,
    })
    // Treated like the screen by three.js: tone mapping + sRGB applied as normal, plain 8-bit storage.
    ;(this.scene as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true
    this.scene.texture.colorSpace = THREE.SRGBColorSpace
    this.scene.texture.internalFormat = 'RGBA8' // same plain format for the smoothed (MSAA) copy and the texture
    // glow buffers: high starts at half size, medium at a quarter; 4 levels = a tight halo, not a haze
    const start = tier === 'high' ? 2 : 4
    const levels = tier === 'high' ? 4 : 3
    this.mips = []
    for (let i = 0; i < levels; i++) {
      const s = start * 2 ** i
      this.mips.push(new THREE.WebGLRenderTarget(Math.max(1, Math.round(w / s)), Math.max(1, Math.round(h / s)), {
        type: this.floatGlow ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      }))
    }
  }

  dispose(): void {
    this.scene?.dispose()
    for (const m of this.mips) m.dispose()
  }
}
