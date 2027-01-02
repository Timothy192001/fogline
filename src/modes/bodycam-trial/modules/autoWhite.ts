import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { WHITE, advanceBalance, aimBalance, readWarmth, startBalance, whiteGains } from '../autoWhite.ts'
import type { BodycamAPI } from '../registry.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Spread sixteen filtered samples over each cell, enough to average the grain.
const shrink = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D frame;
  const vec2 cells = vec2(${WHITE.columns}.0, ${WHITE.rows}.0);
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      vec2 p = (vec2(float(i % 4), float(i / 4)) + 0.5) / 4.0 - 0.5;
      sum += texture2D(frame, vUv + p / cells).rgb;
    }
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`

const balance = /* glsl */ `
  uniform vec3 gains;
  void main() { gl_FragColor = vec4(0.5 * gains, 1.0); }
`

/** Works on the finished frame, in display values. The picture is only copied
 * for a reading. The correction itself is a single blended quad. */
class WhiteBalance {
  readonly gains = { value: new THREE.Vector3(1, 1, 1) }
  private readonly frame = { value: null as THREE.FramebufferTexture | null }
  private readonly size = new THREE.Vector2()
  private readonly thumbnail = new THREE.WebGLRenderTarget(WHITE.columns, WHITE.rows, { depthBuffer: false })
  private readonly pixels = new Uint8Array(WHITE.columns * WHITE.rows * 4)
  private readonly quad = new FullScreenQuad()
  private readonly shrink = new THREE.ShaderMaterial({
    name: 'WhiteMeter', vertexShader, fragmentShader: shrink, uniforms: { frame: this.frame },
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  })
  // source * destination + destination * source: twice the product, so half
  // a gain is written and channels can go up as well as down.
  private readonly apply = new THREE.ShaderMaterial({
    name: 'WhiteBalance', vertexShader, fragmentShader: balance, uniforms: { gains: this.gains },
    depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  })

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  private pass(material: THREE.ShaderMaterial, into: THREE.WebGLRenderTarget | null) {
    const { renderer: r } = this
    const target = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    const autoClear = r.autoClear
    try {
      r.autoClear = false
      r.setRenderTarget(into)
      this.quad.material = material
      this.quad.render(r)
    } finally {
      r.autoClear = autoClear
      r.setRenderTarget(target, face, mip)
    }
  }

  /** The picture before it is corrected, so the meter never chases itself.
   * Read back a few frames later, without holding up the renderer. */
  async read(): Promise<Uint8Array> {
    const { renderer: r } = this
    const { x: w, y: h } = r.getDrawingBufferSize(this.size)
    let frame = this.frame.value
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      frame = new THREE.FramebufferTexture(w, h)
      frame.minFilter = frame.magFilter = THREE.LinearFilter
      this.frame.value = frame
    }
    const target = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    try {
      r.setRenderTarget(null)
      r.copyFramebufferToTexture(frame)
    } finally {
      r.setRenderTarget(target, face, mip)
    }
    this.pass(this.shrink, this.thumbnail)
    await r.readRenderTargetPixelsAsync(this.thumbnail, 0, 0, WHITE.columns, WHITE.rows, this.pixels)
    return this.pixels
  }

  draw() { this.pass(this.apply, null) }

  dispose() {
    this.frame.value?.dispose()
    this.frame.value = null
    this.thumbnail.dispose()
    this.shrink.dispose()
    this.apply.dispose()
    this.quad.dispose()
  }
}

/** Swing from a wall lamp to the flashlight and the hall runs cold for a
 * moment before the camera catches up. Compare with &skip=autoWhite. */
export function registerBodycamModule({ renderer, register }: BodycamAPI): void {
  const white = new WhiteBalance(renderer)
  const state = startBalance()
  let next = 0, blind = 0, reading = false, gone = false

  function meter() {
    reading = true
    white.read().then(pixels => {
      if (!gone) aimBalance(state, readWarmth(pixels))
    }).catch(error => {
      // A lost context, most likely. Keep the last balance.
      if (!gone) console.warn('Bodycam Trial could not read its white balance', error)
      next = Infinity
    }).finally(() => { reading = false })
  }

  register({
    order: 90, // after the chest lens has drawn, before the recording compresses it
    onShot() { blind = WHITE.blind },
    onUpdate(dt) {
      next -= dt
      blind -= dt
      advanceBalance(state, dt)
    },
    onAfterRender({ dark }) {
      const { width, height } = renderer.domElement
      if (dark || width < 1 || height < 1) return
      if (next <= 0 && blind <= 0 && !reading) {
        next = WHITE.every
        meter()
      }
      if (Math.abs(state.now) < 0.002) return
      white.gains.value.fromArray(whiteGains(state.now))
      white.draw()
    },
    dispose() {
      gone = true
      white.dispose()
    },
  })
}
