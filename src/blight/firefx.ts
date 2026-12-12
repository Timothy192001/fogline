// Realism Stage 7 (REALISM_PROGRESS.md): fires that move. Every torch, brazier, forge and the beacon sends up embers
// (bright sparks that rise, wobble, cool from yellow to deep red and wink out) and soot-dark smoke that billows up,
// spreads and drifts with the wind. All the motion is worked out on the graphics card from the time: the processor
// does nothing per frame but set one number. Two draw calls for the whole village. Counts per fire scale with the
// tier's `particles` (Low 0.4 ... Ultra 1.3); candles get none.
import * as THREE from 'three'
import type { FireKind } from './light.ts'
import type { Tracker } from './memory.ts'

export const FIREFX = {
  /** Embers per fire at particles = 1, how high they rise (m) and how long they live (s). */
  embers: { torch: 5, brazier: 14, beacon: 40, forge: 14, candle: 0 } as Record<FireKind, number>,
  emberRise: { torch: 1.6, brazier: 2.6, beacon: 7, forge: 2.2, candle: 0 } as Record<FireKind, number>,
  emberLife: 1.8,
  /** Ember size (m) and brightness. */
  emberSize: 0.05,
  emberGlow: 2.2,
  /** Smoke puffs per fire, how high (m), how wide they grow (m), life (s), darkness and opacity. */
  smoke: { torch: 6, brazier: 16, beacon: 36, forge: 18, candle: 0 } as Record<FireKind, number>,
  smokeRise: { torch: 2.2, brazier: 4, beacon: 12, forge: 5, candle: 0 } as Record<FireKind, number>,
  smokeSize: { torch: 0.5, brazier: 1.1, beacon: 4, forge: 1.4, candle: 0 } as Record<FireKind, number>,
  smokeLife: 7,
  smokeColor: 0x2a2826,
  /** Colour of the smoke just above the flame (lit by it). */
  smokeLit: [1.0, 0.5, 0.22] as [number, number, number],
  smokeAlpha: 0.5,
  /** Wind drift (m/s, x and z) for both. */
  wind: [0.35, 0.12] as [number, number],
  /** Embers fade out beyond this distance (m): far sparks would only be noise. */
  emberFar: 45,
}

export interface FireSpot { pos: THREE.Vector3; kind: FireKind }

const shared = { uFxTime: { value: 0 }, uFxWind: { value: new THREE.Vector2(...FIREFX.wind) } }

function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 32
  const g = c.getContext('2d')!, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(c)
}

function puffTexture(): THREE.Texture {
  // a lumpy soft puff: several overlapping blobs, so the smoke does not look like round discs
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!
  let s = 7
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let i = 0; i < 22; i++) {
    const x = 64 + (r() - 0.5) * 56, y = 64 + (r() - 0.5) * 56, rad = 14 + r() * 26
    const gr = g.createRadialGradient(x, y, 0, x, y, rad)
    gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  }
  return new THREE.CanvasTexture(c)
}

export class FireFx {
  readonly group = new THREE.Group()
  /** Particles made (tests, debug). */
  readonly counts = { embers: 0, smoke: 0 }

  constructor(t: Tracker, fires: FireSpot[], particles: number) {
    this.group.name = 'fire-fx'
    if (particles <= 0) return
    // ---- embers: points; each carries its fire's position, a seed and how high it rises ----
    const eo: number[] = [], es: number[] = [], er: number[] = []
    for (const f of fires) {
      const n = Math.round((FIREFX.embers[f.kind] ?? 0) * particles)
      for (let i = 0; i < n; i++) { eo.push(f.pos.x, f.pos.y, f.pos.z); es.push(Math.random()); er.push(FIREFX.emberRise[f.kind] * (0.6 + Math.random() * 0.6)) }
    }
    this.counts.embers = es.length
    if (es.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(eo, 3))
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute(es, 1))
      g.setAttribute('aRise', new THREE.Float32BufferAttribute(er, 1))
      const m = new THREE.PointsMaterial({ size: FIREFX.emberSize, map: t.track(dotTexture()), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: 0xffffff })
      m.name = 'fire-embers'
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, shared)
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uFxTime; uniform vec2 uFxWind; attribute float aSeed; attribute float aRise; varying float vFxT; varying float vFxA;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float fxL = ${FIREFX.emberLife.toFixed(2)} * (0.7 + 0.6 * fract(aSeed * 13.7));
            float fxT = fract(uFxTime / fxL + aSeed);
            vFxT = fxT;
            // up (fast at first, slowing as it cools), a corkscrew wobble, and carried by the wind
            float fxUp = aRise * (1.0 - (1.0 - fxT) * (1.0 - fxT));
            float fxW = 0.18 * fxT;
            transformed += vec3(sin(aSeed * 91.0 + uFxTime * 3.1) * fxW + uFxWind.x * fxT * fxL,
                                fxUp,
                                cos(aSeed * 53.0 + uFxTime * 2.7) * fxW + uFxWind.y * fxT * fxL);
            // born bright, a twinkle, gone at the end
            vFxA = smoothstep(0.0, 0.06, fxT) * (1.0 - fxT) * (0.65 + 0.35 * sin(uFxTime * 23.0 + aSeed * 40.0));`)
          .replace('gl_PointSize = size;', `gl_PointSize = size * (1.0 - 0.55 * vFxT);`)
          .replace('#include <project_vertex>', `#include <project_vertex>
            vFxA *= 1.0 - smoothstep(${(FIREFX.emberFar * 0.6).toFixed(1)}, ${FIREFX.emberFar.toFixed(1)}, -mvPosition.z);`)
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFxT; varying float vFxA;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb *= mix(vec3(1.0, 0.78, 0.38), vec3(0.85, 0.16, 0.03), vFxT) * ${FIREFX.emberGlow.toFixed(2)};
            diffuseColor.a *= vFxA;`)
      }
      const pts = new THREE.Points(g, m)
      pts.frustumCulled = false // they move in the shader: the plain bounds would be wrong
      pts.renderOrder = 3
      this.group.add(pts)
    }
    // ---- smoke: camera-facing quads, instanced; each instance sits on its fire ----
    const spots: { f: FireSpot; i: number }[] = []
    for (const f of fires) for (let i = 0; i < Math.round((FIREFX.smoke[f.kind] ?? 0) * particles); i++) spots.push({ f, i })
    this.counts.smoke = spots.length
    if (spots.length) {
      const g = new THREE.PlaneGeometry(1, 1)
      const seed = new Float32Array(spots.length), rise = new Float32Array(spots.length), size = new Float32Array(spots.length)
      const m = new THREE.MeshBasicMaterial({ color: FIREFX.smokeColor, map: t.track(puffTexture()), transparent: true, depthWrite: false, opacity: FIREFX.smokeAlpha })
      m.name = 'fire-smoke'
      const mesh = new THREE.InstancedMesh(g, m, spots.length)
      const mat = new THREE.Matrix4()
      spots.forEach(({ f }, k) => {
        mesh.setMatrixAt(k, mat.makeTranslation(f.pos.x, f.pos.y + 0.15, f.pos.z))
        seed[k] = Math.random(); rise[k] = FIREFX.smokeRise[f.kind]; size[k] = FIREFX.smokeSize[f.kind]
      })
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1))
      g.setAttribute('aRise', new THREE.InstancedBufferAttribute(rise, 1))
      g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1))
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, shared)
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uFxTime; uniform vec2 uFxWind; attribute float aSeed; attribute float aRise; attribute float aSize; varying float vFxA; varying float vFxT;`)
          .replace('#include <project_vertex>', `
            float fxL = ${FIREFX.smokeLife.toFixed(1)} * (0.75 + 0.5 * fract(aSeed * 7.3));
            float fxT = fract(uFxTime / fxL + aSeed);
            vec3 fxO = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            // rises (slowing), leans with the wind more the higher it gets, grows as it thins
            vec3 fxC = fxO + vec3(uFxWind.x * fxT * fxL * 1.3 + sin(aSeed * 40.0 + uFxTime * 0.4) * 0.2 * fxT,
                                  aRise * sqrt(fxT),
                                  uFxWind.y * fxT * fxL * 1.3 + cos(aSeed * 31.0 + uFxTime * 0.35) * 0.2 * fxT);
            float fxS = aSize * (0.3 + 1.1 * fxT);
            // spin each puff slowly so the shapes do not repeat
            float fxR = aSeed * 6.283 + uFxTime * (fract(aSeed * 3.1) - 0.5) * 0.4;
            vec2 fxP = mat2(cos(fxR), -sin(fxR), sin(fxR), cos(fxR)) * position.xy;
            vec3 fxRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 fxUpV = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vec3 fxW = fxC + (fxRight * fxP.x + fxUpV * fxP.y) * fxS;
            vec4 mvPosition = viewMatrix * vec4(fxW, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            vFxT = fxT;
            vFxA = smoothstep(0.0, 0.08, fxT) * (1.0 - fxT) * (1.0 - fxT) * (1.0 - fxT);`)
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFxA; varying float vFxT;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            // lit orange by the fire just above it, then grey where only the moon reaches it
            diffuseColor.rgb = mix(vec3(${FIREFX.smokeLit.map((v) => v.toFixed(2)).join(', ')}), diffuseColor.rgb, smoothstep(0.05, 0.45, vFxT));
            diffuseColor.a *= vFxA;`)
      }
      m.customProgramCacheKey = () => 'fire-smoke'
      mesh.frustumCulled = false
      mesh.renderOrder = 2
      this.group.add(mesh)
    }
    t.track(this.group)
  }

  /** Move the clock (the only per-frame work). */
  update(time: number): void {
    shared.uFxTime.value = time
  }
}
