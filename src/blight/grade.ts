// Post-processing discipline (Step 23): keep it minimal and natural. A mild bloom that only fires and the beacon
// reach, a colour grade per moment (night defence, dawn, inside the Keep), a light vignette, and fine film grain on
// High/Ultra. No lens flare and no chromatic aberration. Depth of field only on the Close-up Bench (post.ts).
import * as THREE from 'three'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

export const BLOOM = {
  /** Linear brightness (before tone mapping) where glow starts: high enough that only flames and the beacon glow. */
  threshold: 2.2,
  knee: 0.8,
  /** Glow strength. Mild: a zombie walking in front of a brazier must stay a clear dark shape. */
  strength: 0.12,
  /** Blur levels (each half the size of the one before). */
  levels: 5,
}

export interface Grade { lift: [number, number, number]; gamma: [number, number, number]; gain: [number, number, number]; saturation: number; vignette: number; grain: number }
export type Moment = 'night' | 'dawn' | 'keep'

/** Colour grades, applied in screen colours after tone mapping. Small numbers: nothing should look filtered. */
export const GRADES: Record<Moment, Grade> = {
  // night defence: cool blue lift in the shadows, fire highlights left warm, slightly muted colour
  night: { lift: [0, 0.004, 0.012], gamma: [1, 1, 1.02], gain: [1, 0.99, 0.97], saturation: 0.9, vignette: 0.22, grain: 0.03 },
  // dawn: warm low light, shadows lifted a touch, colour coming back
  dawn: { lift: [0.01, 0.006, 0.002], gamma: [1.02, 1, 0.98], gain: [1.04, 1, 0.94], saturation: 0.97, vignette: 0.18, grain: 0.025 },
  // inside the Old Keep: candle and hearth light, deep warm shadows, a heavier vignette
  keep: { lift: [0.006, 0.003, 0], gamma: [1, 0.99, 0.98], gain: [1.04, 0.98, 0.93], saturation: 0.85, vignette: 0.34, grain: 0.03 },
}

/** Blend two grades (moments change over a few seconds). */
export function mixGrade(a: Grade, b: Grade, t: number): Grade {
  const m = (x: number, y: number) => x + (y - x) * t
  const v = (x: [number, number, number], y: [number, number, number]): [number, number, number] => [m(x[0], y[0]), m(x[1], y[1]), m(x[2], y[2])]
  return { lift: v(a.lift, b.lift), gamma: v(a.gamma, b.gamma), gain: v(a.gain, b.gain), saturation: m(a.saturation, b.saturation), vignette: m(a.vignette, b.vignette), grain: m(a.grain, b.grain) }
}

/** The grade on one colour (0..1 screen values), as the shader does it (tests). */
export function gradeColor(c: [number, number, number], g: Grade): [number, number, number] {
  const out = c.map((x, i) => Math.pow(Math.max(0, g.gain[i] * (x + g.lift[i] * (1 - x))), 1 / g.gamma[i])) as [number, number, number]
  const l = out[0] * 0.2126 + out[1] * 0.7152 + out[2] * 0.0722
  return out.map((x) => l + (x - l) * g.saturation) as [number, number, number]
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const PREFILTER = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold, uKnee; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
           + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
    c *= 0.25;
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    float w = max(soft, br - uThreshold) / max(br, 1e-4);
    gl_FragColor = vec4(min(c * w, vec3(30.0)), 1.0); // clamp: one blazing pixel must not flash the screen
  }`
const DOWN = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec3 s = texture2D(tSrc, vUv).rgb * 4.0 + texture2D(tSrc, vUv - uTexel).rgb + texture2D(tSrc, vUv + uTexel).rgb
           + texture2D(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tSrc, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
    gl_FragColor = vec4(s / 8.0, 1.0);
  }`
const UP = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec2 h = uTexel;
    vec3 s = texture2D(tSrc, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(-h.x, h.y)).rgb * 2.0
           + texture2D(tSrc, vUv + vec2(0.0, h.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(h.x, h.y)).rgb * 2.0
           + texture2D(tSrc, vUv + vec2(h.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(h.x, -h.y)).rgb * 2.0
           + texture2D(tSrc, vUv + vec2(0.0, -h.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(-h.x, -h.y)).rgb * 2.0;
    gl_FragColor = vec4(s / 12.0, 1.0);
  }`
const COMBINE = /* glsl */ `
  uniform sampler2D tSrc, tBloom; uniform float uStrength; varying vec2 vUv;
  void main() { vec4 c = texture2D(tSrc, vUv); gl_FragColor = vec4(c.rgb + texture2D(tBloom, vUv).rgb * uStrength, c.a); }`

/** Mild bloom on the linear frame (before tone mapping), worked out on small copies of the frame. */
export class BlightBloomPass extends Pass {
  private mips: THREE.WebGLRenderTarget[] = []
  private quad: FullScreenQuad
  private pre: THREE.ShaderMaterial
  private down: THREE.ShaderMaterial
  private up: THREE.ShaderMaterial
  private combine: THREE.ShaderMaterial

  constructor() {
    super()
    const mat = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false })
    this.pre = mat(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.5 } })
    this.down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } })
    this.up = mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } })
    this.up.blending = THREE.AdditiveBlending
    this.combine = mat(COMBINE, { tSrc: { value: null }, tBloom: { value: null }, uStrength: { value: 0 } })
    this.quad = new FullScreenQuad(this.pre)
  }

  setSize(w: number, h: number): void {
    for (const m of this.mips) m.dispose()
    this.mips = []
    let mw = Math.max(1, w >> 1), mh = Math.max(1, h >> 1)
    for (let i = 0; i < BLOOM.levels; i++) {
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, depthBuffer: false }))
      mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1)
    }
  }

  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, src: THREE.Texture, dst: THREE.WebGLRenderTarget | null, tx: number, ty: number, clear = true): void {
    m.uniforms.tSrc.value = src
    if (m.uniforms.uTexel) m.uniforms.uTexel.value.set(tx, ty)
    this.quad.material = m
    r.setRenderTarget(dst)
    if (clear) r.clear()
    this.quad.render(r)
  }

  render(r: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const mips = this.mips
    if (!mips.length) return
    this.pre.uniforms.uThreshold.value = BLOOM.threshold
    this.pre.uniforms.uKnee.value = BLOOM.knee
    this.pass(r, this.pre, read.texture, mips[0], 1 / read.width, 1 / read.height)
    for (let i = 1; i < mips.length; i++) this.pass(r, this.down, mips[i - 1].texture, mips[i], 0.5 / mips[i - 1].width, 0.5 / mips[i - 1].height)
    const auto = r.autoClear
    r.autoClear = false
    for (let i = mips.length - 1; i > 0; i--) this.pass(r, this.up, mips[i].texture, mips[i - 1], 0.5 / mips[i].width, 0.5 / mips[i].height, false)
    r.autoClear = auto
    this.combine.uniforms.tBloom.value = mips[0].texture
    this.combine.uniforms.uStrength.value = BLOOM.strength
    this.pass(r, this.combine, read.texture, this.renderToScreen ? null : write, 0, 0)
  }

  dispose(): void {
    for (const m of this.mips) m.dispose()
    for (const m of [this.pre, this.down, this.up, this.combine]) m.dispose()
    this.quad.dispose()
  }
}

/** The grade, vignette and grain, in screen colours (after tone mapping). */
export const GradeShader = {
  name: 'BlightGrade',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uLift: { value: new THREE.Vector3() }, uGamma: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: new THREE.Vector3(1, 1, 1) },
    uSat: { value: 1 }, uVignette: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 uLift, uGamma, uGain; uniform float uSat, uVignette, uGrain, uTime, uAspect; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = clamp(t.rgb, 0.0, 1.0);
      c = pow(max(uGain * (c + uLift * (1.0 - c)), 0.0), 1.0 / uGamma);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      float d = length((vUv - 0.5) * vec2(uAspect, 1.0));
      c *= 1.0 - uVignette * smoothstep(0.4, 1.0, d);
      // fine grain, mostly in the darks, a new pattern each frame
      float n = hash(vUv * uRes + fract(uTime * 7.31) * 113.0) - 0.5;
      c += n * uGrain * (1.0 - l);
      gl_FragColor = vec4(c, t.a);
    }`,
}

/** Set the grade pass's uniforms from a grade. */
export function setGrade(u: Record<string, THREE.IUniform>, g: Grade, grain: boolean): void {
  u.uLift.value.set(...g.lift)
  u.uGamma.value.set(...g.gamma)
  u.uGain.value.set(...g.gain)
  u.uSat.value = g.saturation
  u.uVignette.value = g.vignette
  u.uGrain.value = grain ? g.grain : 0
}
