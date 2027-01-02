import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { GAIN, advanceGain, aimGain, readLight, startGain, turnUp } from '../autoGain.ts'
import { BODYCAM_POSTFX } from '../postfx.ts'
import type { BodycamAPI } from '../registry.ts'

// Sixteen filtered samples in each cell, enough to average the grain away.
const shrink = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D frame;
  const vec2 cells = vec2(${GAIN.columns}.0, ${GAIN.rows}.0);
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      vec2 p = (vec2(float(i % 4), float(i / 4)) + 0.5) / 4.0 - 0.5;
      sum += texture2D(frame, vUv + p / cells).rgb;
    }
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`

/** Reads the finished picture back at thumbnail size, a few frames late and
 * without holding up the renderer. */
class Meter {
  private readonly frame = { value: null as THREE.FramebufferTexture | null }
  private readonly size = new THREE.Vector2()
  private readonly thumbnail = new THREE.WebGLRenderTarget(GAIN.columns, GAIN.rows, { depthBuffer: false })
  private readonly pixels = new Uint8Array(GAIN.columns * GAIN.rows * 4)
  private readonly material = new THREE.ShaderMaterial({
    name: 'GainMeter', uniforms: { frame: this.frame }, fragmentShader: shrink,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  })
  private readonly quad = new FullScreenQuad(this.material)

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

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
      r.setRenderTarget(this.thumbnail)
      this.quad.render(r)
    } finally {
      r.setRenderTarget(target, face, mip)
    }
    await r.readRenderTargetPixelsAsync(this.thumbnail, 0, 0, GAIN.columns, GAIN.rows, this.pixels)
    return this.pixels
  }

  dispose() {
    this.frame.value?.dispose()
    this.frame.value = null
    this.thumbnail.dispose()
    this.material.dispose()
    this.quad.dispose()
  }
}

/** Compare with &skip=autoGain. */
export function registerBodycamModule({ renderer, reducedMotion, register }: BodycamAPI): void {
  if (reducedMotion) return // a picture that pumps is what they asked not to see
  const meter = new Meter(renderer)
  const gain = startGain()
  let next = 0, blind = 0, reading = false, gone = false
  let restore: (() => void) | undefined

  function measure() {
    reading = true
    // The player's own brightness setting is not light in the hall either.
    const exposed = Math.exp(gain.now) * renderer.toneMappingExposure
    const { highlightGain, black } = BODYCAM_POSTFX
    meter.read().then(pixels => {
      if (!gone && blind <= 0) aimGain(gain, readLight(pixels, exposed, highlightGain, black[1]))
    }).catch(error => {
      // A lost context, most likely. Keep the last gain.
      if (!gone) console.warn('Bodycam Trial could not read its gain', error)
      next = Infinity
    }).finally(() => { reading = false })
  }

  function putBack() {
    restore?.()
    restore = undefined
  }

  register({
    order: 80, // after the chest lens has drawn, before the recording compresses it
    onShot() { blind = GAIN.blind },
    onUpdate(dt) {
      next -= dt
      blind -= dt
      advanceGain(gain, dt)
    },
    onBeforeRender() {
      putBack()
      restore = turnUp(BODYCAM_POSTFX, Math.exp(gain.now))
    },
    onAfterRender({ dark }) {
      putBack()
      const { width, height } = renderer.domElement
      if (dark || reading || next > 0 || blind > 0 || width < 1 || height < 1) return
      next = GAIN.every
      measure()
    },
    dispose() {
      gone = true
      putBack()
      meter.dispose()
    },
  })
}
