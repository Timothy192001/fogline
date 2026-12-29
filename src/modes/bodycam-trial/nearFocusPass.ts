import * as THREE from 'three'
import { FOCUS, focusSpiral, focusTaps } from './nearFocus.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Lift what is too near to be sharp off the picture, at half size. Alpha is
// its blur radius over the widest one. Zero is in focus and never spreads.
const liftShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene, tDepth;
  uniform vec2 texel, clip;
  uniform vec3 lens; // sharp, softness, limit

  void main() {
    vec3 colour = vec3(0.0);
    float covered = 0.0, widest = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 p = vUv + texel * (vec2(float(i & 1), float(i >> 1)) - 0.5);
      float metres = clip.x * clip.y / (clip.y - (clip.y - clip.x) * texture2D(tDepth, p).r);
      float radius = min(1.0, lens.y * max(0.0, 1.0 / metres - 1.0 / lens.x) / lens.z);
      if (radius <= 0.0) continue;
      colour += min(texture2D(tScene, p).rgb, 8.0);
      covered += 1.0;
      widest = max(widest, radius);
    }
    gl_FragColor = covered > 0.0 ? vec4(colour / covered, widest) : vec4(0.0);
  }
`

// Every near point spreads its light evenly over its own disc, so it reaches
// past its outline and thins as it goes. Colour is premultiplied by coverage.
const spreadShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tLifted;
  uniform vec2 reach, spiral[TAPS];
  uniform float rows; // half-size pixels across the widest radius

  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < TAPS; i++) {
      vec4 near = texture2D(tLifted, vUv + spiral[i] * reach);
      if (near.a <= 0.0) continue;
      float d = length(spiral[i]);
      float weight = 2.0 * d / (float(TAPS) * near.a * near.a) * step(d, near.a);
      // Hand back to the full-size picture as the disc shrinks to a pixel.
      weight *= smoothstep(0.4, 1.4, near.a * rows);
      sum += vec4(near.rgb, 1.0) * weight;
    }
    gl_FragColor = sum;
  }
`

/** Put this in the shader that reads the scene, with `tNear` bound to the pass.
 * Half covered is already the outline itself, so it hides the sharp edge. */
export const nearFocusGLSL = /* glsl */ `
  #ifdef NEAR_FOCUS
    uniform sampler2D tNear;
    vec3 behindNear(vec3 colour, vec2 p) {
      // Between the texels on all four sides, to close the gaps in the spiral
      // round a bright point such as a night sight.
      vec2 d = 1.0 / vec2(textureSize(tNear, 0));
      vec4 near = 0.25 * (texture2D(tNear, p + d) + texture2D(tNear, p - d)
        + texture2D(tNear, p + vec2(d.x, -d.y)) + texture2D(tNear, p - vec2(d.x, -d.y)));
      return mix(colour, near.rgb / max(near.a, 0.0001), min(1.0, 2.0 * near.a));
    }
  #else
    #define behindNear(colour, p) (colour)
  #endif
`

export class NearFocus {
  readonly enabled: boolean
  readonly texture: { value: THREE.Texture }
  private readonly lifted: THREE.WebGLRenderTarget
  private readonly spread: THREE.WebGLRenderTarget
  private readonly lift: THREE.ShaderMaterial
  private readonly gather: THREE.ShaderMaterial

  constructor(options: THREE.RenderTargetOptions, quality: string) {
    const taps = focusTaps(quality)
    this.enabled = taps > 0
    // Alpha is a radius here, so blending two texels would invent a third.
    this.lifted = new THREE.WebGLRenderTarget(1, 1, { ...options, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter })
    this.spread = new THREE.WebGLRenderTarget(1, 1, options)
    this.texture = { value: this.spread.texture }
    const shared = { vertexShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false }
    this.lift = new THREE.ShaderMaterial({
      ...shared, name: 'NearFocusLift', fragmentShader: liftShader,
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, texel: { value: new THREE.Vector2() },
        clip: { value: new THREE.Vector2() }, lens: { value: new THREE.Vector3() },
      },
    })
    this.gather = new THREE.ShaderMaterial({
      ...shared, name: 'NearFocusSpread', fragmentShader: spreadShader, defines: { TAPS: Math.max(1, taps) },
      uniforms: {
        tLifted: { value: this.lifted.texture }, reach: { value: new THREE.Vector2() }, rows: { value: 0 },
        spiral: { value: focusSpiral(Math.max(1, taps)).map(([x, y]) => new THREE.Vector2(x, y)) },
      },
    })
  }

  /** `depth` belongs to the same frame as `picture`. */
  draw(pass: (shader: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) => void, picture: THREE.Texture,
    depth: THREE.Texture | null, camera: THREE.PerspectiveCamera, width: number, height: number) {
    if (!this.enabled) return
    const w = Math.ceil(width / 2), h = Math.ceil(height / 2)
    this.lifted.setSize(w, h)
    this.spread.setSize(w, h)
    const u = this.lift.uniforms
    u.tScene.value = picture
    u.tDepth.value = depth
    u.texel.value.set(1 / width, 1 / height)
    u.clip.value.set(camera.near, camera.far)
    u.lens.value.set(FOCUS.sharp, FOCUS.softness, FOCUS.limit)
    pass(this.lift, this.lifted)
    const g = this.gather.uniforms
    g.reach.value.set(FOCUS.limit * height / width, FOCUS.limit)
    g.rows.value = FOCUS.limit * h
    pass(this.gather, this.spread)
  }

  dispose() {
    for (const o of [this.lifted, this.spread, this.lift, this.gather]) o.dispose()
  }
}
