// Scars, wounds and bruises (Step 42). Marks drawn by the skin and cloth shaders, not decals: each is a capsule in
// the mesh's bind space (so it rides the skin through every pose), measured in the skin's tangent plane at its
// centre (so it need not sit exactly on the surface), seen only from the side it faces.
//   scar: healed, from the recipe (blight.scars): paler and pinker, shiny, a little raised; some stitched.
//   cut: fresh, wet dark blood in a groove, red round it; dries darker and duller over minutes.
//   scrape: raw red speckled patch, rough.
//   bruise: soft, red-purple, darkening to purple-blue over minutes.
//   bandage: linen wrapped round the limb (the band is a cylinder round the bone), blood seeping on the wound's side.
// On cloth: a cut tears a dark slit with blood soaking out round it; a scrape scuffs it; bandages go over it.
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import { splitEyes } from './eyes.ts'

// ---- tuning ----
export const MARKS = {
  /** Marks per material (uniform arrays). */
  max: 12,
  /** Tiers that draw marks (Low's skin has no object-space varyings to spare). */
  tiers: ['medium', 'high', 'ultra'] as TierName[],
  /** Healed scars on the face (recipe names): where from the eyes / mouth (m, scaled: x toward the figure's left,
   *  y up, z forward), the line's direction, half length and half width (m, scaled). `_l` is the figure's left (+x). */
  scars: {
    brow_l: { from: 'eye_l', at: [0.004, 0.02, 0.012], axis: [0.35, 1, 0], half: 0.011, width: 0.0013 },
    brow_r: { from: 'eye_r', at: [-0.004, 0.02, 0.012], axis: [-0.35, 1, 0], half: 0.011, width: 0.0013 },
    cheek_l: { from: 'eye_l', at: [0.012, -0.032, 0.01], axis: [0.45, -1, 0], half: 0.016, width: 0.0014 },
    cheek_r: { from: 'eye_r', at: [-0.012, -0.032, 0.01], axis: [-0.45, -1, 0], half: 0.016, width: 0.0014 },
    nose: { from: 'eyes', at: [0.003, -0.024, 0.035], axis: [1, 0.3, 0], half: 0.006, width: 0.0012 },
    chin: { from: 'mouth', at: [0.006, -0.034, 0.0], axis: [1, 0.15, 0], half: 0.009, width: 0.0013 },
    forehead: { from: 'eyes', at: [-0.012, 0.055, 0.02], axis: [1, -0.2, 0], half: 0.02, width: 0.0015 },
    lip: { from: 'mouth', at: [0.008, 0.007, 0.004], axis: [0.15, 1, 0], half: 0.006, width: 0.001 },
  } as Record<string, { from: 'eye_l' | 'eye_r' | 'eyes' | 'mouth'; at: V3; axis: V3; half: number; width: number }>,
  /** Who carries which healed scars (the recipes' blight.scars: marks.test.ts checks). */
  cast: {
    player_man: ['brow_l'], player_woman: ['chin'], survivor_carpenter: ['nose'], survivor_elder: ['brow_l'],
    survivor_smith: ['forehead', 'cheek_r'], survivor_tanner: ['chin'], watch_archer_2: ['cheek_r'],
    watch_captain: ['cheek_l', 'brow_r'], watch_crossbow_1: ['nose', 'forehead'], watch_crossbow_2: ['cheek_l'],
    watch_spear_1: ['brow_r'], watch_spear_2: ['lip'],
  } as Record<string, string[]>,
  /** Wounds: half length and half width (m) of each kind; a bandage's half length along the limb and how far past
   *  the limb's radius it wraps. */
  wound: { cut: [0.03, 0.0022], scrape: [0.025, 0.014], bruise: [0.025, 0.025] } as Record<'cut' | 'scrape' | 'bruise', [number, number]>,
  bandage: { half: 0.045, radius: 0.075 },
  /** Where a hit lands: body parts (bone from → to), how often each is struck. */
  parts: {
    forearm_l: { from: 'lowerarm_l', to: 'hand_l', share: 0.3 },
    forearm_r: { from: 'lowerarm_r', to: 'hand_r', share: 0.3 },
    upperarm_l: { from: 'upperarm_l', to: 'lowerarm_l', share: 0.12 },
    upperarm_r: { from: 'upperarm_r', to: 'lowerarm_r', share: 0.12 },
    hand_l: { from: 'hand_l', to: 'middle_01_l', share: 0.08 },
    hand_r: { from: 'hand_r', to: 'middle_01_r', share: 0.08 },
    chest: { from: 'spine_02', to: 'spine_03', share: 0.1 },
    head: { from: 'neck_01', to: 'Head', share: 0.06 },
  } as Record<string, { from: string; to: string; share: number }>,
  /** Wound kinds by chance (cut, scrape, bruise). Most wounds kept; the oldest go first. */
  kinds: { cut: 0.45, scrape: 0.25, bruise: 0.3 },
  keep: 8,
  /** How a cut dries (s), a bruise darkens (s). */
  dry: 120, darken: 300,
  /** Blood soaking out through cloth round a tear: radius (m) at once, at most, and how fast it spreads (s). */
  soak: [0.008, 0.03, 30] as [number, number, number],
}
// ----------------

type V3 = [number, number, number]
export type MarkKind = 'scar' | 'cut' | 'scrape' | 'bruise' | 'bandage'
const KIND: Record<MarkKind, number> = { scar: 1, cut: 2, scrape: 3, bruise: 4, bandage: 5 }

/** One mark, in the figure's bind-world space. */
export interface Mark { kind: MarkKind; centre: V3; axis: V3; normal: V3; half: number; width: number; age: number; seed: number; strength: number; seep: number; part?: string }

const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** The axis made to lie in the surface (its normal part removed). */
export function tangentAxis(axis: V3, n: V3): V3 {
  const a = norm(axis), k = dot(a, n)
  const t: V3 = [a[0] - n[0] * k, a[1] - n[1] * k, a[2] - n[2] * k]
  if (Math.hypot(...t) > 1e-6) return norm(t)
  // straight into the surface: any line in it (across x, or y when the surface faces x)
  const o: V3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  const k2 = dot(o, n)
  return norm([o[0] - n[0] * k2, o[1] - n[1] * k2, o[2] - n[2] * k2])
}

/** The CPU twin of the shader's distance: a point's distance to a mark's line in the mark's tangent plane, over its
 *  half width (≤ 1 inside), and how far along (−1..1). Ends taper for lines (scar, cut). */
export function markDistance(m: Pick<Mark, 'kind' | 'centre' | 'axis' | 'normal' | 'half' | 'width'>, p: V3): { d: number; t: number } {
  const q: V3 = [p[0] - m.centre[0], p[1] - m.centre[1], p[2] - m.centre[2]]
  const t = dot(q, m.axis)
  const tc = Math.max(-m.half, Math.min(m.half, t))
  let r: V3 = [q[0] - m.axis[0] * tc, q[1] - m.axis[1] * tc, q[2] - m.axis[2] * tc]
  if (m.kind !== 'bandage') { const k = dot(r, m.normal); r = [r[0] - m.normal[0] * k, r[1] - m.normal[1] * k, r[2] - m.normal[2] * k] }
  const line = m.kind === 'scar' || m.kind === 'cut'
  const taper = line ? Math.max(0.15, Math.sqrt(Math.max(0, 1 - (t / m.half) ** 2))) : 1
  return { d: Math.hypot(...r) / (m.width * taper) + (Math.abs(t) > m.half && line ? 10 : 0), t: t / m.half }
}

/** Pick the struck part and wound kind from two random numbers (shares and kinds in MARKS). */
export function pickWound(r1: number, r2: number, side: 1 | -1, o = MARKS): { part: string; kind: 'cut' | 'scrape' | 'bruise' } {
  // the side facing the attacker takes the arm hits
  const parts = Object.entries(o.parts).filter(([k]) => !(side > 0 ? /_r$/ : /_l$/).test(k))
  const total = parts.reduce((a, [, p]) => a + p.share, 0)
  let x = r1 * total, part = parts[0][0]
  for (const [k, p] of parts) { if (x < p.share) { part = k; break } x -= p.share }
  const kk = o.kinds
  const kind = r2 < kk.cut ? 'cut' : r2 < kk.cut + kk.scrape ? 'scrape' : 'bruise'
  return { part, kind }
}

// ---- the shader ----

const GLSL_HEAD = /* glsl */ `
#define BF_MARKS ${MARKS.max}
uniform vec4 bfMarkA[ BF_MARKS ]; // centre (mesh space), half length
uniform vec4 bfMarkB[ BF_MARKS ]; // axis, half width
uniform vec4 bfMarkC[ BF_MARKS ]; // surface normal at the centre, kind (0 none, 1 scar, 2 cut, 3 scrape, 4 bruise, 5 bandage)
uniform vec4 bfMarkD[ BF_MARKS ]; // age (s), seed, strength, seep
varying vec3 vBfMP;
varying vec3 vBfMN;
float bfMarkH = 0.0;
float bfMarkRough = 0.5;
float bfMarkRoughK = 0.0;
float bfMHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float bfMNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( bfMHash( i ), bfMHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( bfMHash( i + vec3( 0, 1, 0 ) ), bfMHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( bfMHash( i + vec3( 0, 0, 1 ) ), bfMHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( bfMHash( i + vec3( 0, 1, 1 ) ), bfMHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
void bfMarks( inout vec3 col ) {
  vec3 n = normalize( vBfMN );
  for ( int i = 0; i < BF_MARKS; i ++ ) {
    float kind = bfMarkC[ i ].w;
    if ( kind < 0.5 ) continue;
    vec3 p = vBfMP - bfMarkA[ i ].xyz;
    vec3 ax = bfMarkB[ i ].xyz;
    float hl = bfMarkA[ i ].w, hw = bfMarkB[ i ].w;
    float t = dot( p, ax );
    vec3 r = p - ax * clamp( t, -hl, hl );
    float age = bfMarkD[ i ].x, seed = bfMarkD[ i ].y, k = bfMarkD[ i ].z;
    if ( kind > 4.5 ) {
      // bandage: a band round the limb (a cylinder about the bone)
      float inside = step( abs( t ), hl ) * ( 1.0 - smoothstep( 0.92, 1.0, length( r ) / hw ) );
      if ( inside <= 0.0 ) continue;
      vec3 side = normalize( cross( ax, abs( ax.y ) < 0.9 ? vec3( 0, 1, 0 ) : vec3( 1, 0, 0 ) ) );
      float ang = atan( dot( r, side ), dot( r, cross( ax, side ) ) );
      float wrap = fract( ( t / hl ) * 3.0 + ang * 0.32 + seed );
      float layer = smoothstep( 0.0, 0.06, wrap ) * ( 1.0 - 0.25 * smoothstep( 0.9, 1.0, wrap ) );
      float weave = 0.88 + 0.12 * bfMNoise( vBfMP * 2200.0 );
      vec3 linen = vec3( 0.78, 0.74, 0.64 ) * weave * ( 0.72 + 0.28 * layer ) * mix( 0.85, 1.0, step( 0.5, fract( t * 900.0 ) ) );
      float seep = bfMarkD[ i ].w * smoothstep( 0.2, 0.6, dot( n, bfMarkC[ i ].xyz ) ) * ( 1.0 - smoothstep( 0.2, 0.55, abs( t ) / hl + 0.25 * bfMNoise( vBfMP * 300.0 ) ) );
      linen = mix( linen, vec3( 0.32, 0.06, 0.05 ), seep * 0.85 );
      col = mix( col, linen, inside );
      bfMarkH += inside * ( 0.0003 * layer );
      bfMarkRough = mix( bfMarkRough, 0.92, inside ); bfMarkRoughK = max( bfMarkRoughK, inside );
      continue;
    }
    // the other marks lie in the surface: drop the part of the offset along the surface normal, show only on the side
    // they face
    float face = smoothstep( 0.05, 0.35, dot( n, bfMarkC[ i ].xyz ) );
    if ( face <= 0.0 ) continue;
    r -= bfMarkC[ i ].xyz * dot( r, bfMarkC[ i ].xyz );
    float u = t / hl;
    bool line = kind < 2.5;
    float taper = line ? max( 0.15, sqrt( max( 0.0, 1.0 - u * u ) ) ) : 1.0;
    float wob = line ? 0.7 + 0.6 * bfMNoise( vec3( t * 220.0, seed * 13.0, 0.5 ) ) : 1.0;
    float d = length( r ) / ( hw * taper * wob ) + ( line && abs( u ) > 1.0 ? 10.0 : 0.0 );
    if ( d > 4.0 ) continue;
#ifdef BF_MARK_CLOTH
    if ( kind > 1.5 && kind < 2.5 ) {
      // a tear: a dark slit, frayed, blood soaking out round it (wet and dark, drying browner)
      float slit = ( 1.0 - smoothstep( 0.25, 0.6, d + 0.3 * ( bfMNoise( vBfMP * 1500.0 ) - 0.5 ) ) ) * face * k;
      // the soak spreads through the cloth over the first minute (to a few centimetres)
      float soakR = ${MARKS.soak[0].toFixed(3)} + ${(MARKS.soak[1] - MARKS.soak[0]).toFixed(3)} * ( 1.0 - exp( -age / ${MARKS.soak[2].toFixed(1)} ) );
      float soak = ( 1.0 - smoothstep( 0.55, 1.0, length( r ) / soakR + 0.35 * ( bfMNoise( vBfMP * 140.0 + seed ) - 0.5 ) ) ) * face * k;
      float wet = exp( -age / ${MARKS.dry.toFixed(1)} );
      col = mix( col, col * mix( vec3( 0.42, 0.2, 0.17 ), vec3( 0.36, 0.06, 0.05 ), wet ), soak * 0.85 );
      col = mix( col, vec3( 0.03, 0.01, 0.01 ), slit );
      bfMarkRough = mix( bfMarkRough, mix( 0.85, 0.35, wet ), soak ); bfMarkRoughK = max( bfMarkRoughK, soak );
      bfMarkH -= slit * 0.0004;
    } else if ( kind > 2.5 && kind < 3.5 ) {
      float sc = ( 1.0 - smoothstep( 0.4, 1.0, d + 0.4 * ( bfMNoise( vBfMP * 300.0 + seed ) - 0.5 ) ) ) * face * k;
      col = mix( col, col * 1.25 + vec3( 0.04 ), sc * 0.5 * smoothstep( 0.3, 0.7, bfMNoise( vec3( t * 900.0, length( r ) * 200.0, seed ) ) ) );
      bfMarkRough = mix( bfMarkRough, 0.95, sc ); bfMarkRoughK = max( bfMarkRoughK, sc );
    }
#else
    if ( kind < 1.5 ) {
      // scar: paler and pinker, shiny, raised; some stitched
      float core = ( 1.0 - smoothstep( 0.4, 1.0, d ) ) * face * k;
      vec3 scar = col * vec3( 1.1, 0.93, 0.92 ) + vec3( 0.07, 0.035, 0.035 );
      float stitch = seed > 0.55 ? step( 0.82, fract( t * 140.0 + seed * 7.0 ) ) * ( 1.0 - smoothstep( 1.0, 2.4, d ) ) * face * k : 0.0;
      col = mix( col, scar, core * 0.75 );
      col = mix( col, col * vec3( 1.05, 0.9, 0.9 ) + vec3( 0.04, 0.02, 0.02 ), stitch * 0.6 );
      bfMarkH += ( core * 0.00012 + stitch * 0.00008 );
      bfMarkRough = mix( bfMarkRough, 0.3, core ); bfMarkRoughK = max( bfMarkRoughK, core * 0.85 );
    } else if ( kind < 2.5 ) {
      // cut: blood in a groove, wet then drying; inflamed round it
      float wet = exp( -age / ${MARKS.dry.toFixed(1)} );
      float core = ( 1.0 - smoothstep( 0.3, 1.0, d ) ) * face * k;
      float halo = ( 1.0 - smoothstep( 1.0, 3.8, d ) ) * ( 1.0 - core ) * face * k;
      col = mix( col, col * vec3( 1.04, 0.7, 0.66 ), halo * 0.65 );
      col = mix( col, mix( vec3( 0.1, 0.012, 0.01 ), vec3( 0.3, 0.015, 0.012 ), wet ), core );
      bfMarkH -= core * 0.00025;
      bfMarkRough = mix( bfMarkRough, mix( 0.62, 0.12, wet ), core ); bfMarkRoughK = max( bfMarkRoughK, core );
    } else if ( kind < 3.5 ) {
      // scrape: raw, speckled with blood, streaked along the drag
      float edge = d + 0.45 * ( bfMNoise( vBfMP * 260.0 + seed ) - 0.5 );
      float raw = ( 1.0 - smoothstep( 0.35, 1.0, edge ) ) * face * k;
      float streak = smoothstep( 0.35, 0.75, bfMNoise( vec3( t * 60.0, length( r ) * 900.0, seed * 5.0 ) ) );
      float speck = smoothstep( 0.6, 0.85, bfMNoise( vBfMP * 1400.0 + seed ) );
      col = mix( col, col * vec3( 1.0, 0.62, 0.56 ) + vec3( 0.05, 0.0, 0.0 ), raw * ( 0.55 + 0.35 * streak ) );
      col = mix( col, vec3( 0.25, 0.03, 0.02 ), raw * speck * 0.8 );
      bfMarkH -= raw * streak * 0.00008;
      bfMarkRough = mix( bfMarkRough, 0.78, raw ); bfMarkRoughK = max( bfMarkRoughK, raw );
    } else {
      // bruise: soft, red-purple to purple-blue as it darkens
      float stage = smoothstep( 0.0, ${MARKS.darken.toFixed(1)}, age );
      float soft = ( 1.0 - smoothstep( 0.1, 1.0, d ) ) * ( 0.75 + 0.25 * bfMNoise( vBfMP * 120.0 + seed ) ) * face * k;
      col = mix( col, col * mix( vec3( 0.78, 0.46, 0.56 ), vec3( 0.4, 0.28, 0.52 ), stage ), soft * ( 0.7 + 0.25 * stage ) );
    }
#endif
  }
}
`

/** Add marks to a skin or cloth material (once): its own varyings and uniforms, chained onto any earlier patch. */
export function markMaterial(m: THREE.Material, cloth: boolean): MarkUniforms | null {
  const sm = m as THREE.MeshStandardMaterial
  if (!sm.isMeshStandardMaterial) return null
  if (m.userData.bfMarks) return m.userData.bfMarks as MarkUniforms
  const N = MARKS.max
  const uni: MarkUniforms = {
    bfMarkA: { value: Array.from({ length: N }, () => new THREE.Vector4()) },
    bfMarkB: { value: Array.from({ length: N }, () => new THREE.Vector4(1, 0, 0, 1)) },
    bfMarkC: { value: Array.from({ length: N }, () => new THREE.Vector4()) },
    bfMarkD: { value: Array.from({ length: N }, () => new THREE.Vector4()) },
  }
  m.userData.bfMarks = uni
  sm.defines = { ...sm.defines, BF_MARKS_ON: '', ...(cloth ? { BF_MARK_CLOTH: '' } : {}) }
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r)
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBfMP;\nvarying vec3 vBfMN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfMP = position;\nvBfMN = normal;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\nbfMarks( diffuseColor.rgb );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, bfMarkRough, bfMarkRoughK );')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // marks' relief: a bump from the screen-space slopes of their height
  vec3 sx = dFdx( -vViewPosition ), sy = dFdy( -vViewPosition ), nn = normal;
  vec3 r1 = cross( sy, nn ), r2 = cross( nn, sx );
  float det = dot( sx, r1 ) * faceDirection;
  vec3 grad = sign( det ) * ( dFdx( bfMarkH ) * r1 + dFdy( bfMarkH ) * r2 );
  if ( abs( det ) > 1e-12 ) normal = normalize( abs( det ) * nn - grad );
}`)
  }
  const key = m.customProgramCacheKey.bind(m)
  m.customProgramCacheKey = () => key() + (cloth ? '|bfmarks-c' : '|bfmarks')
  m.needsUpdate = true
  return uni
}

export interface MarkUniforms { bfMarkA: { value: THREE.Vector4[] }; bfMarkB: { value: THREE.Vector4[] }; bfMarkC: { value: THREE.Vector4[] }; bfMarkD: { value: THREE.Vector4[] } }

/** A figure's marks: scars from the recipe, wounds as it is hurt, bandages; drawn on its skin and clothes. */
export class Marks {
  readonly list: Mark[] = []
  private targets: { mesh: THREE.SkinnedMesh; uni: MarkUniforms; toLocal: THREE.Matrix4; toLocalN: THREE.Matrix3; cloth: boolean }[] = []
  private skinPts: { p: Float32Array; n: Float32Array } | null = null
  private bones = new Map<string, THREE.Vector3>()
  private rnd: () => number
  private landmarks: Record<string, THREE.Vector3> = {}
  private s = 1
  readonly root: THREE.Object3D
  constructor(root: THREE.Object3D, seed = 1) {
    this.root = root
    let a = seed >>> 0
    this.rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    const pts: number[] = [], nrm: number[] = []
    let eyes: THREE.SkinnedMesh | null = null, face: THREE.SkinnedMesh | null = null
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh || /_lod|_far/.test(m.name)) return
      const name = (m.material as THREE.Material).name
      const skin = /^mh_skin/.test(name), cloth = /^mh_outfit/.test(name)
      if (/eyes_ball|fire_eyes/.test(name) && !eyes) eyes = m
      if (name === 'mh_skin_face' || (name === 'mh_skin' && !face)) face = m
      if (!skin && !cloth) return
      const uni = markMaterial(m.material as THREE.Material, cloth)
      if (!uni) return
      const toLocal = m.bindMatrix.clone().invert()
      this.targets.push({ mesh: m, uni, toLocal, toLocalN: new THREE.Matrix3().getNormalMatrix(toLocal), cloth })
      // where marks can land: the skin and, where it covers the body (the skin under it is often cut away), the cloth
      {
        const P = m.geometry.getAttribute('position'), Nn = m.geometry.getAttribute('normal'), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.bindMatrix)
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix); pts.push(v.x, v.y, v.z)
          v.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize(); nrm.push(v.x, v.y, v.z)
        }
      }
      // the bones' bind positions (for where hits land)
      const sk = m.skeleton
      sk.bones.forEach((b, i) => { if (!this.bones.has(b.name) && sk.boneInverses[i]) this.bones.set(b.name, new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert())) })
    })
    this.skinPts = pts.length ? { p: Float32Array.from(pts), n: Float32Array.from(nrm) } : null
    // face landmarks for scars: the eyes (fitted balls) and the mouth (Step 38's slit, else under the eyes)
    if (eyes && face) {
      const em = eyes as THREE.SkinnedMesh, fm = face as THREE.SkinnedMesh
      const P = em.geometry.getAttribute('position'), ep = new Float32Array(P.count * 3), v = new THREE.Vector3()
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(em.bindMatrix); ep[i * 3] = v.x; ep[i * 3 + 1] = v.y; ep[i * 3 + 2] = v.z }
      const balls = splitEyes(ep).sort((a, b) => a.centre[0] - b.centre[0])
      if (balls.length === 2) {
        const r = new THREE.Vector3(...balls[0].centre), l = new THREE.Vector3(...balls[1].centre)
        this.s = (l.x - r.x) / 0.063
        const mid = r.clone().add(l).multiplyScalar(0.5)
        const at = fm.userData.bfMouthAt as { slit: number; front: number } | undefined
        const mouth = at ? new THREE.Vector3(0, at.slit, at.front).applyMatrix4(fm.bindMatrix).setX(mid.x) : mid.clone().add(new THREE.Vector3(0, -0.068 * this.s, 0.02 * this.s))
        this.landmarks = { eye_l: l, eye_r: r, eyes: mid, mouth }
      }
    }
  }

  /** The skin's nearest point (bind space) to a guide point: position and normal. Optionally only facing `dir`. */
  private surface(guide: THREE.Vector3, dir?: THREE.Vector3): { p: V3; n: V3 } | null {
    const S = this.skinPts
    if (!S) return null
    let best = Infinity, bi = -1
    for (let i = 0; i < S.p.length / 3; i++) {
      if (dir && S.n[i * 3] * dir.x + S.n[i * 3 + 1] * dir.y + S.n[i * 3 + 2] * dir.z < 0.2) continue
      const d = (S.p[i * 3] - guide.x) ** 2 + (S.p[i * 3 + 1] - guide.y) ** 2 + (S.p[i * 3 + 2] - guide.z) ** 2
      if (d < best) { best = d; bi = i }
    }
    if (bi < 0) return null
    return { p: [S.p[bi * 3], S.p[bi * 3 + 1], S.p[bi * 3 + 2]], n: norm([S.n[bi * 3], S.n[bi * 3 + 1], S.n[bi * 3 + 2]]) }
  }

  /** The point of a limb's skin (within `radius` of `centre`) that best faces `dir`. */
  private facing(centre: THREE.Vector3, radius: number, dir: THREE.Vector3): { p: V3; n: V3 } | null {
    const S = this.skinPts
    if (!S) return null
    let best = -Infinity, bi = -1
    for (let i = 0; i < S.p.length / 3; i++) {
      const d = Math.hypot(S.p[i * 3] - centre.x, S.p[i * 3 + 1] - centre.y, S.p[i * 3 + 2] - centre.z)
      if (d > radius) continue
      const score = S.n[i * 3] * dir.x + S.n[i * 3 + 1] * dir.y + S.n[i * 3 + 2] * dir.z - (d / radius) * 0.6
      if (score > best) { best = score; bi = i }
    }
    if (bi < 0) return null
    return { p: [S.p[bi * 3], S.p[bi * 3 + 1], S.p[bi * 3 + 2]], n: norm([S.n[bi * 3], S.n[bi * 3 + 1], S.n[bi * 3 + 2]]) }
  }

  /** Healed scars from the recipe's list (names in MARKS.scars). */
  scars(names: string[], o = MARKS): void {
    for (const name of names) {
      const sc = o.scars[name], base = sc && this.landmarks[sc.from]
      if (!sc || !base) continue
      const guide = base.clone().add(new THREE.Vector3(...sc.at).multiplyScalar(this.s))
      const hit = this.surface(guide.clone().add(new THREE.Vector3(0, 0, 0.03)), new THREE.Vector3(0, 0, 1)) ?? this.surface(guide)
      if (!hit) continue
      this.list.push({ kind: 'scar', centre: hit.p, normal: hit.n, axis: tangentAxis(sc.axis, hit.n), half: sc.half * this.s, width: sc.width * this.s, age: 1e6, seed: this.rnd(), strength: 1, seep: 0, part: name })
    }
    this.upload()
  }

  /** A wound on a part (MARKS.parts), on the side facing `dir` (bind space, toward the attacker). */
  wound(part: string, kind: 'cut' | 'scrape' | 'bruise', dir: THREE.Vector3, o = MARKS): Mark | null {
    const pp = o.parts[part]
    const a = pp && this.bones.get(pp.from), b = pp && this.bones.get(pp.to)
    if (!a || !b) return null
    const along = 0.3 + 0.45 * this.rnd()
    const onBone = a.clone().lerp(b, along)
    const d = dir.clone().setY(dir.y * 0.3).normalize()
    const hit = this.facing(onBone, part.startsWith('hand') ? 0.045 : 0.09, d) ?? this.surface(onBone)
    if (!hit) return null
    const limb = b.clone().sub(a).normalize()
    // cuts slant across the limb; scrapes drag along it
    const across = new THREE.Vector3().crossVectors(limb, new THREE.Vector3(...hit.n)).normalize()
    const ax = kind === 'scrape' ? limb : across.lerp(limb, 0.35 * this.rnd()).normalize()
    const [half, width] = o.wound[kind]
    const m: Mark = { kind, centre: hit.p, normal: hit.n, axis: tangentAxis([ax.x, ax.y, ax.z], hit.n), half: half * (0.7 + 0.5 * this.rnd()), width, age: 0, seed: this.rnd(), strength: 1, seep: 0, part }
    const wounds = this.list.filter((x) => x.kind !== 'scar' && x.kind !== 'bandage')
    if (wounds.length >= o.keep) this.list.splice(this.list.indexOf(wounds[0]), 1)
    this.list.push(m)
    this.upload()
    return m
  }

  /** Bandage a wound (Phase H's bandaging calls this): linen round the limb over it, blood seeping on its side. */
  bandage(w: Mark, o = MARKS): Mark | null {
    const pp = w.part ? o.parts[w.part] : null
    const a = pp && this.bones.get(pp.from), b = pp && this.bones.get(pp.to)
    if (!a || !b) return null
    const axis = b.clone().sub(a).normalize()
    // the band's centre on the bone, level with the wound
    const c = a.clone().addScaledVector(axis, new THREE.Vector3(...w.centre).sub(a).dot(axis))
    const m: Mark = { kind: 'bandage', centre: [c.x, c.y, c.z], axis: [axis.x, axis.y, axis.z], normal: w.normal, half: o.bandage.half, width: o.bandage.radius, age: 0, seed: this.rnd(), strength: 1, seep: w.kind === 'bruise' ? 0 : 0.8, part: w.part }
    this.list.push(m)
    this.upload()
    return m
  }

  /** Age the wounds (cuts dry, bruises darken). */
  update(dt: number): void {
    if (!this.list.some((m) => m.kind !== 'scar')) return
    for (const m of this.list) if (m.kind !== 'scar') m.age += dt
    for (const t of this.targets) this.list.slice(0, MARKS.max).forEach((m, i) => { t.uni.bfMarkD.value[i].x = m.age })
  }

  /** Write the marks into every target material's uniforms (in that mesh's own space). */
  upload(): void {
    const v = new THREE.Vector3()
    for (const t of this.targets) {
      for (let i = 0; i < MARKS.max; i++) {
        const m = this.list[i]
        const visible = m && !(t.cloth && (m.kind === 'scar' || m.kind === 'bruise'))
        if (!m || !visible) { t.uni.bfMarkC.value[i].set(0, 0, 0, 0); continue }
        v.set(...m.centre).applyMatrix4(t.toLocal)
        const scale = new THREE.Vector3(1, 0, 0).applyMatrix3(t.toLocalN).length() || 1
        t.uni.bfMarkA.value[i].set(v.x, v.y, v.z, m.half)
        v.set(...m.axis).applyMatrix3(t.toLocalN).normalize()
        t.uni.bfMarkB.value[i].set(v.x, v.y, v.z, m.width / scale)
        v.set(...m.normal).applyMatrix3(t.toLocalN).normalize()
        t.uni.bfMarkC.value[i].set(v.x, v.y, v.z, KIND[m.kind])
        t.uni.bfMarkD.value[i].set(m.age, m.seed, m.strength, m.seep)
      }
    }
  }
}
