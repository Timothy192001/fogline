import * as THREE from 'three'
import { OCCLUSION, occlusionTaps } from './occlusion.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Half size. Light left in red, metres from the lens in green.
const searchShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform vec2 size, clip, slope;
  uniform float radius, close, widest, bias, strength, least;

  // Where the surface at p is, from the lens. Snapped to a texel, so that its
  // depth and its direction belong together. The middle of a half-size pixel
  // is the corner of four texels. The quarter keeps rounding from choosing
  // one for it, or two neighbours could turn out to be the same texel.
  vec3 surface(vec2 p) {
    p = (clamp(floor(p * size + 0.25), vec2(0.0), size - 1.0) + 0.5) / size;
    float z = clip.x * clip.y / (clip.y - (clip.y - clip.x) * texture2D(tDepth, p).r);
    return vec3((2.0 * p - 1.0) * slope * z, -z);
  }

  // Match hides in occlusion.ts.
  float hides(vec3 to, vec3 normal, float reach) {
    float squared = max(1e-8, dot(to, to));
    return max(0.0, 1.0 - squared / (reach * reach)) * max(0.0, dot(to, normal) / sqrt(squared) - bias);
  }

  void main() {
    vec3 at = surface(vUv);
    float z = -at.z;
    vec2 px = 1.0 / size;
    // Of the two neighbours on each axis, the one on the same surface.
    vec3 r = surface(vUv + vec2(px.x, 0.0)) - at, l = at - surface(vUv - vec2(px.x, 0.0));
    vec3 u = surface(vUv + vec2(0.0, px.y)) - at, d = at - surface(vUv - vec2(0.0, px.y));
    vec3 normal = cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d);
    normal /= max(length(normal), 1e-12);

    float reach = min(radius, z * close);
    float across = min(widest, 0.5 * reach / (slope.y * z));
    // Every pixel of a 4x4 tile searches differently, and always the same way.
    // The next pass averages exactly one tile, so no noise is left to crawl.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float turn = (cell.x + 4.0 * cell.y) / 16.0;
    float step_ = fract(turn * 7.0) + 0.03125;
    float sum = 0.0;
    for (int i = 0; i < TAPS; i++) {
      float angle = float(i) * 2.399963 + 6.2831853 * turn;
      vec2 p = sqrt((float(i) + step_) / float(TAPS)) * vec2(cos(angle), sin(angle));
      sum += hides(surface(vUv + across * p * vec2(size.y / size.x, 1.0)) - at, normal, reach);
    }
    gl_FragColor = vec4(max(least, 1.0 - strength * sum / float(TAPS)), z, 0.0, 1.0);
  }
`

const applyShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene, tDepth, tLeft;
  uniform vec2 clip, lit;

  void main() {
    vec4 c = texture2D(tScene, vUv);
    float z = clip.x * clip.y / (clip.y - (clip.y - clip.x) * texture2D(tDepth, vUv).r);
    ivec2 last = textureSize(tLeft, 0) - 1;
    ivec2 corner = ivec2(floor(vUv * vec2(last + 1) - 1.5));
    // Only from the same surface, or shade would leak round every edge.
    vec2 sum = vec2(1.0, 1.0) * 0.0001;
    for (int y = 0; y < 4; y++) {
      for (int x = 0; x < 4; x++) {
        vec2 s = texelFetch(tLeft, clamp(corner + ivec2(x, y), ivec2(0), last), 0).rg;
        sum += vec2(s.r, 1.0) * max(0.0, 1.0 - abs(s.g - z) / (0.04 + 0.05 * z));
      }
    }
    float y = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(c.rgb * mix(sum.x / sum.y, 1.0, smoothstep(lit.x, lit.y, y)), c.a);
  }
`

function material(name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    name, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    blending: THREE.NoBlending, toneMapped: false,
  })
}

/** `scene` needs a depth texture. Undefined on low quality, on phones and
 * without float targets, where the picture goes on as it was drawn. */
export function makeOcclusion(scene: THREE.WebGLRenderTarget, quality: string): OcclusionPass | undefined {
  const taps = occlusionTaps(quality, matchMedia('(pointer: coarse)').matches)
  return taps && scene.texture.type === THREE.HalfFloatType ? new OcclusionPass(scene, taps) : undefined
}

/** Darkens the drawn scene where its surfaces meet, from its depth alone. */
class OcclusionPass {
  private readonly left: THREE.WebGLRenderTarget
  private readonly shaded: THREE.WebGLRenderTarget
  private readonly search: THREE.ShaderMaterial
  private readonly apply: THREE.ShaderMaterial

  constructor(scene: THREE.WebGLRenderTarget, taps: number) {
    const options = { type: THREE.HalfFloatType, depthBuffer: false }
    this.left = new THREE.WebGLRenderTarget(1, 1, {
      ...options, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    })
    this.shaded = new THREE.WebGLRenderTarget(1, 1, options)
    const clip = { value: new THREE.Vector2() }, tDepth = { value: scene.depthTexture }
    this.search = material('Occlusion search', searchShader, {
      tDepth, clip, size: { value: new THREE.Vector2() }, slope: { value: new THREE.Vector2() },
      radius: { value: 0 }, close: { value: 0 }, widest: { value: 0 },
      bias: { value: 0 }, strength: { value: 0 }, least: { value: 0 },
    })
    this.search.defines = { TAPS: taps }
    this.apply = material('Occlusion', applyShader, {
      tScene: { value: scene.texture }, tDepth, clip, tLeft: { value: this.left.texture },
      lit: { value: new THREE.Vector2() },
    })
  }

  /** Returns the shaded picture, overwritten by the next call. Undefined
   * while the strength is zero. */
  draw(pass: (shader: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) => void,
    camera: THREE.PerspectiveCamera, width: number, height: number): THREE.Texture | undefined {
    const c = OCCLUSION, u = this.search.uniforms
    if (!(c.strength > 0)) return
    this.left.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    this.shaded.setSize(width, height)
    u.clip.value.set(camera.near, camera.far)
    u.size.value.set(width, height)
    const [x, , , , , y] = camera.projectionMatrix.elements
    u.slope.value.set(1 / x, 1 / y)
    u.radius.value = c.radius
    u.close.value = c.close
    u.widest.value = c.widest
    u.bias.value = c.bias
    u.strength.value = c.strength
    u.least.value = c.floor
    this.apply.uniforms.lit.value.fromArray(c.lit)
    pass(this.search, this.left)
    pass(this.apply, this.shaded)
    return this.shaded.texture
  }

  dispose(): void {
    this.left.dispose()
    this.shaded.dispose()
    this.search.dispose()
    this.apply.dispose()
  }
}
