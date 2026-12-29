import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BODYCAM_POSTFX, bloomHeight, shutterScale, smearPixels, smearTaps } from '../postfx.ts'
import { Strobe } from '../strobe.ts'
export { BODYCAM_POSTFX }

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// The camera moves while the shutter is open. Reproject each pixel to where it
// was last frame and average along that path, still in linear light so lamps
// and lit plaster leave bright streaks. Only the camera's own movement counts.
// A muzzle flash is the exception: see ../strobe.ts.
const smearShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tSharp, tDepth;
  uniform mat4 toPrevious;
  uniform vec2 size, clip, held;
  uniform float exposed, limit, frame;
  uniform vec3 strobe, strobeAt; // zero but for a shot, and seen from the lens
  uniform vec2 strobeFade, spread;

  float depthAt(vec2 p) {
    return clip.x * clip.y / (clip.y - (clip.y - clip.x) * texture2D(tDepth, p).r);
  }

  float loose(float metres) {
    return smoothstep(held.x, held.y, metres);
  }

  // The share of a pixel's light the flash could have put there. Matches
  // strobeLight in ../strobe.ts.
  vec3 frozen(vec3 light, vec2 p, float metres) {
    if (strobe.r <= 0.0) return vec3(0.0);
    float d = distance(vec3((2.0 * p - 1.0) * spread, -1.0) * metres, strobeAt);
    float window = max(0.0, 1.0 - pow(d / strobeFade.y, 4.0));
    return min(light, strobe * (window * window / max(pow(d, strobeFade.x), 0.01)));
  }

  void main() {
    vec4 sharp = texture2D(tSharp, vUv);
    float metres = depthAt(vUv);
    float amount = loose(metres);
    vec4 was = toPrevious * vec4(2.0 * vec3(vUv, texture2D(tDepth, vUv).r) - 1.0, 1.0);
    // Two texture coordinates make up the -1..1 picture. Measure in heights.
    vec2 path = (vUv - 0.5 - 0.5 * was.xy / max(was.w, 0.0001)) * exposed;
    float aspect = size.x / size.y;
    float reach = length(path * vec2(aspect, 1.0));
    path *= min(1.0, limit / max(reach, 0.0001));
    if (amount <= 0.0 || reach * size.y < 0.5) {
      gl_FragColor = sharp;
      return;
    }
    // Stagger the samples from pixel to pixel. The grain hides what is left.
    vec2 dither = gl_FragCoord.xy + 5.588238 * mod(frame, 64.0);
    float start = fract(52.9829189 * fract(dot(dither, vec2(0.06711056, 0.00583715))));
    // Never pull the sharp pistol out into the hall behind it.
    vec3 still = frozen(sharp.rgb, vUv, metres);
    vec4 sum = vec4(sharp.rgb - still, 1.0) * 0.001;
    for (int i = 0; i < TAPS; i++) {
      vec2 p = vUv + path * ((float(i) + start) / float(TAPS) - 0.5);
      vec3 light = texture2D(tSharp, p).rgb;
      float away = depthAt(p);
      sum += vec4(light - frozen(light, p, away), 1.0) * loose(away);
    }
    gl_FragColor = vec4(mix(sharp.rgb, still + sum.rgb / sum.a, amount), 1.0);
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
  private readonly smeared: THREE.WebGLRenderTarget
  private readonly smear: THREE.ShaderMaterial
  private readonly extract: THREE.ShaderMaterial
  private readonly blur: THREE.ShaderMaterial
  private readonly finish: THREE.ShaderMaterial
  private readonly quad = new FullScreenQuad()
  /** What the bloom and lens read: the sharp picture, or the smeared one. */
  private readonly picture: { value: THREE.Texture }
  private readonly lastView = new THREE.Matrix4()
  private readonly lastPosition = new THREE.Vector3()
  private readonly lastRotation = new THREE.Quaternion()
  private readonly position = new THREE.Vector3()
  private readonly rotation = new THREE.Quaternion()
  private frame = 0

  constructor(renderer: THREE.WebGLRenderer, quality = 'auto') {
    this.renderer = renderer
    // sRGB8 fallback keeps codes available for the very low end on devices
    // without renderable half floats. Texture reads still return linear light.
    const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
    const format = hdr ? { type: THREE.HalfFloatType } : { colorSpace: THREE.SRGBColorSpace }
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, { ...format, depthTexture: new THREE.DepthTexture(1, 1) })
    const options = { ...format, depthBuffer: false }
    this.smeared = new THREE.WebGLRenderTarget(1, 1, options)
    this.lights = new THREE.WebGLRenderTarget(1, 1, {
      ...options, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.scratch = new THREE.WebGLRenderTarget(1, 1, options)
    this.glow = new THREE.WebGLRenderTarget(1, 1, options)
    const tScene = this.picture = { value: this.sceneTarget.texture }
    this.smear = material(smearShader, {
      tSharp: { value: this.sceneTarget.texture }, tDepth: { value: this.sceneTarget.depthTexture },
      toPrevious: { value: new THREE.Matrix4() }, size: { value: this.size },
      clip: { value: new THREE.Vector2() }, held: { value: new THREE.Vector2() },
      exposed: { value: 0 }, limit: { value: 0 }, frame: { value: 0 },
      strobe: { value: new THREE.Vector3() }, strobeAt: { value: new THREE.Vector3() },
      strobeFade: { value: new THREE.Vector2() }, spread: { value: new THREE.Vector2() },
    })
    this.smear.defines = { TAPS: smearTaps(quality) }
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
  }

  private pass(shader: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = shader
    this.renderer.setRenderTarget(target)
    this.quad.render(this.renderer)
  }

  /** Call right after the scene is drawn, while its camera matrices are current.
   * A still camera costs nothing. */
  private expose(camera: THREE.PerspectiveCamera, dt: number, width: number, height: number, flash?: THREE.PointLight) {
    const { lastView, lastPosition, lastRotation, position, rotation } = this
    position.setFromMatrixPosition(camera.matrixWorld)
    rotation.setFromRotationMatrix(camera.matrixWorld)
    const first = this.frame === 0
    const pixels = first ? 0 : smearPixels(rotation.angleTo(lastRotation), position.distanceTo(lastPosition), dt, height, camera.fov)
    const u = this.smear.uniforms
    // Today's lens on yesterday's view, so a resize never smears.
    if (first) u.toPrevious.value.identity()
    else {
      u.toPrevious.value.copy(camera.projectionMatrix).multiply(lastView)
        .multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    }
    lastView.copy(camera.matrixWorldInverse)
    lastPosition.copy(position)
    lastRotation.copy(rotation)
    this.picture.value = this.sceneTarget.texture
    // Draw once at the start, so the first step does not wait for a shader.
    if (pixels < 0.5 && !first) return
    const c = BODYCAM_POSTFX.smear
    u.clip.value.set(camera.near, camera.far)
    u.held.value.fromArray(c.held)
    u.exposed.value = shutterScale(dt)
    u.limit.value = c.limit
    u.frame.value = this.frame
    u.strobe.value.setScalar(0)
    if (flash) {
      const { r, g, b } = flash.color
      u.strobe.value.set(r, g, b).multiplyScalar(flash.intensity / Math.PI)
      u.strobeAt.value.setFromMatrixPosition(flash.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      u.strobeFade.value.set(flash.decay, flash.distance)
      const { elements } = camera.projectionMatrix
      u.spread.value.set(1 / elements[0], 1 / elements[5])
    }
    this.smeared.setSize(width, height)
    this.pass(this.smear, this.smeared)
    this.picture.value = this.smeared.texture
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

  /** `dt` is the simulated time since the last draw. Leave it out for no smear.
   * `flash` is a light that went off during this exposure. What it lit stays sharp. */
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt?: number, flash?: THREE.PointLight): void {
    const r = this.renderer
    const { x: width, y: height } = r.getDrawingBufferSize(this.size)
    if (width < 1 || height < 1) return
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
      if (dt !== undefined) this.expose(camera, dt, width, height, flash)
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
    for (const target of [this.sceneTarget, this.smeared, this.lights, this.scratch, this.glow]) target.dispose()
    for (const shader of [this.smear, this.extract, this.blur, this.finish]) shader.dispose()
    this.quad.dispose()
  }
}

// Structural subset of BodycamAPI so importing this file never needs the host.
interface PostFXHost {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  settings: { quality: string }
  reducedMotion: boolean
  state: { lights: THREE.Light[] }
  register(hooks: { onShot(): void; onUpdate(dt: number): void; onRender(): void; dispose(): void }): void
}

export function registerBodycamModule(api: PostFXHost): void {
  const fx = new BodycamPostFX(api.renderer, api.settings.quality)
  const strobe = new Strobe()
  let elapsed = 0
  function flash() {
    return api.state.lights.find((light): light is THREE.PointLight =>
      light instanceof THREE.PointLight && light.name === 'Muzzle flash' && light.distance > 0)
  }
  api.register({
    onShot: () => strobe.fire(),
    onUpdate(dt) { elapsed = dt },
    onRender() {
      const lit = strobe.advance(elapsed) ? flash() : undefined
      fx.draw(api.scene, api.camera, api.reducedMotion ? undefined : elapsed, lit)
    },
    dispose: () => fx.dispose(),
  })
}
