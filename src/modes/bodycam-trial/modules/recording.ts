import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BLOCK, RECORDING, cosines, encoderLoad, steps, videoSize } from '../recording.ts'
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

// At 4:1 and beyond, one linear read misses the edges of each video pixel.
// Average non-overlapping 2x2 groups once, before all eight row frequencies
// need them. Clamp-to-edge extends the last group through the block padding.
const reduce = /* glsl */ `
  uniform sampler2D source;
  uniform int pairs;
  void main() {
    vec2 first = floor(gl_FragCoord.xy) * float(pairs) + 0.5;
    vec2 stepUV = 2.0 / vec2(textureSize(source, 0));
    vec3 sum = vec3(0.0);
    for (int y = 0; y < pairs; y++) {
      for (int x = 0; x < pairs; x++) {
        sum += texture2D(source, (first + vec2(x, y)) * stepUV).rgb;
      }
    }
    gl_FragColor = vec4(sum / float(pairs * pairs), 1.0);
  }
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

// Finish the transform, then keep only what rounding does to each frequency.
// The picture itself never passes through the smaller buffers.
const quantiseColumns = /* glsl */ `
  ${transform}
  uniform vec2 steps[${BLOCK * BLOCK}];
  uniform float coarse, dead, grain;
  vec3 quantise(vec3 value, vec3 s, bool mean) {
    float d = mean ? 0.0 : dead;
    vec3 kept = sign(value) * floor(abs(value) / s + 0.5 - d) * s;
    return mix(kept, value, vec3(lessThan(abs(value), vec3(mean ? 0.0 : grain))));
  }
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int u = at.x % N, v = at.y % N;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < N; i++) {
      sum += cosines[v * N + i] * texelFetch(source, ivec2(at.x, at.y - v + i), 0).rgb;
    }
    // The mean rounds to nearest, or the whole picture would darken. It also
    // holds its step under load, or the dark walls would flash.
    bool mean = u + v == 0;
    vec3 s = steps[v * N + u].xyy * (mean ? 1.0 : coarse);
    gl_FragColor = vec4(quantise(sum, s, mean) - sum, 1.0);
  }
`

const inverse = (row: boolean) => /* glsl */ `
  ${transform}
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int k = at.${row ? 'x' : 'y'} % N;
    vec3 sum = vec3(0.0);
    for (int f = 0; f < N; f++) {
      ivec2 p = ${row ? 'ivec2(at.x - k + f, at.y)' : 'ivec2(at.x, at.y - k + f)'};
      sum += cosines[f * N + k] * texelFetch(source, p, 0).rgb;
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
  private readonly quad = new FullScreenQuad()
  private readonly prefilter: THREE.ShaderMaterial
  private readonly rowSource = { value: null as THREE.Texture | null }
  private readonly passes: THREE.ShaderMaterial[]
  private readonly pixel = { value: new THREE.Vector2() }
  private readonly extent = { value: new THREE.Vector2() }
  private readonly table = { value: steps() }
  private readonly coarse = { value: 1 }
  private readonly dead = { value: 0 }
  private readonly grain = { value: 0 }
  private readonly strength = { value: 0 }

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(BLOCK, BLOCK, {
      type: THREE.HalfFloatType, depthBuffer: false,
    }))
    const [a, b] = this.targets.map(target => ({ value: target.texture }))
    const table = { value: cosines() }
    const { pixel, extent, coarse, dead, grain, strength } = this
    const pass = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        name, vertexShader, fragmentShader, uniforms,
        depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      })
    this.prefilter = pass('ReduceFrame', reduce, { source: this.frame, pairs: { value: 1 } })
    this.passes = [
      pass('EncodeRows', forwardRows, { source: this.rowSource, cosines: table, pixel }),
      pass('EncodeColumns', quantiseColumns, { source: a, cosines: table, steps: this.table, coarse, dead, grain }),
      pass('DecodeColumns', inverse(false), { source: b, cosines: table }),
      pass('DecodeRows', inverse(true), { source: a, cosines: table }),
      pass('Playback', playback, { frame: this.frame, source: b, extent, strength }),
    ]
  }

  draw(load: number) {
    const { renderer: r, targets: [a, b] } = this
    const { x: w, y: h } = r.getDrawingBufferSize(this.size)
    if (w < 1 || h < 1 || RECORDING.strength <= 0) return
    const video = videoSize(w, h)
    let frame = this.frame.value
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      frame = new THREE.FramebufferTexture(w, h)
      frame.minFilter = frame.magFilter = THREE.LinearFilter
      this.frame.value = frame
      for (const target of this.targets) target.setSize(video.width, video.height)
      this.prefilter.uniforms.pairs.value = video.pairs
      if (video.pairs > 1) {
        this.rowSource.value = b.texture
        this.pixel.value.set(1 / video.width, 1 / video.height)
      } else {
        this.rowSource.value = frame
        this.pixel.value.set(video.shrink / w, video.shrink / h)
      }
      this.extent.value.set(w / video.shrink / video.width, h / video.shrink / video.height)
    }
    this.table.value = steps()
    this.coarse.value = 1 + RECORDING.surge * load
    this.dead.value = RECORDING.dead
    this.grain.value = RECORDING.grain
    this.strength.value = RECORDING.strength

    const target = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    const autoClear = r.autoClear
    try {
      r.setRenderTarget(null)
      r.copyFramebufferToTexture(frame)
      r.autoClear = false
      if (video.pairs > 1) {
        // B is free until EncodeColumns. Playback still reads the original frame.
        this.quad.material = this.prefilter
        r.setRenderTarget(b)
        this.quad.render(r)
      }
      for (const [i, into] of [a, b, a, b, null].entries()) {
        this.quad.material = this.passes[i]
        r.setRenderTarget(into)
        this.quad.render(r)
      }
    } finally {
      r.autoClear = autoClear
      r.setRenderTarget(target, face, mip)
    }
  }

  dispose() {
    this.frame.value?.dispose()
    this.frame.value = null
    this.rowSource.value = null
    this.prefilter.dispose()
    for (const target of this.targets) target.dispose()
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
  let load = 0
  register({
    order: 100, // after the chest camera has moved, and after its lens draws
    onInit() { camera.getWorldQuaternion(last) },
    onShot() { load = Math.max(load, reducedMotion ? 0 : RECORDING.shot) },
    onUpdate(dt) {
      if (reducedMotion || dt <= 0) return
      load = encoderLoad(load, camera.getWorldQuaternion(now).angleTo(last), dt)
      last.copy(now)
    },
    onAfterRender: () => recorder.draw(load),
    dispose: () => recorder.dispose(),
  })
}
