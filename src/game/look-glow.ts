// Graphics pass 2 (GRAPHICS_PLAN.md, G10): light in wet air. Around every fire and lantern the rain and mist
// catch the light: a soft warm haze that breathes with the flames. One instanced, additive draw call; each
// glow is a camera-facing disc pulled a little towards the camera (so the parapet still hides it), fading with
// the scene's fog. Fire glows follow their fire's light (flicker, and out when the fire's light is off).
import * as THREE from 'three'

export const GLOW = {
  /** Fire haze: radius per unit of fire size (m), strength. */
  fire: { radius: 5.5, strength: 0.26, color: 0xff7a34 },
  /** Lantern halo: radius (m), strength. */
  lamp: { radius: 1.5, strength: 0.22, color: 0xffb46a },
}

interface Spot { p: THREE.Vector3; size: number; lit: boolean; light?: THREE.PointLight }

const VERT = /* glsl */ `
  attribute float aGlow;
  varying vec2 vUv; varying float vGlow; varying vec3 vCol; varying float vDepth;
  void main() {
    vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float r = length(instanceMatrix[0].xyz);
    c.xyz += normalize(-c.xyz) * r * 0.5; // in front of the light, so walls between still hide it
    c.xy += position.xy * r * vec2(0.8, 1.15); // a little taller than wide: the haze rises
    vUv = position.xy;
    vGlow = aGlow;
    vCol = instanceColor;
    vDepth = -c.z;
    gl_Position = projectionMatrix * c;
  }`
const FRAG = /* glsl */ `
  uniform float uFog;
  varying vec2 vUv; varying float vGlow; varying vec3 vCol; varying float vDepth;
  void main() {
    float d = length(vUv);
    if (d >= 1.0) discard;
    float a = (exp(-d * d * 9.0) * 0.6 + exp(-d * d * 3.0) * 0.4) * (1.0 - d * d); // bright core, faint wide skirt, zero at the rim
    float fog = exp(-uFog * uFog * vDepth * vDepth);
    float near = smoothstep(0.5, 3.0, vDepth); // fades out as you walk into it
    gl_FragColor = vec4(vCol * a * vGlow * fog * near, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Glows {
  readonly mesh: THREE.InstancedMesh
  private glow: THREE.InstancedBufferAttribute
  private uFog = { value: 0.012 }
  private t = 0

  constructor(private scene: THREE.Scene, private fires: readonly Spot[], private lamps: readonly THREE.Vector3[]) {
    const n = fires.length + lamps.length
    const g = new THREE.PlaneGeometry(2, 2)
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
    g.setAttribute('aGlow', this.glow)
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uFog: this.uFog },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    this.mesh = new THREE.InstancedMesh(g, m, n)
    this.mesh.name = 'look-glows'
    this.mesh.frustumCulled = false // each glow is moved in the shader; a handful of quads
    this.mesh.renderOrder = 5
    const M = new THREE.Matrix4(), col = new THREE.Color()
    fires.forEach((f, i) => {
      const r = GLOW.fire.radius * f.size
      M.makeScale(r, r, r).setPosition(f.p.x, f.p.y + 1.6 * f.size, f.p.z)
      this.mesh.setMatrixAt(i, M)
      this.mesh.setColorAt(i, col.set(GLOW.fire.color))
    })
    lamps.forEach((p, j) => {
      const r = GLOW.lamp.radius
      M.makeScale(r, r, r).setPosition(p.x, p.y, p.z)
      this.mesh.setMatrixAt(fires.length + j, M)
      this.mesh.setColorAt(fires.length + j, col.set(GLOW.lamp.color))
    })
    scene.add(this.mesh)
  }

  update(dt: number): void {
    this.t += dt
    const fog = this.scene.fog as THREE.FogExp2 | null
    this.uFog.value = fog && 'density' in fog ? fog.density : 0
    const a = this.glow.array as Float32Array
    this.fires.forEach((f, i) => {
      // big fires: follow their light (flicker; off on the low tier, where the light is off: then a steady glow)
      const L = f.light
      // (fires.ts sets intensity = 120 * size^2 * flicker)
      const flick = L && L.intensity > 0 ? Math.min(1.6, L.intensity / (120 * f.size * f.size)) : 0.85 + 0.15 * Math.sin(this.t * 7 + i * 1.7) * Math.sin(this.t * 3.1 + i)
      a[i] = GLOW.fire.strength * (f.lit ? 1 : 0.55) * flick
    })
    for (let j = 0; j < this.lamps.length; j++) a[this.fires.length + j] = GLOW.lamp.strength * (0.94 + 0.06 * Math.sin(this.t * 9 + j * 2.3))
    this.glow.needsUpdate = true
  }
}
