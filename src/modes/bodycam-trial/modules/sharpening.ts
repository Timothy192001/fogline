import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { BodycamAPI } from '../registry.ts'
import { RING, SHARPEN, outlineRadius } from '../sharpening.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Brightness only. Sharpening the colours too would tint every outline.
const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D frame;
  uniform vec2 ring[${RING.length}];
  uniform vec2 reach, shade;
  uniform float amount, soft, core, pale, dark;

  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

  // Match \`outline\` in ../sharpening.ts.
  float outline(float y, float around) {
    float detail = y - around;
    float edge = max(0.0, abs(detail) - core) * amount;
    float most = detail > 0.0 ? pale : dark;
    return sign(detail) * smoothstep(shade.x, shade.y, around) * most * edge / (most + edge);
  }

  void main() {
    // Between pixels, where filtering averages.
    vec2 d = soft * reach, e = vec2(d.x, -d.y);
    vec3 mean = 0.25 * (texture2D(frame, vUv + d).rgb + texture2D(frame, vUv - d).rgb
                      + texture2D(frame, vUv + e).rgb + texture2D(frame, vUv - e).rgb);
    // Match \`soften\` in ../sharpening.ts.
    vec3 c = mean + clamp(texture2D(frame, vUv).rgb - mean, -core, core);
    float around = 0.0;
    for (int i = 0; i < ${RING.length}; i++) around += luma(texture2D(frame, vUv + ring[i] * reach).rgb);
    gl_FragColor = vec4(clamp(c + outline(luma(mean), around / ${RING.length}.0), 0.0, 1.0), 1.0);
  }
`

/** Runs on the finished frame, on display values, with no exposure or
 * transfer function. */
class Sharpener {
  private readonly size = new THREE.Vector2()
  private readonly frame = { value: null as THREE.FramebufferTexture | null }
  private readonly material = new THREE.ShaderMaterial({
    name: 'Sharpening', vertexShader, fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: {
      frame: this.frame, ring: { value: RING.map(([x, y]) => new THREE.Vector2(x, y)) },
      reach: { value: new THREE.Vector2() }, shade: { value: new THREE.Vector2() },
      amount: { value: 0 }, soft: { value: 0 }, core: { value: 0 }, pale: { value: 0 }, dark: { value: 0 },
    },
  })
  private readonly quad = new FullScreenQuad(this.material)

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  draw() {
    const { renderer: r } = this
    const { x: w, y: h } = r.getDrawingBufferSize(this.size)
    if (w < 1 || h < 1 || SHARPEN.amount <= 0) return
    let frame = this.frame.value
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      frame = new THREE.FramebufferTexture(w, h)
      frame.minFilter = frame.magFilter = THREE.LinearFilter
      this.frame.value = frame
    }
    const u = this.material.uniforms
    u.reach.value.set(1 / w, 1 / h).multiplyScalar(outlineRadius(h))
    u.shade.value.fromArray(SHARPEN.shade)
    for (const name of ['amount', 'soft', 'core', 'pale', 'dark'] as const) u[name].value = SHARPEN[name]

    const target = r.getRenderTarget()
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel()
    const autoClear = r.autoClear
    try {
      r.setRenderTarget(null)
      r.copyFramebufferToTexture(frame)
      r.autoClear = false
      this.quad.render(r)
    } finally {
      r.autoClear = autoClear
      r.setRenderTarget(target, face, mip)
    }
  }

  dispose() {
    this.frame.value?.dispose()
    this.frame.value = null
    this.material.dispose()
    this.quad.dispose()
  }
}

/** Compare with &skip=sharpening. */
export function registerBodycamModule({ renderer, settings, register }: BodycamAPI): void {
  if (settings.quality === 'low') return // like the recording
  const sharpener = new Sharpener(renderer)
  register({
    order: 95, // after the lens and anything that grades the picture, before the recording compresses it
    onAfterRender({ dark }) { if (!dark) sharpener.draw() },
    dispose: () => sharpener.dispose(),
  })
}
