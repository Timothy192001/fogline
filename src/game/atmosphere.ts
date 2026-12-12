// Weather and mood over no-man's-land: drifting fog banks (zombies come out of them as silhouettes),
// smoke, rain, lantern glows in the trench, and flares that go up now and then and light the fog.
// All particles are drawn with GPU instancing / shaders: a handful of draw calls, no per-frame
// allocations. Counts follow the quality tier.
import * as THREE from 'three'
import { flashK } from '../engine/accessui.ts'
import { bus, NOISE } from './events.ts'
import type { ConcreteTier } from '../engine/perf.ts'
import { T, outsideHeight } from './map.ts'
import { FOGLIGHT, beamGain } from './rules/foglight.ts' // Step 96: the flare's light through the fog

export function softTexture(seed: number): THREE.Texture {
  // a soft, lumpy cloud puff (drawn once into a canvas)
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  let s = seed
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let i = 0; i < 26; i++) {
    const px = 64 + (r() - 0.5) * 60, py = 64 + (r() - 0.5) * 40, rad = 18 + r() * 30
    const g = x.createRadialGradient(px, py, 0, px, py, rad)
    g.addColorStop(0, 'rgba(255,255,255,0.18)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 128, 128)
  }
  const t = new THREE.CanvasTexture(c)
  return t
}

/** Instanced camera-facing quads with a soft texture (fog banks, smoke, glows). */
class Billboards {
  readonly mesh: THREE.InstancedMesh
  readonly mat: THREE.ShaderMaterial
  constructor(count: number, map: THREE.Texture, color: THREE.Color, opts: { additive?: boolean; opacity?: number; nearFade?: number; fog?: boolean } = {}) {
    const g = new THREE.PlaneGeometry(1, 1)
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: !!opts.fog,
      uniforms: {
        map: { value: map },
        uColor: { value: color },
        uOpacity: { value: opts.opacity ?? 1 },
        uNearFade: { value: opts.nearFade ?? 4 },
        uTime: { value: 0 },
        fogColor: { value: new THREE.Color() },
        fogDensity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aExtra; // x: drift phase, y: spin, z: alpha, w: unused
        varying vec2 vUv;
        varying float vAlpha;
        varying float vDist;
        uniform float uTime;
        uniform float uNearFade;
        void main() {
          vec3 centre = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float size = length(instanceMatrix[0].xyz);
          float hgt = length(instanceMatrix[1].xyz);
          centre.x += sin(uTime * 0.05 + aExtra.x) * 3.0;
          vec4 mv = modelViewMatrix * vec4(centre, 1.0);
          float a = aExtra.y + uTime * 0.01 * sign(aExtra.y);
          vec2 p = position.xy;
          p = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
          mv.xy += vec2(p.x * size, p.y * hgt);
          vDist = -mv.z;
          vAlpha = aExtra.z * smoothstep(0.0, uNearFade, -mv.z - 0.5);
          vUv = uv;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform vec3 fogColor;
        uniform float fogDensity;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vDist;
        void main() {
          vec4 t = texture2D(map, vUv);
          float a = t.a * uOpacity * vAlpha;
          if (a < 0.003) discard;
          vec3 col = uColor;
          #ifdef USE_FOG
            float f = 1.0 - exp(-fogDensity * fogDensity * vDist * vDist);
            col = mix(col, fogColor, f);
          #endif
          gl_FragColor = vec4(col, a);
        }`,
    })
    this.mesh = new THREE.InstancedMesh(g, this.mat, count)
    this.mesh.frustumCulled = false
    this.mesh.geometry.setAttribute('aExtra', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4))
  }
  set(i: number, p: THREE.Vector3, w: number, h: number, phase: number, spin: number, alpha: number): void {
    const m = new THREE.Matrix4().compose(p, new THREE.Quaternion(), new THREE.Vector3(w, h, 1))
    this.mesh.setMatrixAt(i, m)
    const e = this.mesh.geometry.getAttribute('aExtra') as THREE.InstancedBufferAttribute
    e.setXYZW(i, phase, spin, alpha, 0)
    e.needsUpdate = true
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

/** Rain: streaks that fall in the vertex shader around the camera (no CPU work per drop). */
function makeRain(count: number): THREE.LineSegments {
  const pos = new Float32Array(count * 6)
  const seed = new Float32Array(count * 2 * 3)
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 30, y = Math.random() * 14, z = (Math.random() - 0.5) * 30
    pos.set([x, y, z, x, y, z], i * 6)
    const s = [Math.random(), Math.random(), 0]
    seed.set([...s.slice(0, 2), 0, ...s.slice(0, 2), 1], i * 6)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3))
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uOpacity: { value: 0.12 } },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform vec3 uCam;
      varying float vA;
      void main() {
        vec3 p = position;
        float fall = mod(p.y - uTime * (9.0 + aSeed.x * 3.0), 14.0);
        // wrap the box of rain around the camera
        vec3 w = vec3(mod(p.x - uCam.x + 15.0, 30.0) - 15.0 + uCam.x, fall + uCam.y - 6.0, mod(p.z - uCam.z + 15.0, 30.0) - 15.0 + uCam.z);
        w += aSeed.z * vec3(0.06, 0.45, 0.0); // streak length, slanted by wind
        vA = 1.0 - aSeed.z * 0.7;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vA;
      void main() { gl_FragColor = vec4(0.6, 0.62, 0.64, uOpacity * vA); }`,
  })
  const l = new THREE.LineSegments(g, mat)
  l.frustumCulled = false
  return l
}

/** Flare light strength (candela). Lower = less glare on faces under the screen glow. */
const FLARE_POWER = 420

interface Flare { t: number; life: number; x: number; z: number; y: number; vy: number }

/** Step 96: the flare's light falling through the fog, an open cone from the flare to the ground (one additive draw,
 *  only while a flare burns). Soft at its edges, brightest near the flare, with fog drifting through it. */
function makeShaft(): THREE.Mesh {
  const g = new THREE.ConeGeometry(0.5, 1, 24, 1, true).translate(0, -0.5, 0) // apex at 0, opening down to y = -1
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uLevel: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying float vDown; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vDown = -position.y; vW = (modelMatrix * vec4(position,1.0)).xyz; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uLevel; uniform float uTime; varying float vDown; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.5); float fall = pow(1.0 - clamp(vDown, 0.0, 1.0), 1.3) * smoothstep(0.0, 0.06, vDown); float drift = 0.7 + 0.3 * sin(vW.x * 0.17 + vW.y * 0.23 + uTime * 0.5) * sin(vW.z * 0.19 - vW.y * 0.11 - uTime * 0.31); gl_FragColor = vec4(vec3(1.0, 0.9, 0.74) * edge * fall * drift * uLevel, 1.0); }',
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}

export class Atmosphere {
  private fog: Billboards
  private glows: Billboards
  private flareGlow: Billboards
  private shaft: THREE.Mesh
  private rain: THREE.LineSegments
  readonly flareLight: THREE.PointLight
  private flare: Flare | null = null
  private nextFlare = 8
  private fogCount: number
  private time = 0
  /** Fog density scale (waves make the fog thicker). */
  thickness = 1
  rainOn = true
  /** The camera is under a roof (the HQ dugout): no rain. Set by the game. */
  indoors = false
  /** During a wave the line sends flares up much more often, so you can find targets in the dark. */
  busy = false
  /** Called when a flare goes up (x, z, ground height there). */
  onFlare?: (x: number, z: number, y: number) => void

  constructor(private scene: THREE.Scene, lanterns: THREE.Vector3[]) {
    const fogTex = softTexture(7)
    this.fogCount = 84 // the field is 260 m wide and 150 m deep now
    this.fog = new Billboards(this.fogCount, fogTex, new THREE.Color(0x2c332f), { opacity: 0.55, nearFade: 8, fog: true })
    let s = 3
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    for (let i = 0; i < this.fogCount; i++) {
      // banks sit low over no-man's-land, thicker further out; a few smoke columns are darker and taller
      const z = -10 - Math.pow(r(), 0.7) * 145
      const x = -130 + r() * 260
      const w = 14 + r() * 22
      const p = new THREE.Vector3(x, outsideHeight(x, z) + 1.2 + r() * 2.2, z)
      this.fog.set(i, p, w, w * (0.28 + r() * 0.2), r() * 6.28, (r() - 0.5) * 0.4, 0.5 + r() * 0.5)
    }
    scene.add(this.fog.mesh)
    // lantern glows (additive) in the trench
    this.glows = new Billboards(lanterns.length, softTexture(11), new THREE.Color(0xffb060), { additive: true, opacity: 0.55, nearFade: 0.4 })
    lanterns.forEach((p, i) => this.glows.set(i, p, 0.9, 0.9, 0, 0, 1))
    scene.add(this.glows.mesh)
    // the flare: a bright point and a big halo, plus one real light that lights the fog and the ground
    this.flareGlow = new Billboards(2, softTexture(19), new THREE.Color(0xfff0d0), { additive: true, opacity: 0, nearFade: 1 })
    scene.add(this.flareGlow.mesh)
    this.flareLight = new THREE.PointLight(0xffe2b0, 0, 90, 1.4)
    this.flareLight.castShadow = false
    scene.add(this.flareLight)
    this.shaft = makeShaft()
    scene.add(this.shaft)
    this.rain = makeRain(2600)
    scene.add(this.rain)
  }

  /** Quality tier: fewer fog banks and raindrops on Low. */
  setTier(t: ConcreteTier): void {
    this.fog.mesh.count = t === 'low' ? 30 : t === 'medium' ? 50 : this.fogCount
    this.rain.geometry.setDrawRange(0, (t === 'low' ? 800 : t === 'medium' ? 1600 : 2600) * 2)
  }

  /** Make a flare go up now (from somewhere in front of the trench). */
  launchFlare(x?: number): void {
    const fx = x ?? -50 + Math.random() * 100
    const fz = -30 - Math.random() * 40
    this.flare = { t: 0, life: 9 + Math.random() * 4, x: fx, z: fz, y: outsideHeight(fx, fz) + 1, vy: 26 }
    this.onFlare?.(fx, fz, outsideHeight(fx, fz)) // sound: the pop and whoosh (soundscape.ts)
    bus.emit('noise', { at: { x: fx, y: outsideHeight(fx, fz), z: fz }, radius: NOISE.flare[0], loudness: NOISE.flare[1], source: 'flare' })
  }

  update(dt: number, cam: THREE.Camera): void {
    this.time += dt
    this.fog.mat.uniforms.uTime.value = this.time
    const fog = this.scene.fog as THREE.FogExp2
    this.fog.mat.uniforms.fogColor.value.copy(fog.color)
    this.fog.mat.uniforms.fogDensity.value = fog.density * 0.6
    this.fog.mat.uniforms.uOpacity.value = 0.45 + 0.25 * Math.min(2, this.thickness)
    const ru = (this.rain.material as THREE.ShaderMaterial).uniforms
    ru.uTime.value = this.time
    ru.uCam.value.copy(cam.position)
    this.rain.visible = this.rainOn && !this.indoors
    // lantern flicker
    this.glows.mat.uniforms.uOpacity.value = 0.5 + Math.sin(this.time * 13) * 0.03 + Math.sin(this.time * 7.3) * 0.04
    // flares
    this.nextFlare -= dt
    if (!this.flare && this.nextFlare <= 0) {
      this.launchFlare()
      this.nextFlare = this.busy ? 8 + Math.random() * 7 : 22 + Math.random() * 20
    }
    const f = this.flare
    if (f) {
      f.t += dt
      // shoots up, then drifts down slowly under its parachute
      if (f.vy > 0) { f.y += f.vy * dt; f.vy -= 14 * dt } else f.y -= 1.2 * dt
      f.x += 0.6 * dt
      const lit = THREE.MathUtils.smoothstep(f.t, 0.8, 1.6) * (1 - THREE.MathUtils.smoothstep(f.t, f.life - 1.5, f.life))
      const calm = flashK('flare') // Step 92: Reduce flashing: dimmer, no flicker
      const flick = (calm < 1 ? 0.85 : 0.85 + Math.sin(this.time * 31) * 0.08 + Math.sin(this.time * 17) * 0.07) * calm
      this.flareLight.position.set(f.x, f.y, f.z)
      this.flareLight.intensity = lit * flick * FLARE_POWER
      const p = new THREE.Vector3(f.x, f.y, f.z)
      this.flareGlow.set(0, p, 3, 3, 0, 0, lit * flick)
      this.flareGlow.set(1, p, 40, 40, 0, 0, lit * 0.35 * calm)
      this.flareGlow.mat.uniforms.uOpacity.value = 1
      // Step 96: its light falling through the fog (follows the smooth rise and fade, not the flicker)
      const gy = outsideHeight(f.x, f.z), hgt = Math.max(1, f.y - gy), B = FOGLIGHT.beams
      this.shaft.visible = lit > 0.002
      this.shaft.position.set(f.x, f.y, f.z)
      this.shaft.scale.set(B.flareWidth, hgt, B.flareWidth)
      const su = (this.shaft.material as THREE.ShaderMaterial).uniforms
      su.uLevel!.value = lit * B.flare * beamGain(fog.density); su.uTime!.value = this.time
      if (f.t > f.life) { this.flare = null; this.flareLight.intensity = 0; this.flareGlow.mat.uniforms.uOpacity.value = 0; this.shaft.visible = false }
    }
  }

  /** How bright the flare is right now (0..1), for the sky / fog colour. */
  get flareLevel(): number {
    return this.flareLight.intensity / FLARE_POWER
  }
}

export { T }
