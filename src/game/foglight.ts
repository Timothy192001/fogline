// Fog and light pass (plan Step 96; timings and curves in rules/foglight.ts, tested).
// - The fog wall: a band of soft fog puffs (one instanced draw, 2 triangles a puff) that rolls in from the far side of
//   no-man's-land at the start of each round (Last Stand: at dusk and in the small hours) and settles into the fog,
//   while the scene's fog thickens as it arrives. Lit from above by the moon, warmed by a flare.
// - Dawn: the same band rises and thins as the fog lifts; `dawn(stage, k)` brings in a low warm light (sun and sky
//   colours, the sky dome's horizon) for the Signal Quest's ending, and puts the night back exactly as it was after.
// The searchlight's and the flares' beams are in searchlight.ts and atmosphere.ts (they read the scene's fog).
import * as THREE from 'three'
import type { ConcreteTier } from '../engine/perf.ts'
import type { Stage } from '../engine/stage.ts'
import { softTexture } from './atmosphere.ts'
import { outsideHeight } from './map.ts'
import { FOGLIGHT, wallAt, roundStrength, standWall, standDawn, smallHoursFog, dawnFog, type WallState } from './rules/foglight.ts'
import { STAND_DAWN } from './rules/night.ts'

export interface FogCtx {
  /** Hold the Line: the round, and whether it's the break between rounds. */
  hold: boolean; wave: number; inBreak: boolean
  /** Last Stand at night: seconds into the night. */
  stand: boolean; nightT: number
  /** The Signal Quest's dawn (0..1). */
  signalK: number
  /** ?debug F: fog off. */
  off: boolean
  /** The flare's brightness now (0..1). */
  flare: number
}

const WARM = new THREE.Color(0xffc890)
const MOON = new THREE.Color(0x1c232a)
const GREY = new THREE.Color()

export class FogLight {
  private mesh: THREE.Mesh
  private mat: THREE.ShaderMaterial
  private max: number
  private base: Float32Array // per puff: x, z offset, width, height
  private pos: THREE.InstancedBufferAttribute // per puff: x, y, z, alpha
  private wave = 0
  private wallT = -1
  private strength = 1
  private time = 0
  private snap: { sun: THREE.Color; sky: THREE.Color; ground: THREE.Color; exp: number; u: Record<string, THREE.Color | number> } | null = null
  /** The tuning table (so it can be tried live from the console: fogline.fogLight.tune.wall.opacity = 0.6). */
  readonly tune = FOGLIGHT
  /** What the wall is doing now (for ?debug and tests in the page). */
  state: WallState = wallAt(-1)

  constructor(scene: THREE.Scene, private tier: () => ConcreteTier) {
    const W = FOGLIGHT.wall
    this.max = W.puffs.high
    let s = 41
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    this.base = new Float32Array(this.max * 4)
    for (let i = 0; i < this.max; i++) {
      // spread evenly across the field (so any count from the front of the list still covers it), jittered, in two rows
      const u = ((i * 0.618034) % 1)
      this.base.set([-135 + u * 270 + (r() - 0.5) * 8, (i % 2) * -7 + (r() - 0.5) * 4, W.width[0] + r() * (W.width[1] - W.width[0]), W.height[0] + r() * (W.height[1] - W.height[0])], i * 4)
    }
    const g = new THREE.InstancedBufferGeometry()
    g.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry)
    g.instanceCount = this.max
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4)
    this.pos.setUsage(THREE.DynamicDrawUsage)
    const size = new Float32Array(this.max * 4)
    for (let i = 0; i < this.max; i++) size.set([this.base[i * 4 + 2]!, this.base[i * 4 + 3]!, r() * 6.28, (r() - 0.5) * 0.5], i * 4)
    g.setAttribute('aPos', this.pos)
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 4))
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        map: { value: softTexture(23) }, uColor: { value: new THREE.Color() }, uTime: { value: 0 },
        fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aPos;  // x, y, z, alpha
        attribute vec4 aSize; // width, height, phase, spin
        uniform float uTime;
        varying vec2 vUv;
        varying float vA;
        varying float vDist;
        void main() {
          vec3 c = aPos.xyz;
          c.x += sin(uTime * 0.07 + aSize.z) * 2.5;
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          float a = aSize.w + sin(uTime * 0.03 + aSize.z) * 0.15;
          vec2 p = vec2(position.x * cos(a) - position.y * sin(a), position.x * sin(a) + position.y * cos(a));
          mv.xy += vec2(p.x * aSize.x, p.y * aSize.y);
          vDist = -mv.z;
          // fade out when it's on top of you (no sheet across the screen)
          vA = aPos.w * smoothstep(3.0, 14.0, vDist);
          vUv = uv;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec3 uColor;
        uniform vec3 fogColor;
        uniform float fogDensity;
        varying vec2 vUv;
        varying float vA;
        varying float vDist;
        void main() {
          float a = min(1.0, texture2D(map, vUv).a * vA);
          if (a < 0.003) discard;
          // moonlit at the top, sinking into the fog at the bottom
          vec3 col = mix(fogColor, uColor, smoothstep(0.1, 0.8, vUv.y));
          float f = 1.0 - exp(-fogDensity * fogDensity * vDist * vDist);
          gl_FragColor = vec4(mix(col, fogColor, f), a);
        }`,
    })
    this.mesh = new THREE.Mesh(g, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  /** Each frame, after the scene's fog density and colour are set for the frame (it thickens them). */
  update(dt: number, scene: THREE.Scene, c: FogCtx): void {
    this.time += dt
    const fog = scene.fog as THREE.FogExp2
    // which wall: a new round starts one; Last Stand's come from the clock
    if (c.hold) {
      if (!c.inBreak && c.wave !== this.wave) { this.wave = c.wave; this.wallT = 0; this.strength = roundStrength(c.wave) }
      if (this.wallT >= 0) this.wallT += dt
    } else { this.wave = 0; this.wallT = -1 }
    let w = c.stand ? standWall(c.nightT) : c.hold ? wallAt(this.wallT, this.strength) : wallAt(-1)
    // dawn: the fog lifts off the field (Last Stand's last minute, the Signal Quest's ending)
    const dk = c.stand ? standDawn(c.nightT) : c.signalK
    if (dk > 0) {
      const d = dawnFog(dk, !c.stand)
      if (d.alpha > w.alpha) w = d
      if (c.stand && !c.off) fog.density *= d.mul // (the Signal Quest's lift is in game.dawn)
    }
    if (c.stand && !c.off) fog.density *= smallHoursFog(c.nightT)
    if (!c.off) fog.density *= 1 + w.density
    this.state = w
    const on = !c.off && w.alpha > 0.004
    this.mesh.visible = on
    if (!on) return
    // place the puffs on the ground under the wall
    const n = this.tier() === 'low' ? FOGLIGHT.wall.puffs.low : this.tier() === 'medium' ? FOGLIGHT.wall.puffs.medium : this.max
    ;(this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n
    const a = this.pos.array as Float32Array
    for (let i = 0; i < n; i++) {
      const x = this.base[i * 4]!, z = w.z + this.base[i * 4 + 1]!, h = this.base[i * 4 + 3]!
      a[i * 4] = x; a[i * 4 + 1] = outsideHeight(x, z) + h * 0.26 + w.rise; a[i * 4 + 2] = z
      a[i * 4 + 3] = Math.min(1, w.alpha) * FOGLIGHT.wall.opacity
    }
    this.pos.needsUpdate = true
    const u = this.mat.uniforms
    u.uTime!.value = this.time
    u.fogColor!.value.copy(fog.color)
    u.fogDensity!.value = fog.density * 0.45
    const col = (u.uColor!.value as THREE.Color).copy(fog.color).multiplyScalar(FOGLIGHT.wall.lift).add(MOON)
    const l = col.r * 0.3 + col.g * 0.55 + col.b * 0.15
    col.lerp(GREY.setScalar(l), FOGLIGHT.wall.grey).lerp(WARM, c.flare * 0.25) // less teal: a green-grey; a flare warms it
  }

  /** The Signal Quest's dawn: low warm light in the sky and on the field (k 0..1). Restores the night at k = 0. */
  dawn(st: Stage, k: number): void {
    const u = (st.sky.material as THREE.ShaderMaterial).uniforms
    const keys = ['uHorizon', 'uMid', 'uZenith', 'uGlow', 'uCloudLit', 'uCloudShade']
    if (k <= 0) {
      if (!this.snap) return
      const s = this.snap
      st.sun.color.copy(s.sun); st.hemi.color.copy(s.sky); st.hemi.groundColor.copy(s.ground); st.renderer.toneMappingExposure = s.exp
      for (const key of keys) (u[key]!.value as THREE.Color).copy(s.u[key] as THREE.Color)
      u.uHaze!.value = s.u.uHaze
      this.snap = null
      return
    }
    if (!this.snap) {
      const su: Record<string, THREE.Color | number> = { uHaze: u.uHaze!.value as number }
      for (const key of keys) su[key] = (u[key]!.value as THREE.Color).clone()
      this.snap = { sun: st.sun.color.clone(), sky: st.hemi.color.clone(), ground: st.hemi.groundColor.clone(), exp: st.renderer.toneMappingExposure, u: su }
    }
    const s = this.snap, D = STAND_DAWN, m = k * FOGLIGHT.dawn.signalMix, ml = k * FOGLIGHT.dawn.signalLight
    const tmp = new THREE.Color()
    st.sun.color.copy(s.sun).lerp(tmp.setHex(D.sunColor), ml)
    st.hemi.color.copy(s.sky).lerp(tmp.setHex(D.hemiSky), ml)
    st.hemi.groundColor.copy(s.ground).lerp(tmp.setHex(D.hemiGround), ml)
    st.renderer.toneMappingExposure = s.exp + (D.exposure - s.exp) * m
    const look: Record<string, [number, number, number]> = { uHorizon: D.horizon, uMid: D.mid, uZenith: D.zenith, uGlow: D.glow, uCloudLit: D.cloudLit, uCloudShade: D.cloudShade }
    for (const key of keys) (u[key]!.value as THREE.Color).copy(s.u[key] as THREE.Color).lerp(tmp.setRGB(...look[key]!, THREE.SRGBColorSpace), m)
    u.uHaze!.value = (s.u.uHaze as number) + (D.haze - (s.u.uHaze as number)) * m
  }
}
