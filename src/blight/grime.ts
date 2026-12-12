// Dirt, blood, wet and soot layers (Step 44). Each figure carries four layers on its skin and clothes: mud, blood,
// soot and wet. They build where things happen (a hit bloodies the spot it lands on; kneeling and crawling muddy
// the knees and shins; falling, the back; a torch and fires soot the hands and face; rain wets everything) and go
// only by washing (Phase H: the well or a trough) or slowly at dawn in the campaign.
// The plan named 256 px masks in an atlas; layers per vertex do the same here with no texture memory and no UV
// seams, and work the same on skin and cloth: the shader breaks each layer up with noise so edges are splashes
// and smears, not vertex blobs.
// Hands also keep Step 35's hand grime (handgrime.ts); this is the rest of the body and the clothes.
import * as THREE from 'three'
import type { TierName } from './tiers.ts'

// ---- tuning ----
export const GRIME = {
  tiers: ['medium', 'high', 'ultra'] as TierName[],
  /** Colours: mud (dry, wet), blood (fresh, dried), soot. */
  mud: [0x52422e, 0x2a2016] as [number, number], blood: [0x3c0605, 0x22100a] as [number, number], soot: 0x16130f,
  /** Roughness: dry mud, wet mud, fresh blood, dry blood, soot; wet skin and wet cloth. */
  rough: { mud: 0.92, mudWet: 0.45, blood: 0.18, bloodDry: 0.72, soot: 0.95, wetSkin: 0.22, wetCloth: 0.55 },
  /** Wet darkens: skin, cloth (multiply). */
  wetDark: { skin: 0.86, cloth: 0.52 },
  /** Fresh blood dries over this long (s). */
  bloodDry: 240,
  /** Events: a hit's blood (radius m, amount), the blood a landed blow throws back (radius, amount), knees in the
   *  mud per second crouching (more when moving and on wet ground), the back on a fall, soot per second near fire
   *  or holding a torch, rain wetting per second and drying per second without it. */
  hitBlood: [0.09, 0.85] as [number, number], spatter: [0.12, 0.25] as [number, number],
  kneel: 0.05, kneelMoving: 0.25, fall: [0.25, 0.9] as [number, number],
  sootRate: 0.012, rain: 1 / 40, dry: 1 / 400,
  /** Washing takes off this share per call (a full wash = 1). */
  wash: 1,
}
// ----------------

/** The layers, per vertex: x mud, y blood, z soot, w dryness (1 − wet: a mesh without the attribute reads (0,0,0,1),
 *  clean and dry). */
export const CHANNEL = { mud: 0, blood: 1, soot: 2, wet: 3 } as const
export type Channel = keyof typeof CHANNEL

/** Add `amount` of a layer at distance `d` from a splash of radius `r` (smooth falloff), to a value 0..1. */
export function splash(value: number, d: number, r: number, amount: number): number {
  if (d >= r) return value
  const t = 1 - d / r
  const k = amount * t * t * (3 - 2 * t)
  return Math.min(1, value + k * (1 - value))
}

const hex3 = (c: number) => new THREE.Color(c).toArray().map((v) => v.toFixed(4)).join(', ')

/** The shader: one patch for skin and cloth (cloth darkens more when wet and has no wet shine). */
function glsl(cloth: boolean, o = GRIME): string {
  const R = o.rough
  return /* glsl */ `
varying vec4 vBfL;
varying float vBfLT;
varying vec3 vBfLP;
uniform float bfLNow;
float bfLRoughSet = 0.0;
float bfLRoughK = 0.0;
float bfLHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float bfLNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( bfLHash( i ), bfLHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( bfLHash( i + vec3( 0, 1, 0 ) ), bfLHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( bfLHash( i + vec3( 0, 0, 1 ) ), bfLHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( bfLHash( i + vec3( 0, 1, 1 ) ), bfLHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
// how much of a layer shows: noise against the layer's amount (low amounts are a few specks, high ones cover)
float bfLCover( float amount, float scale, float seed ) {
  if ( amount < 0.01 ) return 0.0;
  float n = bfLNoise( vBfLP * scale + seed ) * 0.65 + bfLNoise( vBfLP * scale * 3.1 + seed * 2.0 ) * 0.35;
  float t = 1.05 - amount;
  return smoothstep( t, t + 0.12, n );
}
void bfLayersApply( inout vec3 col ) {
  float wet = 1.0 - vBfL.w;
  float mud = bfLCover( vBfL.x, 22.0, 1.3 );
  float blood = bfLCover( vBfL.y, 48.0, 7.1 );
  float soot = bfLCover( vBfL.z, 14.0, 3.7 ) * 0.9;
  // wet first: everything under it darker
  col *= mix( 1.0, ${(cloth ? o.wetDark.cloth : o.wetDark.skin).toFixed(2)}, wet );
  // mud: a faint stain round each patch (soaked into the cloth / skin), then the mud itself, speckled
  float stain = bfLCover( min( 1.0, vBfL.x * 1.4 + 0.1 ), 22.0, 1.3 ) * ( 1.0 - mud );
  col *= 1.0 - 0.22 * stain;
  vec3 mc = mix( vec3( ${hex3(o.mud[0])} ), vec3( ${hex3(o.mud[1])} ), wet ) * ( 0.75 + 0.35 * bfLNoise( vBfLP * 90.0 ) + 0.2 * ( bfLNoise( vBfLP * 700.0 ) - 0.5 ) );
  col = mix( col, mc, mud * 0.9 );
  col = mix( col, vec3( ${hex3(o.soot)} ) * ( 0.8 + 0.4 * bfLNoise( vBfLP * 60.0 ) ), soot );
  float fresh = exp( -max( 0.0, bfLNow - vBfLT ) / ${o.bloodDry.toFixed(1)} );
  col = mix( col, mix( vec3( ${hex3(o.blood[1])} ), vec3( ${hex3(o.blood[0])} ), fresh ), blood );
  // roughness each layer sets (blood last, it sits on top)
  float r = ${cloth ? R.wetCloth.toFixed(2) : R.wetSkin.toFixed(2)};
  float k = ${cloth ? '0.6' : '0.85'} * wet;
  r = mix( r, mix( ${R.mud.toFixed(2)}, ${R.mudWet.toFixed(2)}, wet ), mud ); k = max( k, mud );
  r = mix( r, ${R.soot.toFixed(2)}, soot ); k = max( k, soot );
  r = mix( r, mix( ${R.bloodDry.toFixed(2)}, ${R.blood.toFixed(2)}, fresh ), blood ); k = max( k, blood );
  bfLRoughSet = r; bfLRoughK = k;
}
`
}

export interface LayerUniforms { bfLNow: { value: number } }

/** Add the layers to a skin or cloth material (once). */
function layerMaterial(m: THREE.Material, cloth: boolean, now: LayerUniforms): void {
  const sm = m as THREE.MeshStandardMaterial
  if (!sm.isMeshStandardMaterial || m.userData.bfLayers) return
  m.userData.bfLayers = now
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r)
    Object.assign(s.uniforms, now)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 bfLayers;\nattribute float bfBloodT;\nvarying vec4 vBfL;\nvarying float vBfLT;\nvarying vec3 vBfLP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfL = bfLayers;\nvBfLT = bfBloodT;\nvBfLP = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + glsl(cloth))
      .replace('#include <color_fragment>', '#include <color_fragment>\nbfLayersApply( diffuseColor.rgb );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, bfLRoughSet, bfLRoughK );')
  }
  const key = m.customProgramCacheKey.bind(m)
  m.customProgramCacheKey = () => key() + (cloth ? '|bflayers-c' : '|bflayers')
  m.needsUpdate = true
}

interface Target { mesh: THREE.SkinnedMesh; layers: THREE.BufferAttribute; bloodT: THREE.BufferAttribute; P: Float32Array; N: Float32Array; bone: Uint8Array }

/** One figure's layers. Its skin and outfit geometry must be its own (the hero's is; copies of a cast share theirs). */
export class Grime {
  private targets: Target[] = []
  private boneNames: string[] = []
  readonly uni: LayerUniforms = { bfLNow: { value: 0 } }
  private now = 0
  private dirty = new Set<Target>()
  /** Bones' bind positions (knees, hands... for splashes). */
  readonly bones = new Map<string, THREE.Vector3>()
  constructor(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh || /_lod|_far/.test(m.name)) return
      const name = (m.material as THREE.Material).name
      const skin = /^mh_skin/.test(name), cloth = /^mh_outfit/.test(name)
      if (!skin && !cloth) return
      const g = m.geometry
      const P = g.getAttribute('position'), Nn = g.getAttribute('normal'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
      const n = P.count
      const lay = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) lay[i * 4 + 3] = 1
      const layers = new THREE.BufferAttribute(lay, 4).setUsage(THREE.DynamicDrawUsage)
      const bloodT = new THREE.BufferAttribute(new Float32Array(n).fill(-1e6), 1).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('bfLayers', layers)
      g.setAttribute('bfBloodT', bloodT)
      // bind-world positions and normals, and each vertex's main bone (for the regions)
      const pw = new Float32Array(n * 3), nw = new Float32Array(n * 3), bone = new Uint8Array(n), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.bindMatrix)
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix); pw[i * 3] = v.x; pw[i * 3 + 1] = v.y; pw[i * 3 + 2] = v.z
        v.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize(); nw[i * 3] = v.x; nw[i * 3 + 1] = v.y; nw[i * 3 + 2] = v.z
        let bk = 0, bw = -1
        if (si && sw) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bk = si.getComponent(i, k) }
        const bn = m.skeleton.bones[bk]?.name ?? ''
        let id = this.boneNames.indexOf(bn)
        if (id < 0) { id = this.boneNames.length; this.boneNames.push(bn) }
        bone[i] = Math.min(255, id)
      }
      m.skeleton.bones.forEach((b, i) => { if (!this.bones.has(b.name) && m.skeleton.boneInverses[i]) this.bones.set(b.name, new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert())) })
      this.targets.push({ mesh: m, layers, bloodT, P: pw, N: nw, bone })
      layerMaterial(m.material as THREE.Material, cloth, this.uni)
    })
  }

  get ok(): boolean { return this.targets.length > 0 }

  /** Splash a layer round a point (bind-world space), on surfaces facing `dir` if given. */
  splash(ch: Channel, at: THREE.Vector3, radius: number, amount: number, dir?: THREE.Vector3): void {
    const c = CHANNEL[ch]
    for (const t of this.targets) {
      const L = t.layers.array as Float32Array
      let any = false
      for (let i = 0; i < t.P.length / 3; i++) {
        const d = Math.hypot(t.P[i * 3] - at.x, t.P[i * 3 + 1] - at.y, t.P[i * 3 + 2] - at.z)
        if (d >= radius) continue
        if (dir && t.N[i * 3] * dir.x + t.N[i * 3 + 1] * dir.y + t.N[i * 3 + 2] * dir.z < -0.1) continue
        if (ch === 'wet') L[i * 4 + 3] = 1 - splash(1 - L[i * 4 + 3], d, radius, amount)
        else L[i * 4 + c] = splash(L[i * 4 + c], d, radius, amount)
        if (ch === 'blood') (t.bloodT.array as Float32Array)[i] = this.now
        any = true
      }
      if (any) this.dirty.add(t)
    }
  }

  /** Kneeling: mud on both knees (splashes round the knee joints, in front) and the shins. */
  kneel(amount: number): void {
    const F = new THREE.Vector3(0, 0, 1)
    for (const k of ['calf_l', 'calf_r']) { const at = this.bones.get(k); if (at) this.splash('mud', at.clone().add(new THREE.Vector3(0, 0, 0.05)), 0.11, amount, F) }
    this.region('mud', /^calf_[lr]$/, amount * 0.5, F, 0.1)
  }

  /** Add a layer over everything whose main bone matches `bones` (and faces `dir`, if given), `amount` per call. */
  region(ch: Channel, bones: RegExp, amount: number, dir?: THREE.Vector3, minDot = 0): void {
    const c = CHANNEL[ch]
    const ids = new Set(this.boneNames.map((n, i) => (bones.test(n) ? i : -1)).filter((i) => i >= 0))
    for (const t of this.targets) {
      const L = t.layers.array as Float32Array
      let any = false
      for (let i = 0; i < t.bone.length; i++) {
        if (!ids.has(t.bone[i])) continue
        if (dir && t.N[i * 3] * dir.x + t.N[i * 3 + 1] * dir.y + t.N[i * 3 + 2] * dir.z < minDot) continue
        if (ch === 'wet') L[i * 4 + 3] = Math.max(0, L[i * 4 + 3] - amount)
        else L[i * 4 + c] = Math.min(1, L[i * 4 + c] + amount)
        any = true
      }
      if (any) this.dirty.add(t)
    }
  }

  /** Rain wets everything a little each call; without it the wet slowly dries (`dryRate` per second). */
  weather(dt: number, rain: boolean, o = GRIME): void {
    for (const t of this.targets) {
      const L = t.layers.array as Float32Array
      let any = false
      for (let i = 3; i < L.length; i += 4) {
        const v = rain ? Math.max(0, L[i] - dt * o.rain) : Math.min(1, L[i] + dt * o.dry)
        if (v !== L[i]) { L[i] = v; any = true }
      }
      if (any) this.dirty.add(t)
    }
  }

  /** Wash: take off `k` of every layer (1 = clean; the wet stays, washing wets). */
  wash(k = GRIME.wash): void {
    for (const t of this.targets) {
      const L = t.layers.array as Float32Array
      for (let i = 0; i < L.length; i += 4) { L[i] *= 1 - k; L[i + 1] *= 1 - k; L[i + 2] *= 1 - k; L[i + 3] = Math.min(L[i + 3], 0.3) }
      this.dirty.add(t)
    }
  }

  /** How much of a layer is on the figure (0..1, mean over vertices with any): for tests and the HUD. */
  amount(ch: Channel): number {
    let s = 0, n = 0
    for (const t of this.targets) { const L = t.layers.array as Float32Array; for (let i = 0; i < L.length; i += 4) { s += ch === 'wet' ? 1 - L[i + 3] : L[i + CHANNEL[ch]]; n++ } }
    return n ? s / n : 0
  }

  /** Advance the clock (fresh blood dries) and upload what changed. */
  update(dt: number): void {
    this.now += dt
    this.uni.bfLNow.value = this.now
    for (const t of this.dirty) { t.layers.needsUpdate = true; t.bloodT.needsUpdate = true }
    this.dirty.clear()
  }
}

