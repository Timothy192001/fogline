import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BODYCAM_POSTFX, bloomHeight, edgeSamples } from '../postfx.ts'
export { BODYCAM_POSTFX }

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Extract before reducing further. A little brass lamp should survive the
// reduction even when most of its neighbours are black. Cap hot speculars.
const extractShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform vec2 texel;
  uniform float threshold, knee, neutral, limit;

  vec3 light(vec2 p) {
    vec3 c = max(texture2D(tScene, p).rgb, 0.0);
    float peak = max(c.r, max(c.g, c.b));
    float warm = smoothstep(0.0, 0.6, (min(c.r, c.g) - c.b) / max(peak, 0.0001));
    float mask = smoothstep(threshold - knee, threshold + knee, peak);
    return c * (limit / max(limit, peak)) * mask * mix(neutral, 1.0, warm);
  }

  void main() {
    vec2 d = vec2(texel.x, -texel.y);
    vec3 sum = light(vUv + texel) + light(vUv - texel) + light(vUv + d) + light(vUv - d);
    gl_FragColor = vec4(0.25 * sum, 1.0);
  }
`

// Separable Gaussian, sigma 2.2 texels. Pair adjacent weights with bilinear
// filtering for a 13-tap kernel in seven reads. Mips on the extracted light
// supply the horizontal pass with a smooth image even at high pixel ratios.
const blurShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tLight;
  uniform vec2 axis;
  vec3 pairAt(float distancePx) {
    vec2 d = axis * distancePx;
    return texture2D(tLight, vUv + d).rgb + texture2D(tLight, vUv - d).rgb;
  }
  void main() {
    vec3 sum = texture2D(tLight, vUv).rgb * 0.181862
             + pairAt(1.423135) * 0.284316
             + pairAt(3.326702) * 0.106598
             + pairAt(5.242989) * 0.018155;
    gl_FragColor = vec4(sum, 1.0);
  }
`

const finishShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene, tGlow;
  uniform vec2 size;
  uniform float vignetteStart, vignetteStrength, aberration, aberrationPower;
  uniform float exposure, highlightGain, saturation, bloom, grain, frame;
  uniform vec3 black, midGain;

  // Hash physical pixels and frame independently of scene motion. Two
  // uniform samples from the same word give zero-centred triangular noise.
  float sensorNoise() {
    uvec2 p = uvec2(gl_FragCoord.xy);
    uint h = (p.x + p.y * 65536u) ^ (uint(frame) * 0x9e3779b9u);
    h = (h ^ (h >> 16u)) * 0x7feb352du;
    h = (h ^ (h >> 15u)) * 0x846ca68bu;
    h ^= h >> 16u;
    return (float(h & 65535u) - float(h >> 16u)) / 65535.0;
  }

  void main() {
    // Match lensRadius, aberrationPixels and vignette in ../postfx.ts.
    // Falloff follows the frame ellipse. Fringes follow true pixel rays.
    vec2 p = 2.0 * vUv - 1.0;
    float radius = min(1.0, length(p) * 0.70710678);
    vec2 ray = p * size;
    vec2 direction = ray / max(length(ray), 0.0001);
    vec2 offset = direction * (size.y * aberration * pow(radius, aberrationPower)) / size;
    vec3 c = vec3(texture2D(tScene, vUv - offset).r,
                  texture2D(tScene, vUv).g,
                  texture2D(tScene, vUv + offset).b);
    c += texture2D(tGlow, vUv).rgb * bloom;

    // The scene target is linear. Apply optical losses *before* the sensor
    // shoulder so bright peripheral bulbs still punch through dark corners.
    float transmission = 1.0 - vignetteStrength * smoothstep(vignetteStart, 1.0, radius);
    c = max(c, 0.0) * (exposure * transmission);
    c = 1.0 - exp(-c * (1.0 + highlightGain * c));
    float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(y), c, saturation);
    c *= mix(midGain, vec3(1.0), smoothstep(0.04, 0.48, y));
    c += black * (1.0 - y);

    // Encode exactly once. Grain also dithers the darkest display levels.
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
    float amplitude = grain * (0.6 + 0.4 * smoothstep(0.0, 0.055, y)) * (1.0 - 0.65 * y);
    gl_FragColor.rgb += sensorNoise() * amplitude;
  }
`

function material(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    blending: THREE.NoBlending, toneMapped: false,
  })
}

/** Standalone use: construct once, draw(scene, camera) in place of the
 * canvas render, then dispose on exit. The caller owns the renderer. */
export class BodycamPostFX {
  private readonly renderer: THREE.WebGLRenderer
  private readonly size = new THREE.Vector2()
  private readonly sceneTarget: THREE.WebGLRenderTarget
  private readonly lights: THREE.WebGLRenderTarget
  private readonly scratch: THREE.WebGLRenderTarget
  private readonly glow: THREE.WebGLRenderTarget
  private readonly extract: THREE.ShaderMaterial
  private readonly blur: THREE.ShaderMaterial
  private readonly finish: THREE.ShaderMaterial
  private readonly samples: (pixels: number) => number
  private readonly quad = new FullScreenQuad()
  private frame = 0

  constructor(renderer: THREE.WebGLRenderer, quality = 'auto') {
    this.renderer = renderer
    // sRGB8 fallback keeps codes available for the very low end on devices
    // without renderable half floats. Texture reads still return linear light.
    const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
    const format = hdr ? { type: THREE.HalfFloatType } : { colorSpace: THREE.SRGBColorSpace }
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, format)
    const options = { ...format, depthBuffer: false }
    this.lights = new THREE.WebGLRenderTarget(1, 1, {
      ...options, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.scratch = new THREE.WebGLRenderTarget(1, 1, options)
    this.glow = new THREE.WebGLRenderTarget(1, 1, options)
    const tScene = { value: this.sceneTarget.texture }
    this.extract = material(extractShader, {
      tScene, texel: { value: new THREE.Vector2() },
      threshold: { value: 0 }, knee: { value: 0 }, neutral: { value: 0 }, limit: { value: 0 },
    })
    this.blur = material(blurShader, {
      tLight: { value: this.lights.texture }, axis: { value: new THREE.Vector2() },
    })
    this.finish = material(finishShader, {
      tScene, tGlow: { value: this.glow.texture }, size: { value: this.size },
      vignetteStart: { value: 0 }, vignetteStrength: { value: 0 },
      aberration: { value: 0 }, aberrationPower: { value: 0 },
      black: { value: new THREE.Vector3() }, midGain: { value: new THREE.Vector3() },
      exposure: { value: 0 }, highlightGain: { value: 0 }, saturation: { value: 0 },
      bloom: { value: 0 }, grain: { value: 0 }, frame: { value: 0 },
    })
    // Ask about the exact format. Float targets may offer fewer than MAX_SAMPLES.
    const gl = renderer.getContext() as WebGL2RenderingContext
    const counts: Int32Array | null = gl.getInternalformatParameter(gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.SRGB8_ALPHA8, gl.SAMPLES)
    this.samples = pixels => edgeSamples(quality, Math.max(0, ...(counts ?? [])), pixels)
  }

  private pass(shader: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = shader
    this.renderer.setRenderTarget(target)
    this.quad.render(this.renderer)
  }

  private bloom(width: number, height: number) {
    const b = BODYCAM_POSTFX.bloom
    this.lights.setSize(Math.ceil(width / 4), Math.ceil(height / 4))
    const e = this.extract.uniforms
    e.texel.value.set(1 / width, 1 / height)
    e.threshold.value = b.threshold
    e.knee.value = Math.max(0.0001, b.knee)
    e.neutral.value = b.neutral
    e.limit.value = b.limit
    this.pass(this.extract, this.lights)

    // Scale the working image to the kernel, keeping the halo proportional
    // to the view across DPR and window changes.
    const step = Math.max(0, b.radius) / 2.2
    const h = bloomHeight(height)
    const w = Math.max(1, Math.round(h * width / height))
    this.scratch.setSize(w, h)
    this.glow.setSize(w, h)
    const u = this.blur.uniforms
    u.tLight.value = this.lights.texture
    u.axis.value.set(step * height / width, 0)
    this.pass(this.blur, this.scratch)
    u.tLight.value = this.scratch.texture
    u.axis.value.set(0, step)
    this.pass(this.blur, this.glow)
  }

  draw(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer
    const { x: width, y: height } = r.getDrawingBufferSize(this.size)
    if (width < 1 || height < 1) return
    this.sceneTarget.samples = this.samples(width * height) // taken up when the size changes
    this.sceneTarget.setSize(width, height)
    const previous = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    const autoClear = r.autoClear
    try {
      r.autoClear = true
      r.setRenderTarget(this.sceneTarget)
      r.render(scene, camera)
      r.autoClear = false
      const c = BODYCAM_POSTFX
      if (c.bloom.strength > 0) this.bloom(width, height)
      const u = this.finish.uniforms
      u.vignetteStart.value = c.vignetteStart
      u.vignetteStrength.value = c.vignetteStrength
      u.aberration.value = c.aberration
      u.aberrationPower.value = c.aberrationPower
      u.black.value.fromArray(c.black)
      u.midGain.value.fromArray(c.midGain)
      u.exposure.value = c.exposure * r.toneMappingExposure
      u.highlightGain.value = c.highlightGain
      u.saturation.value = c.saturation
      u.bloom.value = Math.max(0, c.bloom.strength)
      u.grain.value = c.grain
      this.frame = (this.frame + 1) & 0xffffff
      u.frame.value = this.frame
      this.pass(this.finish, null)
    } finally {
      r.autoClear = autoClear
      r.setRenderTarget(previous, face, mip)
    }
  }

  dispose(): void {
    for (const target of [this.sceneTarget, this.lights, this.scratch, this.glow]) target.dispose()
    for (const shader of [this.extract, this.blur, this.finish]) shader.dispose()
    this.quad.dispose()
  }
}

// Structural subset of BodycamAPI so importing this file never needs the host.
interface PostFXHost {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
  settings: { quality: string }
  register(hooks: { onRender(): void; dispose(): void }): void
}

export function registerBodycamModule(api: PostFXHost): void {
  const fx = new BodycamPostFX(api.renderer, api.settings.quality)
  api.register({
    onRender: () => fx.draw(api.scene, api.camera),
    dispose: () => fx.dispose(),
  })
}
