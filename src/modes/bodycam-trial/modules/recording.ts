import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BLOCK, RECORDING, cosines, encoderLoad, steps, videoSize, wholeDue } from '../recording.ts'
import type { BodycamAPI } from '../registry.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const transform = /* glsl */ `
  uniform sampler2D source;
  uniform float cosines[${BLOCK * BLOCK}];
  const int N = ${BLOCK};
`

// Rows of the finished picture to horizontal frequencies, in BT.709 YCbCr.
const forwardRows = /* glsl */ `
  ${transform}
  uniform vec2 pixel; // one video pixel, in texture coordinates
  const mat3 ycc = mat3(0.2126, -0.1146, 0.5, 0.7152, -0.3854, -0.4542, 0.0722, 0.5, -0.0458);
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int u = at.x % N;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < N; i++) {
      vec2 p = (vec2(at.x - u + i, at.y) + 0.5) * pixel;
      sum += cosines[u * N + i] * texture2D(source, p).rgb;
    }
    gl_FragColor = vec4(ycc * sum, 1.0);
  }
`

const forwardColumns = /* glsl */ `
  ${transform}
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int v = at.y % N;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < N; i++) {
      sum += cosines[v * N + i] * texelFetch(source, ivec2(at.x, at.y - v + i), 0).rgb;
    }
    gl_FragColor = vec4(sum, 1.0);
  }
`

// Match `hold` in ../recording.ts. Add the rounded change since the last frame
// to what the recording already shows, or start again from nothing.
const predict = /* glsl */ `
  uniform sampler2D source, held;
  uniform vec2 steps[${BLOCK * BLOCK}];
  uniform float coarse, dead;
  uniform bool whole;
  const int N = ${BLOCK};
  vec3 quantise(vec3 value, vec3 s, float d) {
    return sign(value) * floor(abs(value) / s + 0.5 - d) * s;
  }
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int u = at.x % N, v = at.y % N;
    // The mean rounds to nearest, or the whole picture would darken. It also
    // holds its step under load, or the dark walls would flash.
    bool mean = u + v == 0;
    vec3 s = steps[v * N + u].xyy * (mean ? 1.0 : coarse);
    vec3 from = whole ? vec3(0.0) : texelFetch(held, at, 0).rgb;
    vec3 now = texelFetch(source, at, 0).rgb;
    gl_FragColor = vec4(from + quantise(now - from, s, mean ? 0.0 : dead), 1.0);
  }
`

// Back to pixels, but only what the encoder got wrong. The picture itself
// never passes through the smaller buffers.
const damageColumns = /* glsl */ `
  ${transform}
  uniform sampler2D held;
  uniform float grain;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int u = at.x % N, k = at.y % N;
    vec3 sum = vec3(0.0);
    for (int f = 0; f < N; f++) {
      ivec2 p = ivec2(at.x, at.y - k + f);
      vec3 wrong = texelFetch(held, p, 0).rgb - texelFetch(source, p, 0).rgb;
      sum += cosines[f * N + k] * wrong * step(u + f == 0 ? 0.0 : grain, abs(wrong));
    }
    gl_FragColor = vec4(sum, 1.0);
  }
`

const damageRows = /* glsl */ `
  ${transform}
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int k = at.x % N;
    vec3 sum = vec3(0.0);
    for (int f = 0; f < N; f++) {
      sum += cosines[f * N + k] * texelFetch(source, ivec2(at.x - k + f, at.y), 0).rgb;
    }
    gl_FragColor = vec4(sum, 1.0);
  }
`

const playback = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D frame, source;
  uniform vec2 extent; // the part of the padded video the screen covers
  uniform float strength;
  const mat3 rgb = mat3(1.0, 1.0, 1.0, 0.0, -0.1873, 1.8556, 1.5748, -0.4681, 0.0);
  void main() {
    vec3 damage = rgb * texture2D(source, vUv * extent).rgb;
    gl_FragColor = vec4(clamp(texture2D(frame, vUv).rgb + strength * damage, 0.0, 1.0), 1.0);
  }
`

/** Runs on the finished frame, after grain and the chest lens. Values are
 * display values throughout, with no exposure or transfer function. */
class Recorder {
  private readonly size = new THREE.Vector2()
  private readonly frame = { value: null as THREE.FramebufferTexture | null }
  private readonly targets: THREE.WebGLRenderTarget[]
  /** The recording so far, as frequencies. One to read and one to write. */
  private readonly memory: THREE.WebGLRenderTarget[]
  private readonly held = { value: null as THREE.Texture | null }
  private readonly next = { value: null as THREE.Texture | null }
  private readonly whole = { value: true }
  private readonly quad = new FullScreenQuad()
  private readonly passes: THREE.ShaderMaterial[]
  private readonly pixel = { value: new THREE.Vector2() }
  private readonly extent = { value: new THREE.Vector2() }
  private readonly table = { value: steps() }
  private readonly coarse = { value: 1 }
  private readonly dead = { value: 0 }
  private readonly grain = { value: 0 }
  private readonly strength = { value: 0 }

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const buffers = () => [0, 1].map(() => new THREE.WebGLRenderTarget(BLOCK, BLOCK, {
      type: THREE.HalfFloatType, depthBuffer: false,
    }))
    this.targets = buffers()
    this.memory = buffers()
    const [a, b] = this.targets.map(target => ({ value: target.texture }))
    const table = { value: cosines() }
    const { pixel, extent, coarse, dead, grain, strength, held, next, whole } = this
    const pass = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        name, vertexShader, fragmentShader, uniforms,
        depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      })
    this.passes = [
      pass('EncodeRows', forwardRows, { source: this.frame, cosines: table, pixel }),
      pass('EncodeColumns', forwardColumns, { source: a, cosines: table }),
      pass('EncodeChange', predict, { source: b, held, steps: this.table, coarse, dead, whole }),
      pass('DecodeColumns', damageColumns, { source: b, held: next, cosines: table, grain }),
      pass('DecodeRows', damageRows, { source: a, cosines: table }),
      pass('Playback', playback, { frame: this.frame, source: b, extent, strength }),
    ]
  }

  /** `whole` sends the full picture instead of what changed since the last. */
  draw(load: number, whole: boolean) {
    const { renderer: r, targets: [a, b], memory } = this
    const { x: w, y: h } = r.getDrawingBufferSize(this.size)
    if (w < 1 || h < 1 || RECORDING.strength <= 0) return
    const video = videoSize(w, h)
    let frame = this.frame.value
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      frame = new THREE.FramebufferTexture(w, h)
      frame.minFilter = frame.magFilter = THREE.LinearFilter
      this.frame.value = frame
      for (const target of [...this.targets, ...memory]) target.setSize(video.width, video.height)
      whole = true // nothing to go on from
      this.pixel.value.set(video.shrink / w, video.shrink / h)
      this.extent.value.set(w / video.shrink / video.width, h / video.shrink / video.height)
    }
    this.table.value = steps()
    this.coarse.value = 1 + RECORDING.surge * load
    this.dead.value = RECORDING.dead
    this.grain.value = RECORDING.grain
    this.strength.value = RECORDING.strength
    this.whole.value = whole
    this.held.value = memory[0].texture
    this.next.value = memory[1].texture

    const target = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    const autoClear = r.autoClear
    try {
      r.setRenderTarget(null)
      r.copyFramebufferToTexture(frame)
      r.autoClear = false
      for (const [i, into] of [a, b, memory[1], a, b, null].entries()) {
        this.quad.material = this.passes[i]
        r.setRenderTarget(into)
        this.quad.render(r)
      }
      memory.reverse()
    } finally {
      r.autoClear = autoClear
      r.setRenderTarget(target, face, mip)
    }
  }

  dispose() {
    this.frame.value?.dispose()
    this.frame.value = null
    for (const target of [...this.targets, ...this.memory]) target.dispose()
    for (const pass of this.passes) pass.dispose()
    this.quad.dispose()
  }
}

export function registerBodycamModule({ renderer, camera, settings, reducedMotion, register }: BodycamAPI): void {
  // Rounding errors are signed and small, so they need a half-float target.
  const { extensions } = renderer
  if (settings.quality === 'low') return
  if (!extensions.has('EXT_color_buffer_float') && !extensions.has('EXT_color_buffer_half_float')) return

  const recorder = new Recorder(renderer)
  const now = new THREE.Quaternion(), last = new THREE.Quaternion()
  let load = 0, time = 0
  // Reduced motion sends every picture whole, so nothing lingers or pulses.
  let whole = true
  register({
    order: 100, // after the chest camera has moved, and after its lens draws
    onInit() { camera.getWorldQuaternion(last) },
    onShot() { load = Math.max(load, reducedMotion ? 0 : RECORDING.shot) },
    onUpdate(dt) {
      if (reducedMotion || dt <= 0) return
      load = encoderLoad(load, camera.getWorldQuaternion(now).angleTo(last), dt)
      last.copy(now)
      if (wholeDue(time, time + dt)) {
        whole = true
        load = Math.max(load, RECORDING.refresh)
      }
      time += dt
    },
    onAfterRender() {
      recorder.draw(load, whole)
      whole = reducedMotion
    },
    dispose: () => recorder.dispose(),
  })
}
