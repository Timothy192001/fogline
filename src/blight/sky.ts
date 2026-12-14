// Blighthold night sky (Step 15): a blue-black dome with a faint gradient, stars that fade in fog and behind cloud,
// a low winter moon disc with a halo, and slow cloud banks that now and then veil the moon and dim its light.
// It swaps the stage's sky dome material while Thornwick is open and puts the Fogline one back on dispose.
import * as THREE from 'three'
import { sunDirection, SKIES } from '../engine/sky.ts'
import { moonLux } from './light.ts'
import { FOG_UNIFORMS, fogGlsl } from './fog.ts'

/** Settings > Daylight: Thornwick under a grey winter day (sRGB sky colours, the fog's colour, how much thinner it is,
 *  the sun's strength against the moon's and the sky fill's colours). */
export const DAY_SKY = {
  horizon: [0.64, 0.66, 0.68] as [number, number, number],
  mid: [0.52, 0.55, 0.6] as [number, number, number],
  zenith: [0.38, 0.43, 0.52] as [number, number, number],
  cloudLit: [0.82, 0.82, 0.83] as [number, number, number],
  cloudShade: [0.47, 0.48, 0.52] as [number, number, number],
  fog: 0x8d949b,
  fogMul: 0.32,
  sun: 1.25,
  sunColor: 0xfff0de,
  fillSky: 0xbac5d4,
  fillGround: 0x5a4e40,
}

export const NIGHT_SKY = {
  /** Sky colours (sRGB): horizon, middle, top. */
  horizon: [0.075, 0.09, 0.12] as [number, number, number],
  mid: [0.035, 0.045, 0.068] as [number, number, number],
  zenith: [0.012, 0.016, 0.03] as [number, number, number],
  /** Cloud colours where lit by the moon and in shade. */
  cloudLit: [0.16, 0.17, 0.21] as [number, number, number],
  cloudShade: [0.025, 0.03, 0.04] as [number, number, number],
  /** Base cloud cover (0..1) and how fast clouds drift. */
  cover: 0.45,
  drift: 0.006,
  /** Stars: how many per sky cell (density), brightness, how much fog hides them (fog density at which they vanish). */
  starDensity: 0.12,
  starBright: 1.6,
  starFogGone: 0.06,
  /** Moon disc size (radians across) and halo strength. */
  moonSize: 0.035,
  moonBright: 7,
  halo: 0.5,
  /** The veil: slow cloud banks over the moon. Seconds per cycle and how much of the moonlight they take. */
  veilSeconds: 70,
  veilDim: 0.45,
}

/** 0..1 slow noise (two sines, never quite repeating) for clouds veiling the moon. */
export function moonVeil(t: number): number {
  const p = (2 * Math.PI * t) / NIGHT_SKY.veilSeconds
  const v = 0.5 + 0.35 * Math.sin(p) + 0.15 * Math.sin(p * 2.37 + 1.3)
  return Math.min(1, Math.max(0, (v - 0.45) / 0.55)) // clear most of the time, veiled at the peaks
}

/** How bright the moon light is under the veil (1 = clear). */
export function moonDim(veil: number): number {
  return 1 - NIGHT_SKY.veilDim * veil
}

export class NightSky {
  readonly material: THREE.ShaderMaterial
  private old: THREE.Material | THREE.Material[]
  private sky: THREE.Mesh
  private sun: THREE.DirectionalLight
  private time = 0
  veil = 0

  constructor(sky: THREE.Mesh, sun: THREE.DirectionalLight) {
    this.sky = sky
    this.sun = sun
    this.old = sky.material
    const n = NIGHT_SKY
    const c = (v: [number, number, number]) => new THREE.Color().setRGB(...v, THREE.SRGBColorSpace)
    const [mx, my, mz] = sunDirection(SKIES.blight)
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uHorizon: { value: c(n.horizon) }, uMid: { value: c(n.mid) }, uZenith: { value: c(n.zenith) },
        uCloudLit: { value: c(n.cloudLit) }, uCloudShade: { value: c(n.cloudShade) },
        uFog: { value: new THREE.Color(SKIES.blight.fogColor) },
        uMoon: { value: new THREE.Vector3(mx, my, mz).normalize() },
        uMoonColor: { value: new THREE.Color(0xdfe6f2) },
        uCover: { value: n.cover }, uVeil: { value: 0 }, uStarFade: { value: 1 }, uTime: { value: 0 },
        uStarDensity: { value: n.starDensity }, uStarBright: { value: n.starBright },
        uMoonSize: { value: n.moonSize }, uMoonBright: { value: n.moonBright }, uHalo: { value: n.halo },
        ...FOG_UNIFORMS,
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizon, uMid, uZenith, uCloudLit, uCloudShade, uFog, uMoon, uMoonColor;
        uniform float uCover, uVeil, uStarFade, uTime, uStarDensity, uStarBright, uMoonSize, uMoonBright, uHalo;
        varying vec3 vDir;
        ${fogGlsl()}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
          col = mix(col, uZenith, smoothstep(0.25, 0.9, h));
          // stars: one candidate per cell of a direction grid, twinkling slightly
          vec3 g = d * 180.0;
          vec3 cell = floor(g);
          float r = hash3(cell);
          float star = 0.0;
          if (r < uStarDensity) {
            vec3 centre = cell + 0.5 + (vec3(hash3(cell + 1.7), hash3(cell + 3.1), hash3(cell + 5.3)) - 0.5) * 0.6;
            float dist = length(g - centre);
            float size = mix(0.08, 0.22, hash3(cell + 9.1));
            float tw = 0.75 + 0.25 * sin(uTime * (1.0 + r * 20.0) + r * 60.0);
            star = smoothstep(size, 0.0, dist) * tw * mix(0.2, 1.0, pow(hash3(cell + 7.7), 3.0));
          }
          col += vec3(0.85, 0.9, 1.0) * star * uStarBright * uStarFade * smoothstep(0.03, 0.25, d.y);
          // the moon: a disc with a darker limb and faint markings, and a halo
          float m = dot(d, uMoon);
          float ang = acos(clamp(m, -1.0, 1.0));
          float disc = smoothstep(uMoonSize * 0.5, uMoonSize * 0.46, ang);
          vec2 mp = vec2(dot(d, normalize(cross(uMoon, vec3(0, 1, 0)))), d.y - uMoon.y) / uMoonSize;
          float marks = 0.8 + 0.2 * fbm(mp * 3.0 + 4.0);
          float limb = sqrt(max(0.0, 1.0 - pow(ang / (uMoonSize * 0.5), 2.0)));
          float halo = pow(max(m, 0.0), 300.0) * uHalo + pow(max(m, 0.0), 30.0) * uHalo * 0.25;
          // clouds: a drifting deck, thicker over the moon while it is veiled
          vec2 uv = d.xz / (d.y + 0.12) * 1.4 + vec2(uTime * 0.006, uTime * 0.003);
          float cover = uCover + uVeil * 0.35 * smoothstep(0.85, 1.0, m);
          float c = smoothstep(1.0 - cover, 1.0, fbm(uv) + 0.25) * smoothstep(0.0, 0.08, d.y);
          vec3 moonCol = uMoonColor * (disc * marks * (0.6 + 0.4 * limb) * uMoonBright + halo);
          col += moonCol * (1.0 - c * 0.9);
          vec3 cloud = mix(uCloudShade, uCloudLit, pow(max(m, 0.0), 6.0) * 0.8 + fbm(uv * 2.0) * 0.3);
          col = mix(col, cloud + moonCol * 0.08, c);
          // fog toward the horizon and below it
          col = mix(col, uFog, 0.9 * (1.0 - smoothstep(0.0, 0.22, d.y)));
          if (d.y < 0.0) col = uFog;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // the fires' and moon's light in the fog toward the sky (same as on fogged surfaces, 150 m deep)
          gl_FragColor.rgb += bfToOutput(bfInscatter(cameraPosition, d, 150.0, 1.0 - smoothstep(0.0, 0.35, d.y) * 0.6));
        }`,
    })
    sky.material = this.material
  }

  /** Advance clouds and the veil; dims the moon light under cloud. `fogDensity` hides stars in thick fog. */
  /** Settings > Daylight: a grey day sky, no stars or moon disc. */
  toDay(): void {
    this.day = true
    const u = this.material.uniforms, D = DAY_SKY
    for (const [k, v] of [['uHorizon', D.horizon], ['uMid', D.mid], ['uZenith', D.zenith], ['uCloudLit', D.cloudLit], ['uCloudShade', D.cloudShade]] as const) (u[k].value as THREE.Color).setRGB(...v, THREE.SRGBColorSpace)
    ;(u.uFog.value as THREE.Color).setHex(D.fog)
    u.uMoonBright.value = 0; u.uHalo.value = 0; u.uStarFade.value = 0
  }
  private day = false

  update(dt: number, fogDensity: number): void {
    this.time += dt
    this.veil = moonVeil(this.time)
    const u = this.material.uniforms
    u.uTime.value = this.time
    u.uVeil.value = this.veil
    u.uStarFade.value = this.day ? 0 : Math.max(0, 1 - fogDensity / NIGHT_SKY.starFogGone)
    this.sun.intensity = moonLux() * moonDim(this.veil)
  }

  dispose(): void {
    this.sky.material = this.old
    this.material.dispose()
    this.sun.intensity = moonLux()
  }
}
