// Skin tone, age and weather (Step 43). The forge already paints a general weathering into each face; this adds,
// in the face's skin shader, what winter and years do (from the eyes and mouth, so it fits every head):
//   chapped, red cheeks and nose tip and wind-burn (the recipe's `weather`: the Watch most, then workers);
//   cracked, dulled lips in the cold;
//   age lines to the recipe's age: forehead lines, crow's feet, the fold from nose to mouth, lines under the eyes,
//   bands on the neck; paler, greyer skin on the old;
//   sweat (when winded): a wet sheen and beads on the forehead, temples and upper lip.
// The dead get the age lines only.
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import { splitEyes } from './eyes.ts'

// ---- tuning ----
export const WINTER = {
  tiers: ['medium', 'high', 'ultra'] as TierName[],
  /** Each person's age (MakeHuman 0..1: 0.5 ≈ 25 years, 1 ≈ 90) and weather (0..1, months outdoors), from the
   *  recipes (winter.test.ts checks). Anyone not here: `fallback`. */
  cast: {
    dead_bloater: [0.6, 0.3], dead_crawler: [0.6, 0.3], dead_fevered: [0.3, 0.3], dead_leaper: [0.25, 0.3],
    dead_shambler_broad: [0.55, 0.3], dead_shambler_thin: [0.45, 0.3], dead_shambler_woman: [0.5, 0.3], dead_shrieker: [0.3, 0.3],
    player_man: [0.42, 0.6], player_woman: [0.4, 0.6],
    survivor_carpenter: [0.38, 0.55], survivor_elder: [0.9, 0.55], survivor_farmer: [0.55, 0.55], survivor_healer: [0.45, 0.55],
    survivor_smith: [0.5, 0.55], survivor_tanner: [0.32, 0.55],
    watch_archer_1: [0.3, 0.7], watch_archer_2: [0.28, 0.7], watch_captain: [0.62, 0.7], watch_crossbow_1: [0.55, 0.7],
    watch_crossbow_2: [0.45, 0.7], watch_spear_1: [0.35, 0.7], watch_spear_2: [0.48, 0.7], watch_spear_3: [0.22, 0.7],
  } as Record<string, [number, number]>,
  fallback: [0.45, 0.6] as [number, number],
  /** Age lines start at this age and are full at `ageFull`; pallor from `paleFrom` (share of grey at 1). */
  ageFrom: 0.5, ageFull: 0.95, paleFrom: 0.72, pale: 0.28,
  /** Line depths (m) and spacing (forehead lines apart, m, scaled). */
  foreheadDepth: 0.00016, foreheadGap: 0.0085, crowDepth: 0.0001, foldDepth: 0.00035, neckDepth: 0.00014,
  /** Chapping: colour (multiplied), strength at weather 1, roughness added. Lips: crack depth, dulling. */
  chap: [1.1, 0.7, 0.66] as [number, number, number], chapK: 0.8, chapRough: 0.16,
  lipCrack: 0.00007, lipDull: 0.15,
  /** Sweat: roughness at full sweat, bead size (cells per m) and how much of the zone beads. */
  sweatRough: 0.16, beadCells: 850, beadShare: 0.22,
  /** How fast sweat comes (s, to full when winded) and dries (s). */
  sweatIn: 8, sweatOut: 60,
}
// ----------------

const GLSL = /* glsl */ `
uniform vec4 bfWEyeR;   // right eye centre (object space), scale
uniform vec4 bfWEyeL;   // left eye centre, the mouth's slit height
uniform vec4 bfWMouth;  // the mouth (centre of the slit), its front
uniform vec4 bfWTrait;  // age lines 0..1, weather 0..1, pallor 0..1, living (1) / dead (0)
uniform float bfWSweat;
varying vec3 vBfWP;
varying vec3 vBfWN;
float bfWH = 0.0;
float bfWAdd = 0.0;   // roughness added (chapping, dry lips)
float bfWSetR = 0.5;  // roughness set (sweat) ...
float bfWSetK = 0.0;  // ... this much
float bfWHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float bfWNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( bfWHash( i ), bfWHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( bfWHash( i + vec3( 0, 1, 0 ) ), bfWHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( bfWHash( i + vec3( 0, 0, 1 ) ), bfWHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( bfWHash( i + vec3( 0, 1, 1 ) ), bfWHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
// a groove of half width w along a line from a to b (in the face plane: x, y)
float bfWGroove( vec2 p, vec2 a, vec2 b, float w ) {
  vec2 ab = b - a; float t = clamp( dot( p - a, ab ) / dot( ab, ab ), 0.0, 1.0 );
  float d = length( p - a - ab * t ) / w;
  return ( 1.0 - smoothstep( 0.0, 1.0, d ) ) * sin( t * 3.14159 );
}
void bfWinter( inout vec3 col ) {
  float s = bfWEyeR.w;
  vec3 mid = ( bfWEyeR.xyz + bfWEyeL.xyz ) * 0.5;
  vec3 d = ( vBfWP - mid ) / s;           // face frame, metres at the standard head
  float front = smoothstep( 0.1, 0.5, normalize( vBfWN ).z );
  float ax = abs( d.x );
  float slit = ( bfWEyeL.w - mid.y ) / s;
  float age = bfWTrait.x, weather = bfWTrait.y, pale = bfWTrait.z, living = bfWTrait.w;
  float lum = dot( col, vec3( 0.3, 0.59, 0.11 ) );
  // pallor: greyer, paler skin with age (the face and neck)
  col = mix( col, vec3( lum ) * vec3( 1.04, 1.0, 0.98 ) * 1.04, pale * ( 1.0 - smoothstep( 0.1, 0.2, abs( d.x ) - 0.06 ) ) );
  // ---- age lines (everyone)
  if ( age > 0.0 ) {
    // forehead: horizontal lines between the brows and the hairline, wavering, deepest mid-forehead
    float fz = smoothstep( 0.022, 0.03, d.y ) * ( 1.0 - smoothstep( 0.06, 0.075, d.y ) ) * ( 1.0 - smoothstep( 0.03, 0.05, ax ) ) * front;
    float fl = sin( ( d.y + 0.0025 * ( bfWNoise( vec3( d.x * 70.0, 1.0, 2.0 ) ) - 0.5 ) ) * 6.2832 / ${WINTER.foreheadGap.toFixed(4)} );
    float fg = smoothstep( 0.82, 1.0, fl ) * fz * smoothstep( 0.3, 0.6, bfWNoise( vec3( d.x * 40.0, d.y * 120.0, 3.0 ) ) + 0.2 );
    // crow's feet: fanning out from each eye's outer corner
    float cr = 0.0;
    for ( int k = 0; k < 2; k ++ ) {
      vec3 e = ( ( k == 0 ? bfWEyeR.xyz : bfWEyeL.xyz ) - mid ) / s;
      float out_ = k == 0 ? -1.0 : 1.0;
      vec2 c = vec2( e.x + out_ * 0.016, e.y - 0.002 );
      vec2 q = vec2( ( d.x - c.x ) * out_, d.y - c.y );
      float r = length( q );
      float ang = atan( q.y, q.x );
      float zone = smoothstep( 0.002, 0.005, r ) * ( 1.0 - smoothstep( 0.012, 0.02, r ) ) * smoothstep( -0.2, 0.3, q.x / max( r, 1e-4 ) );
      cr += smoothstep( 0.75, 1.0, sin( ang * 15.0 + 2.0 * bfWNoise( vec3( q * 300.0, 5.0 ) ) ) ) * zone;
      // the line under the eye
      vec2 u = vec2( d.x - e.x, d.y - e.y + 0.016 );
      cr += ( 1.0 - smoothstep( 0.0, 0.0015, abs( u.y + 6.0 * u.x * u.x ) ) ) * ( 1.0 - smoothstep( 0.006, 0.013, abs( u.x ) ) ) * 0.7;
    }
    // the folds from the nose's wings to the corners of the mouth
    float fold = bfWGroove( vec2( ax, d.y ), vec2( 0.017, -0.036 ), vec2( 0.031, slit - 0.008 ), 0.0028 );
    // the neck: soft horizontal bands below the jaw
    float nz = smoothstep( slit - 0.075, slit - 0.085, d.y ) * smoothstep( slit - 0.17, slit - 0.15, d.y ) * ( 1.0 - smoothstep( 0.03, 0.05, ax ) );
    float nb = smoothstep( 0.7, 1.0, sin( d.y * 6.2832 / 0.016 + 2.0 * bfWNoise( vec3( d.x * 30.0, 7.0, 1.0 ) ) ) ) * nz;
    float lines = fg + cr * 0.8 + nb;
    bfWH -= age * ( fg * ${WINTER.foreheadDepth.toExponential(2)} + cr * ${WINTER.crowDepth.toExponential(2)} + fold * ${WINTER.foldDepth.toExponential(2)} + nb * ${WINTER.neckDepth.toExponential(2)} ) * s;
    col *= 1.0 - age * ( 0.12 * lines + 0.18 * fold );
  }
  if ( living < 0.5 ) return;
  // ---- winter: chapped cheeks and nose tip, wind-burn
  vec2 ck = vec2( ax - 0.03, d.y + 0.03 );
  float cheek = 1.0 - smoothstep( 0.008, 0.024, length( ck * vec2( 1.0, 1.3 ) ) );
  float nose = ( 1.0 - smoothstep( 0.004, 0.013, length( vec2( d.x, d.y + 0.037 ) ) ) ) * smoothstep( 0.02, 0.035, d.z );
  float chap = ( cheek * 0.8 + nose ) * front * weather * ( 0.75 + 0.5 * bfWNoise( vBfWP * 260.0 ) );
  col = mix( col, col * vec3( ${WINTER.chap.map((v) => v.toFixed(2)).join(', ')} ), chap * ${WINTER.chapK.toFixed(2)} );
  bfWAdd += chap * ${WINTER.chapRough.toFixed(2)};
  bfWH += chap * 0.00004 * s * ( bfWNoise( vBfWP * 1800.0 ) - 0.5 );
  // ---- cracked lips: fine vertical fissures, duller
  float lip = ( 1.0 - smoothstep( 0.02, 0.026, ax ) ) * ( 1.0 - smoothstep( 0.005, 0.009, abs( d.y - slit ) ) ) * front * weather;
  float crack = smoothstep( 0.8, 0.95, bfWNoise( vec3( d.x * 900.0, d.y * 90.0, 4.0 ) ) ) * lip;
  col = mix( col, col * 0.82 + vec3( lum ) * 0.1, lip * ${WINTER.lipDull.toFixed(2)} );
  col *= 1.0 - crack * 0.35;
  bfWH -= crack * ${WINTER.lipCrack.toExponential(2)} * s;
  bfWAdd += lip * 0.12;
  // ---- sweat: forehead, temples, upper lip: a wet sheen and beads
  if ( bfWSweat > 0.001 ) {
    float fh = smoothstep( 0.018, 0.028, d.y ) * ( 1.0 - smoothstep( 0.07, 0.085, d.y ) ) * ( 1.0 - smoothstep( 0.05, 0.07, ax ) );
    float ul = ( 1.0 - smoothstep( 0.018, 0.024, ax ) ) * smoothstep( slit + 0.004, slit + 0.007, d.y ) * ( 1.0 - smoothstep( slit + 0.014, slit + 0.018, d.y ) );
    float z = ( fh + ul ) * bfWSweat;
    float cell = bfWNoise( vBfWP * ${WINTER.beadCells.toFixed(1)} );
    float bead = smoothstep( 1.0 - ${WINTER.beadShare.toFixed(2)}, 1.0, cell ) * z;
    bfWH += bead * 0.00012 * s;
    bfWSetR = ${WINTER.sweatRough.toFixed(2)} - 0.08 * bead; bfWSetK = clamp( z, 0.0, 1.0 );
  }
}
`

export interface WinterUniforms {
  bfWEyeR: { value: THREE.Vector4 }; bfWEyeL: { value: THREE.Vector4 }; bfWMouth: { value: THREE.Vector4 }
  bfWTrait: { value: THREE.Vector4 }; bfWSweat: { value: number }
}

/** Age lines from age (0..1, MakeHuman): none young, full at `ageFull`. */
export function ageLines(age: number, o = WINTER): number { const t = Math.max(0, Math.min(1, (age - o.ageFrom) / (o.ageFull - o.ageFrom))); return t * t * (3 - 2 * t) }
/** Pallor from age. */
export function pallor(age: number, o = WINTER): number { return Math.max(0, Math.min(1, (age - o.paleFrom) / (1 - o.paleFrom))) * o.pale }

/** Sweat follows how winded someone is: up over `sweatIn` s, dries over `sweatOut` s. */
export function sweatStep(sweat: number, winded: number, dt: number, o = WINTER): number {
  const want = Math.max(0, Math.min(1, (winded - 0.35) / 0.5))
  return want > sweat ? Math.min(want, sweat + dt / o.sweatIn) : Math.max(want, sweat - dt / o.sweatOut)
}

/** Add age, weather and sweat to a figure's face skin (Medium and up). Returns the uniforms (set bfWSweat). */
export function applyWinter(root: THREE.Object3D, id: string, tier: TierName, opts: { dead?: boolean } = {}, o = WINTER): WinterUniforms | null {
  if (!o.tiers.includes(tier)) return null
  let face: THREE.SkinnedMesh | null = null, eyes: THREE.SkinnedMesh | null = null
  root.traverse((x) => {
    const m = x as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || /_lod|_far/.test(m.name)) return
    const name = (m.material as THREE.Material).name
    if (name === 'mh_skin_face' || (name === 'mh_skin' && !face)) face = m
    if (/eyes_ball|fire_eyes/.test(name) && !eyes) eyes = m
  })
  if (!face || !eyes) return null
  const fm = face as THREE.SkinnedMesh, em = eyes as THREE.SkinnedMesh
  const mat = fm.material as THREE.MeshStandardMaterial
  if (!mat.isMeshStandardMaterial) return null
  if (mat.userData.bfWinter) return mat.userData.bfWinter as WinterUniforms
  // the eyes and mouth in the face mesh's own space
  const P = em.geometry.getAttribute('position'), ep = new Float32Array(P.count * 3), v = new THREE.Vector3()
  const toFace = fm.bindMatrix.clone().invert().multiply(em.bindMatrix)
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(toFace); ep[i * 3] = v.x; ep[i * 3 + 1] = v.y; ep[i * 3 + 2] = v.z }
  const balls = splitEyes(ep).sort((a, b) => a.centre[0] - b.centre[0])
  if (balls.length !== 2) return null
  const s = (balls[1].centre[0] - balls[0].centre[0]) / 0.063
  const at = fm.userData.bfMouthAt as { slit: number; front: number } | undefined
  const midY = (balls[0].centre[1] + balls[1].centre[1]) / 2
  const slit = at?.slit ?? midY - 0.068 * s
  const [age, weather] = o.cast[id] ?? o.fallback
  const uni: WinterUniforms = {
    bfWEyeR: { value: new THREE.Vector4(...balls[0].centre, s) },
    bfWEyeL: { value: new THREE.Vector4(...balls[1].centre, slit) },
    bfWMouth: { value: new THREE.Vector4((balls[0].centre[0] + balls[1].centre[0]) / 2, slit, at?.front ?? 0, 0) },
    bfWTrait: { value: new THREE.Vector4(ageLines(age, o), opts.dead ? 0 : weather, pallor(age, o), opts.dead ? 0 : 1) },
    bfWSweat: { value: 0 },
  }
  mat.userData.bfWinter = uni
  const prev = mat.onBeforeCompile
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    Object.assign(sh.uniforms, uni)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBfWP;\nvarying vec3 vBfWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfWP = position;\nvBfWN = normal;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\nbfWinter( diffuseColor.rgb );')
      // chapping and dry lips add roughness; sweat sets it
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( min( 1.0, roughnessFactor + bfWAdd ), bfWSetR, bfWSetK );')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 sx = dFdx( -vViewPosition ), sy = dFdy( -vViewPosition ), nn = normal;
  vec3 r1 = cross( sy, nn ), r2 = cross( nn, sx );
  float det = dot( sx, r1 ) * faceDirection;
  vec3 grad = sign( det ) * ( dFdx( bfWH ) * r1 + dFdy( bfWH ) * r2 );
  if ( abs( det ) > 1e-12 ) normal = normalize( abs( det ) * nn - grad );
}`)
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => key() + '|bfwinter'
  mat.needsUpdate = true
  return uni
}
