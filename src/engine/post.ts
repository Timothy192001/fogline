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
  /** Graphics pass 2: ambient occlusion (contact shadow in creases, under sandbags, round boots and walls). 0 = off. */
  ao: 0.55,
  /** AO reach in metres. */
  aoRadius: 0.3,
  /** AO on the medium tier (phones) too, with fewer samples. */
  aoMedium: true,
  /** Smoothed edges (MSAA) on a computer at Medium too, not only at High (Holdfast turns it on). */
  msaaMedium: false,
  /** Edge smoothing in the final pass (FXAA) where there is no MSAA, i.e. phones (0 off, 1 on; Holdfast turns it on). */
  fxaa: 0,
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
  uniform float uBloom, uVignette, uGrain, uGrade, uTime, uAspect, uSharp, uContrast, uFxaa;
  uniform vec2 uPx;
  varying vec2 vUv;
  float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
  // FXAA (Lottes' compact PC version): blend across an edge, along its direction, where the luma jumps
  vec3 fxaa(vec3 rgbM) {
    const vec3 W = vec3(0.299, 0.587, 0.114);
    vec3 rgbNW = texture2D(tScene, vUv + vec2(-1.0, -1.0) * uPx).rgb, rgbNE = texture2D(tScene, vUv + vec2(1.0, -1.0) * uPx).rgb;
    vec3 rgbSW = texture2D(tScene, vUv + vec2(-1.0, 1.0) * uPx).rgb, rgbSE = texture2D(tScene, vUv + vec2(1.0, 1.0) * uPx).rgb;
    float lNW = dot(rgbNW, W), lNE = dot(rgbNE, W), lSW = dot(rgbSW, W), lSE = dot(rgbSE, W), lM = dot(rgbM, W);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    if (lMax - lMin < max(0.0312, lMax * 0.125)) return rgbM; // no edge here
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uPx;
    vec3 a = 0.5 * (texture2D(tScene, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tScene, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, vUv - dir * 0.5).rgb + texture2D(tScene, vUv + dir * 0.5).rgb);
    float lB = dot(b, W);
    return (lB < lMin || lB > lMax) ? a : b;
  }
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    // sharpen (graphics pass): push each pixel away from the average of its 4 neighbours
    vec3 nb = texture2D(tScene, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(tScene, vUv - vec2(uPx.x, 0.0)).rgb
            + texture2D(tScene, vUv + vec2(0.0, uPx.y)).rgb + texture2D(tScene, vUv - vec2(0.0, uPx.y)).rgb;
    vec3 sharp = (c - nb * 0.25) * uSharp;
    if (uFxaa > 0.5) { c = fxaa(c); sharp *= 0.45; } // smoothed edges: sharpen less, or it puts the stairs back
    c = max(c + sharp, 0.0);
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

// ---- ambient occlusion (graphics pass 2) ----
// Scalable Ambient Obscurance (McGuire et al. 2012), from the depth buffer alone, at half size.
const AO = /* glsl */ `
  uniform sampler2D tDepth; uniform vec2 uTan; uniform float uNear, uFar, uRadius, uInt; uniform vec2 uRes;
  varying vec2 vUv;
  float lin(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
  vec3 pos(vec2 uv) { float z = lin(texture2D(tDepth, uv).x); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
  void main() {
    float d0 = texture2D(tDepth, vUv).x;
    if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 p = pos(vUv);
    // normal from the neighbours whose depth is closest (keeps silhouettes clean)
    vec2 px = 1.0 / uRes;
    vec3 l = pos(vUv - vec2(px.x, 0.0)), r = pos(vUv + vec2(px.x, 0.0));
    vec3 b = pos(vUv - vec2(0.0, px.y)), t = pos(vUv + vec2(0.0, px.y));
    vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p;
    vec3 dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p;
    vec3 n = normalize(cross(dx, dy));
    float z = -p.z;
    // screen radius of uRadius metres at this depth
    float rs = uRadius / (z * uTan.y * 2.0);
    if (rs * uRes.y < 1.5) { gl_FragColor = vec4(1.0); return; }
    rs = min(rs, 0.12);
    float ang = 6.2831 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float r2 = uRadius * uRadius, sum = 0.0;
    for (int i = 0; i < SAMPLES; i++) {
      float a = (float(i) + 0.5) / float(SAMPLES);
      float th = ang + float(i) * 2.399963; // golden-angle spiral, rotated per pixel
      vec2 o = vec2(cos(th), sin(th)) * a * rs;
      vec2 uv = vUv + o * vec2(uTan.y / uTan.x, 1.0);
      vec3 v = pos(uv) - p;
      float vv = dot(v, v), vn = dot(v, n);
      float f = max(r2 - vv, 0.0);
      sum += f * f * f * max((vn - 0.01 * z) / (vv + 0.01), 0.0);
    }
    float ao = max(0.0, 1.0 - sum * uInt * 5.0 / (r2 * r2 * r2 * float(SAMPLES)));
    ao = mix(ao, 1.0, smoothstep(22.0, 55.0, z)); // far away the fog would hide it anyway
    gl_FragColor = vec4(vec3(ao), 1.0);
  }`

// 4x4 depth-aware blur of the noisy AO; skips bright (fire / lamp / flash) pixels so glow is never dimmed
const AO_BLUR = /* glsl */ `
  uniform sampler2D tSrc, tDepth, tScene; uniform vec2 uTexel; uniform float uNear, uFar;
  varying vec2 vUv;
  float lin(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
  void main() {
    float z0 = lin(texture2D(tDepth, vUv).x);
    float s = 0.0, w = 0.0;
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      vec2 uv = vUv + (vec2(float(x), float(y)) + 0.5) * uTexel;
      float z = lin(texture2D(tDepth, uv).x);
      float k = 1.0 / (1.0 + abs(z - z0) * 8.0 / max(z0, 0.5));
      s += texture2D(tSrc, uv).r * k; w += k;
    }
    float ao = s / max(w, 1e-4);
    vec3 c = texture2D(tScene, vUv).rgb;
    float l = max(c.r, max(c.g, c.b));
    ao = mix(ao, 1.0, smoothstep(0.35, 0.85, l));
    gl_FragColor = vec4(vec3(ao), 1.0);
  }`

// multiplies the AO into the frame (blending does the multiply)
const AO_APPLY = /* glsl */ `
  uniform sampler2D tSrc; varying vec2 vUv;
  void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0); }`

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
  /** The tuning numbers (handy from the browser console: fogline.post.tune.bloom = 1). A game can give its own
   *  copy for its own look (Realism stage 15: Holdfast); the WW1 game uses POST itself. */
  tune: typeof POST = POST
  /** Set false to draw the plain frame (for comparisons). */
  enabled = true
  /** The world camera, needed for ambient occlusion (no camera = no AO). */
  camera?: THREE.PerspectiveCamera
  /** The scene buffer is multisampled (smoothed edges): no FXAA then. */
  private msaa = false
  private aoRT?: THREE.WebGLRenderTarget
  private aoBlurRT?: THREE.WebGLRenderTarget
  private aoMat: { high: THREE.ShaderMaterial; medium: THREE.ShaderMaterial }
  private aoBlur: THREE.ShaderMaterial
  private aoApply: THREE.ShaderMaterial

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
      uSharp: { value: 0 }, uContrast: { value: 0 }, uFxaa: { value: 0 }, uPx: { value: new THREE.Vector2() },
    })
    const aoUni = () => ({
      tDepth: { value: null }, uTan: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 100 },
      uRadius: { value: 0.7 }, uInt: { value: 1 }, uRes: { value: new THREE.Vector2() },
    })
    const aoMat = (n: number) => { const m = mat(AO, aoUni()); m.defines = { SAMPLES: n }; return m }
    this.aoMat = { high: aoMat(12), medium: aoMat(6) }
    this.aoBlur = mat(AO_BLUR, { tSrc: { value: null }, tDepth: { value: null }, tScene: { value: null }, uTexel: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 100 } })
    this.aoApply = mat(AO_APPLY, { tSrc: { value: null } })
    this.aoApply.blending = THREE.CustomBlending
    this.aoApply.blendSrc = THREE.ZeroFactor
    this.aoApply.blendDst = THREE.SrcColorFactor
    this.aoApply.blendSrcAlpha = THREE.ZeroFactor
    this.aoApply.blendDstAlpha = THREE.OneFactor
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

  /** Is ambient occlusion on for this frame? */
  get aoOn(): boolean {
    const t = this.tier()
    return !!this.camera && this.tune.ao > 0 && this.renderer.capabilities.isWebGL2 && (t === 'high' || (t === 'medium' && this.tune.aoMedium))
  }

  /** Draw one frame. `draw` renders the world as usual; `overlay` (the gun, drawn over a cleared depth buffer)
   *  comes after the ambient occlusion so the gun is not darkened by the trench behind it. */
  render(draw: () => void, dt = 1 / 60, overlay?: () => void): void {
    const r = this.renderer
    if (!this.active) { draw(); overlay?.(); return }
    this.time += dt
    this.fit()
    const target = this.scene!
    r.setRenderTarget(target)
    r.clear()
    draw()
    // the game's per-frame counts (renderer.info) should show the world only, not these screen passes
    const info = r.info.render
    this.aoCalls = this.aoTris = 0
    if (this.aoOn && this.aoRT && target.depthTexture) this.occlude(target)
    if (overlay) { r.setRenderTarget(target); overlay() }
    const calls2 = info.calls, tris2 = info.triangles
    // glow
    const mips = this.mips
    this.prefilter.uniforms.uThreshold.value = this.tune.threshold
    this.prefilter.uniforms.uKnee.value = this.tune.knee
    this.pass(this.prefilter, target.texture, mips[0], 1 / target.width, 1 / target.height)
    for (let i = 1; i < mips.length; i++) this.pass(this.down, mips[i - 1].texture, mips[i], 0.5 / mips[i - 1].width, 0.5 / mips[i - 1].height)
    r.autoClear = false
    for (let i = mips.length - 1; i > 0; i--) this.pass(this.up, mips[i].texture, mips[i - 1], 0.5 / mips[i].width, 0.5 / mips[i].height, false)
    r.autoClear = true
    // to the screen
    const u = this.final.uniforms
    u.tScene.value = target.texture
    u.tBloom.value = mips[0].texture
    u.uBloom.value = this.tune.bloom
    u.uVignette.value = this.tune.vignette
    u.uGrain.value = this.tune.grain
    u.uGrade.value = this.tune.grade
    u.uTime.value = this.time
    u.uAspect.value = target.width / target.height
    u.uPx.value.set(1 / target.width, 1 / target.height)
    u.uSharp.value = this.tune.sharpen
    u.uContrast.value = this.tune.contrast
    u.uFxaa.value = this.tune.fxaa > 0 && !this.msaa ? 1 : 0
    this.quad.material = this.final
    r.setRenderTarget(null)
    r.render(this.quad, this.cam)
    // world + gun, without the AO screen passes
    info.calls = calls2 - this.aoCalls
    info.triangles = tris2 - this.aoTris
  }

  private aoCalls = 0
  private aoTris = 0

  /** Ambient occlusion: work it out from the depth buffer at half size, smooth it, multiply it into the frame. */
  private occlude(target: THREE.WebGLRenderTarget): void {
    const r = this.renderer, cam = this.camera!, info = r.info.render
    const c0 = info.calls, t0 = info.triangles
    const m = this.tier() === 'high' ? this.aoMat.high : this.aoMat.medium
    const u = m.uniforms
    const ty = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / cam.zoom
    u.tDepth.value = target.depthTexture
    u.uTan.value.set(ty * cam.aspect, ty)
    u.uNear.value = cam.near; u.uFar.value = cam.far
    u.uRadius.value = this.tune.aoRadius; u.uInt.value = this.tune.ao
    u.uRes.value.set(this.aoRT!.width, this.aoRT!.height)
    this.quad.material = m
    r.setRenderTarget(this.aoRT!); r.render(this.quad, this.cam)
    const b = this.aoBlur.uniforms
    b.tSrc.value = this.aoRT!.texture; b.tDepth.value = target.depthTexture; b.tScene.value = target.texture
    b.uTexel.value.set(1 / this.aoRT!.width, 1 / this.aoRT!.height)
    b.uNear.value = cam.near; b.uFar.value = cam.far
    this.quad.material = this.aoBlur
    r.setRenderTarget(this.aoBlurRT!); r.render(this.quad, this.cam)
    this.aoApply.uniforms.tSrc.value = this.aoBlurRT!.texture
    this.quad.material = this.aoApply
    r.setRenderTarget(target)
    const ac = r.autoClear; r.autoClear = false
    r.render(this.quad, this.cam)
    r.autoClear = ac
    this.aoCalls = info.calls - c0; this.aoTris = info.triangles - t0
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
    this.aoRT?.dispose(); this.aoBlurRT?.dispose()
    const desktop = !matchMedia('(pointer: coarse)').matches
    this.msaa = desktop && (tier === 'high' || (tier === 'medium' && this.tune.msaaMedium)) && r.capabilities.isWebGL2
    this.scene = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType, depthBuffer: true, samples: this.msaa ? 4 : 0,
    })
    // Treated like the screen by three.js: tone mapping + sRGB applied as normal, plain 8-bit storage.
    ;(this.scene as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true
    this.scene.texture.colorSpace = THREE.SRGBColorSpace
    this.scene.texture.internalFormat = 'RGBA8' // same plain format for the smoothed (MSAA) copy and the texture
    if (r.capabilities.isWebGL2 && tier !== 'low') {
      // depth as a texture, for ambient occlusion; AO itself is worked out at half size
      this.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
      const hw = Math.max(1, Math.round(w / 2)), hh = Math.max(1, Math.round(h / 2))
      const o = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType }
      this.aoRT = new THREE.WebGLRenderTarget(hw, hh, o)
      this.aoBlurRT = new THREE.WebGLRenderTarget(hw, hh, o)
    }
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
    this.aoRT?.dispose(); this.aoBlurRT?.dispose()
    this.scene?.dispose()
    for (const m of this.mips) m.dispose()
  }
}
