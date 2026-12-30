import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { TRAIL, keep, memorySize } from '../nightTrail.ts'
import type { BodycamAPI } from '../registry.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Four bilinear taps cover a 4x4 block of screen pixels.
const shrink = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D frame;
  uniform vec2 pixel;
  void main() {
    vec3 sum = texture2D(frame, vUv + pixel * vec2(-1.0, -1.0)).rgb
      + texture2D(frame, vUv + pixel * vec2(1.0, -1.0)).rgb
      + texture2D(frame, vUv + pixel * vec2(-1.0, 1.0)).rgb
      + texture2D(frame, vUv + pixel * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(0.25 * sum, 1.0);
  }
`

const remember = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D small, memory;
  uniform float kept, most, dark, lit;
  void main() {
    vec3 now = texture2D(small, vUv).rgb;
    float hold = kept * (1.0 - smoothstep(dark, lit, dot(now, vec3(0.2126, 0.7152, 0.0722))));
    vec3 trail = hold * (texture2D(memory, vUv).rgb - now);
    float size = max(abs(trail.r), max(abs(trail.g), abs(trail.b)));
    gl_FragColor = vec4(now + trail * (size > most ? most / size : 1.0), 1.0);
  }
`

// Only the difference is added, so the sharp picture and its grain stay.
const develop = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D frame, small, memory;
  void main() {
    vec3 trail = texture2D(memory, vUv).rgb - texture2D(small, vUv).rgb;
    gl_FragColor = vec4(clamp(texture2D(frame, vUv).rgb + trail, 0.0, 1.0), 1.0);
  }
`

/** Runs on the finished frame, after the chest lens and before the encoder. */
class NightTrail {
  private readonly size = new THREE.Vector2()
  private readonly frame = { value: null as THREE.FramebufferTexture | null }
  private readonly pixel = { value: new THREE.Vector2() }
  private readonly kept = { value: 0 }
  private readonly most = { value: 0 }
  private readonly dark = { value: 0 }
  private readonly lit = { value: 0 }
  private readonly small: THREE.WebGLRenderTarget
  private memory: THREE.WebGLRenderTarget
  private spare: THREE.WebGLRenderTarget
  private readonly before = { value: null as THREE.Texture | null }
  private readonly after = { value: null as THREE.Texture | null }
  private readonly passes: THREE.ShaderMaterial[]
  private readonly quad = new FullScreenQuad()
  private blank = true

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    // Eight bits would round a fading trail to a stop and burn it in.
    const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
    this.small = target()
    this.memory = target()
    this.spare = target()
    const { frame, pixel, before, after, kept, most, dark, lit } = this
    const small = { value: this.small.texture }
    const pass = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        name, vertexShader, fragmentShader, uniforms,
        depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      })
    this.passes = [
      pass('NightShrink', shrink, { frame, pixel }),
      pass('NightRemember', remember, { small, memory: before, kept, most, dark, lit }),
      pass('NightDevelop', develop, { frame, small, memory: after }),
    ]
  }

  /** Start again from the next frame, with nothing carried over. */
  forget() { this.blank = true }

  draw(dt: number) {
    const { renderer: r } = this
    const { x: w, y: h } = r.getDrawingBufferSize(this.size)
    if (w < 1 || h < 1) return
    let frame = this.frame.value
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      frame = new THREE.FramebufferTexture(w, h)
      frame.minFilter = frame.magFilter = THREE.LinearFilter
      this.frame.value = frame
      const { width, height } = memorySize(w, h)
      for (const target of [this.small, this.memory, this.spare]) target.setSize(width, height)
      this.pixel.value.set(1 / w, 1 / h)
      this.blank = true
    }
    this.kept.value = this.blank ? 0 : keep(dt)
    this.most.value = TRAIL.most
    this.dark.value = TRAIL.dark
    this.lit.value = TRAIL.lit
    this.before.value = this.memory.texture
    this.after.value = this.spare.texture

    const target = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    const autoClear = r.autoClear
    try {
      r.setRenderTarget(null)
      r.copyFramebufferToTexture(frame)
      r.autoClear = false
      for (const [i, into] of [this.small, this.spare, null].entries()) {
        this.quad.material = this.passes[i]
        r.setRenderTarget(into)
        this.quad.render(r)
      }
    } finally {
      r.autoClear = autoClear
      r.setRenderTarget(target, face, mip)
    }
    ;[this.memory, this.spare] = [this.spare, this.memory]
    this.blank = false
  }

  dispose() {
    this.frame.value?.dispose()
    this.frame.value = null
    for (const target of [this.small, this.memory, this.spare]) target.dispose()
    for (const pass of this.passes) pass.dispose()
    this.quad.dispose()
  }
}

export function registerBodycamModule({ renderer, scene, settings, reducedMotion, register }: BodycamAPI): void {
  const { extensions } = renderer
  if (reducedMotion || settings.quality === 'low') return
  if (!extensions.has('EXT_color_buffer_float') && !extensions.has('EXT_color_buffer_half_float')) return

  const trail = new NightTrail(renderer)
  let elapsed = 0, flashed = false
  register({
    order: 70, // after the chest camera's lens, before the recording at 100
    onUpdate(dt) { elapsed = dt },
    onAfterRender(state) {
      // A frame lit by the muzzle would hang in the air as fog and lift the
      // blacks all down the hall. Nor may anything from before the picture cut
      // out show when it comes back.
      if (flashed || state.dark) trail.forget()
      const flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
      flashed = !!flash && flash.intensity > 0
      if (!state.dark) trail.draw(elapsed)
    },
    dispose: () => trail.dispose(),
  })
}
