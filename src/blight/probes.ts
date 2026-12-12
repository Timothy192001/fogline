// Baked "GI look" (Step 17): a grid of light probes over the village, baked at night with the fires on. Each probe
// is a small cube render of the static world, projected to spherical harmonics (L0 + L1: 4 colour coefficients).
// Characters sample the grid per pixel by world position (4 half-float textures, linear filtered), and it
// replaces the flat hemisphere sky fill. So a man under an eave darkens and one beside a brazier picks up warm bounce.
// During the bake the sky dome is replaced by the hemisphere's sky light, so open ground matches the old fill.
// The bake runs at first entry (cached per tier in localStorage). `public/blight/light/probes.json` (written by
// tools/blight/bake-probes.cjs) lets phones skip it.
import * as THREE from 'three'
import { urlFor } from './assets.ts'

export const PROBES = {
  /** Grid area (x, z) and spacing (m); probes sit at `height` above the ground. */
  // Realism Stage 2: the whole village inside the palisade (was the placeholder square, -30..30 x -26..26 at 4 m)
  min: [-66, -58] as [number, number],
  max: [66, 56] as [number, number],
  step: 6,
  height: 1.2,
  /** Cube render size per face (pixels). */
  cube: 16,
  /** Brightness of the probe light on characters (1 = as baked). */
  gain: 1,
  /** Bump when the village changes so old caches are ignored. */
  version: 7,
  /** Metres over which probe light fades back to the plain sky fill outside the grid. */
  edge: 4,
}

/** Number of probes along x and z. */
export function gridSize(p = PROBES): [number, number] {
  return [Math.round((p.max[0] - p.min[0]) / p.step) + 1, Math.round((p.max[1] - p.min[1]) / p.step) + 1]
}

/** Direction (unit cube coordinate) of pixel `i` on cube face `face` (WebGL convention, three's CubeCamera). */
export function faceDir(face: number, i: number, size: number, out: THREE.Vector3): THREE.Vector3 {
  const flip = -1, px = 2 / size
  const col = (1 - ((i % size) + 0.5) * px) * flip
  const row = 1 - (Math.floor(i / size) + 0.5) * px
  switch (face) {
    case 0: return out.set(-1 * flip, row, col * flip)
    case 1: return out.set(1 * flip, row, -col * flip)
    case 2: return out.set(col, 1, -row)
    case 3: return out.set(col, -1, row)
    case 4: return out.set(col, row, 1)
    default: return out.set(-col, row, -1)
  }
}

/** Accumulates L0+L1 spherical harmonics from cube faces. `rgb(i)` returns a pixel's linear colour. */
export class ShAccum {
  c = new Float64Array(12) // 4 coefficients x rgb
  weight = 0
  private d = new THREE.Vector3()
  addFace(face: number, size: number, rgb: (i: number, out: number[]) => void): void {
    const px: number[] = [0, 0, 0]
    for (let i = 0; i < size * size; i++) {
      faceDir(face, i, size, this.d)
      const l2 = this.d.lengthSq()
      const w = 4 / (Math.sqrt(l2) * l2)
      this.weight += w
      this.d.normalize()
      rgb(i, px)
      const b = [0.282095, 0.488603 * this.d.y, 0.488603 * this.d.z, 0.488603 * this.d.x]
      for (let j = 0; j < 4; j++) for (let k = 0; k < 3; k++) this.c[j * 3 + k] += b[j] * px[k] * w
    }
  }
  /** The 12 coefficients, normalised. */
  result(): number[] {
    const n = (4 * Math.PI) / this.weight
    return Array.from(this.c, (v) => v * n)
  }
}

/** Irradiance for normal `n` from 12 SH coefficients (matches three's shGetIrradianceAt for bands 0-1). */
export function shIrradiance(c: ArrayLike<number>, n: THREE.Vector3, o = 0): [number, number, number] {
  const k1 = 2 * 0.511664
  const r: [number, number, number] = [0, 0, 0]
  for (let k = 0; k < 3; k++) r[k] = c[o + k] * 0.886227 + k1 * (c[o + 3 + k] * n.y + c[o + 6 + k] * n.z + c[o + 9 + k] * n.x)
  return r
}

export interface ProbeData { version: number; nx: number; nz: number; min: [number, number]; step: number; sh: number[] }

/** CPU bilinear sample of the grid's 12 coefficients at (x, z) (tests; the GPU does the same per pixel). */
export function sampleGrid(d: ProbeData, x: number, z: number): number[] {
  const fx = Math.min(d.nx - 1, Math.max(0, (x - d.min[0]) / d.step)), fz = Math.min(d.nz - 1, Math.max(0, (z - d.min[1]) / d.step))
  const x0 = Math.floor(fx), z0 = Math.floor(fz), x1 = Math.min(d.nx - 1, x0 + 1), z1 = Math.min(d.nz - 1, z0 + 1)
  const tx = fx - x0, tz = fz - z0
  const out: number[] = []
  for (let j = 0; j < 12; j++) {
    const at = (ix: number, iz: number) => d.sh[(iz * d.nx + ix) * 12 + j]
    out.push((at(x0, z0) * (1 - tx) + at(x1, z0) * tx) * (1 - tz) + (at(x0, z1) * (1 - tx) + at(x1, z1) * tx) * tz)
  }
  return out
}

/** Bake every probe. `prepare(p)` is called before each probe (e.g. move the real fire lights near it). */
export function bakeProbes(r: THREE.WebGLRenderer, scene: THREE.Scene, prepare: (p: THREE.Vector3) => void, ground: (x: number, z: number) => number = () => 0): ProbeData {
  const [nx, nz] = gridSize()
  const size = PROBES.cube
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false })
  const cam = new THREE.CubeCamera(0.05, 500, rt)
  scene.add(cam)
  const buf = new Uint16Array(size * size * 4)
  const sh: number[] = []
  const p = new THREE.Vector3()
  const h = THREE.DataUtils.fromHalfFloat
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = PROBES.min[0] + ix * PROBES.step, z = PROBES.min[1] + iz * PROBES.step
    p.set(x, ground(x, z) + PROBES.height, z)
    prepare(p)
    cam.position.copy(p)
    cam.update(r, scene)
    const acc = new ShAccum()
    for (let f = 0; f < 6; f++) {
      r.readRenderTargetPixels(rt, 0, 0, size, size, buf, f)
      acc.addFace(f, size, (i, o) => { o[0] = h(buf[i * 4]); o[1] = h(buf[i * 4 + 1]); o[2] = h(buf[i * 4 + 2]) })
    }
    sh.push(...acc.result().map((v) => Math.round(v * 1e4) / 1e4))
  }
  scene.remove(cam)
  rt.dispose()
  return { version: PROBES.version, nx, nz, min: [...PROBES.min], step: PROBES.step, sh }
}

/** Fetch the shipped probes (if any and current). */
export async function loadShippedProbes(): Promise<ProbeData | null> {
  try {
    const res = await fetch(urlFor('light/probes.json'))
    if (!res.ok) return null
    const d = (await res.json()) as ProbeData
    return d.version === PROBES.version ? d : null
  } catch { return null }
}

const CACHE = (tier: string) => `blight.probes.${tier}`
export function cachedProbes(tier: string): ProbeData | null {
  try {
    const d = JSON.parse(localStorage.getItem(CACHE(tier)) || 'null') as ProbeData | null
    return d && d.version === PROBES.version ? d : null
  } catch { return null }
}
export function cacheProbes(tier: string, d: ProbeData): void {
  try { localStorage.setItem(CACHE(tier), JSON.stringify(d)) } catch { /* storage full: bake again next time */ }
}

/** The GPU side: 4 textures, shared uniforms and the material patch. */
export class ProbeGrid {
  readonly textures: THREE.DataTexture[] = []
  readonly uniforms: Record<string, THREE.IUniform>
  readonly data: ProbeData
  private patched = new Set<THREE.Material>()

  constructor(d: ProbeData) {
    this.data = d
    const n = d.nx * d.nz
    for (let j = 0; j < 4; j++) {
      const a = new Uint16Array(n * 4)
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) a[i * 4 + k] = THREE.DataUtils.toHalfFloat(d.sh[i * 12 + j * 3 + k])
        a[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1)
      }
      const t = new THREE.DataTexture(a, d.nx, d.nz, THREE.RGBAFormat, THREE.HalfFloatType)
      t.magFilter = t.minFilter = THREE.LinearFilter
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
      t.needsUpdate = true
      this.textures.push(t)
    }
    const sx = (d.nx - 1) * d.step, sz = (d.nz - 1) * d.step
    this.uniforms = {
      uPrb0: { value: this.textures[0] }, uPrb1: { value: this.textures[1] }, uPrb2: { value: this.textures[2] }, uPrb3: { value: this.textures[3] },
      uPrbBox: { value: new THREE.Vector4(d.min[0], d.min[1], sx, sz) },
      uPrbTexel: { value: new THREE.Vector2(1 / d.nx, 1 / d.nz) },
      uPrbGain: { value: PROBES.gain },
      uPrbEdge: { value: PROBES.edge },
    }
  }

  /** Make every lit material under `root` take its ambient light from the probes. */
  apply(root: THREE.Object3D): void {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (!m) return
      for (const mat of Array.isArray(m) ? m : [m]) if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) this.patch(mat)
    })
  }

  private patch(mat: THREE.Material): void {
    if (this.patched.has(mat) || mat.userData.probes) return
    this.patched.add(mat)
    mat.userData.probes = true
    const u = this.uniforms
    const prev = mat.onBeforeCompile
    mat.onBeforeCompile = (s, r) => {
      prev.call(mat, s, r)
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPrbWorld;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 prbW = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            prbW = instanceMatrix * prbW;
          #endif
          vPrbWorld = (modelMatrix * prbW).xyz;`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vPrbWorld;
          uniform sampler2D uPrb0, uPrb1, uPrb2, uPrb3;
          uniform vec4 uPrbBox; uniform vec2 uPrbTexel; uniform float uPrbGain, uPrbEdge;`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
          {
            vec2 g = (vPrbWorld.xz - uPrbBox.xy) / uPrbBox.zw;
            vec2 uv = mix(uPrbTexel * 0.5, 1.0 - uPrbTexel * 0.5, clamp(g, 0.0, 1.0));
            vec3 c0 = texture2D(uPrb0, uv).rgb, c1 = texture2D(uPrb1, uv).rgb, c2 = texture2D(uPrb2, uv).rgb, c3 = texture2D(uPrb3, uv).rgb;
            vec3 wn = inverseTransformDirection(normal, viewMatrix);
            vec3 prb = max(vec3(0.0), c0 * 0.886227 + 1.023328 * (c1 * wn.y + c2 * wn.z + c3 * wn.x)) * uPrbGain;
            vec2 outside = max(vec2(0.0), max(-g, g - 1.0)) * uPrbBox.zw;
            float inGrid = 1.0 - clamp(max(outside.x, outside.y) / uPrbEdge, 0.0, 1.0);
            irradiance = mix(irradiance, prb, inGrid);
          }`)
    }
    const key = mat.customProgramCacheKey.bind(mat)
    mat.customProgramCacheKey = () => key() + '|probes'
    mat.needsUpdate = true
  }

  dispose(): void {
    for (const t of this.textures) t.dispose()
    for (const m of this.patched) delete m.userData.probes
    this.patched.clear()
  }
}

/** Get probes for this tier: shipped file, then the local cache, then bake now (and cache). */
export async function obtainProbes(tier: string, bake: () => ProbeData, force = false): Promise<{ data: ProbeData; from: 'shipped' | 'cache' | 'baked'; ms: number }> {
  const t0 = performance.now()
  if (force) return { data: bake(), from: 'baked', ms: performance.now() - t0 }
  const shipped = await loadShippedProbes()
  if (shipped) return { data: shipped, from: 'shipped', ms: performance.now() - t0 }
  const cached = cachedProbes(tier)
  if (cached) return { data: cached, from: 'cache', ms: performance.now() - t0 }
  const data = bake()
  cacheProbes(tier, data)
  return { data, from: 'baked', ms: performance.now() - t0 }
}
