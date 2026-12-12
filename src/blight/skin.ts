// Blighthold skin shading (Step 30). Patches the forge's skin materials (mh_skin, mh_skin_face, mh_skin_hands) on the
// cast and stand-ins with a cheap subsurface look; WebGL2, no true SSS (see the look bible's limits):
//   - wrap diffuse, wider in red than in blue, so the light/dark edge goes soft and warm instead of hard and grey
//   - a red-shifted shadow edge: inside a penumbra red falls off slower than green and blue
//   - translucency: thin parts (ears, nostril rims, fingers, web of the thumb) pass a deep red light from behind,
//     from the light *before* the shadow, weighted by a per-vertex thinness
//   - two specular lobes: the material's broad one plus a tight oily one on the forehead, nose, lips and knuckles,
//     where the roughness is also lower
//   - micro detail (Step 31): pores, fine skin lines and creases from one tiling height map, sampled three ways
//     (triplanar) on the bind pose so the scale is real-world, bumped onto the normal, faded out with distance
// Phones (Low / Medium) use the simple version: wrap diffuse and one lobe; Medium gets weaker micro detail, Low none.
// Per-vertex data (attribute skinData = thinness, oiliness, hands) is worked out once per geometry from the bind pose.
import * as THREE from 'three'
import type { TierName } from './tiers.ts'

// ---- tuning ----
export const SKIN = {
  wrap: [0.42, 0.22, 0.16] as [number, number, number], // full: diffuse wrap per channel (r, g, b)
  wrapSimple: 0.22,           // phones: one wrap for all channels
  shadowEdge: [0.55, 0.85, 1.0] as [number, number, number], // penumbra curve per channel (lower = redder edge)
  translucency: 0.9,          // strength of light through thin parts
  transColor: 0xff4a26,       // colour of light through skin (blood under it)
  transDistortion: 0.35,      // how far the surface normal bends the light through (wider glow)
  transPower: 3,              // falloff of the glow away from straight behind
  thinNear: 0.003,            // thickness (m) at or under which a part counts as fully thin (an ear rim)
  thinFar: 0.012,             // thickness (m) from which no light comes through (cheeks and lips are 12+ mm to the mouth)
  searchRadius: 0.015,        // how far to look for the other side (m)
  faceFrontDamp: 0.7,         // share of glow removed over the face front (cheeks, nose, brow)
  smoothRadius: 0.006,        // thinness is averaged over this radius (m): no blocky patches on sparse finger meshes
  oil: 0.35,                  // strength of the tight oily lobe
  oilRoughness: 0.42,         // its roughness, as a share of the skin's own
  oilRoughnessDrop: 0.25,
  /** Step 35 hand grime (handgrime.ts): where it starts (m), colours, roughness of dry blood / mud / soot, noise scale. */
  grimeKnuckleRadius: 0.009,
  grime: { blood: 0x320504, bloodDry: 0x1f0806, mud: 0x3a2918, soot: 0x141210, roughDry: 0.82, cell: 70, fine: 260, edge: 0.18 },
  /** Step 37 peach fuzz: a faint lit rim at grazing angles on skin that isn't hands (living / dead), power, tint. */
  fuzz: 0.13, fuzzDead: 0.05, fuzzPower: 3.5, fuzzColor: [1.0, 0.93, 0.86] as [number, number, number],
  wetRoughness: 0.22,         // hands' roughness when fully wet (rain, water, blood: wet.ts)     // how much lower the base roughness gets where oily
  detail: {
    tile: 40,                 // height-map tiles per metre (one tile ~2.5 cm of skin)
    poreDepth: 0.00013,       // m
    lineDepth: 0.00011,       // m, the cross-hatch on the back of the hand
    creaseDepth: 0.00014,     // m, knuckle creases
    fadeNear: 0.35,           // full detail up to this distance (m)
    fadeFar: 1.2,             // none from here: costs nothing to see, and no shimmer
    poreTight: 1.4,           // pore pattern scale on the nose and cheeks (tighter)
    poreWide: 0.75,           // and on the forehead (larger)
    medium: 0.5,              // Medium's strength (Low has none)
    stubbleDepth: 0.00018,    // m, Step 40: cut hairs in the beard (skinStubble attribute, beard.ts)
    stubbleTile: 3.7,         // their pattern this much finer than the pores
    stubbleRough: 0.12,       // and the beard this much rougher (hair, not skin)
    beardGrain: [1400, 380],  // cells per m (across, down) of the beard-root hash under a beard
    beardCover: 0.55,         // how much of the skin's colour under a full beard the roots take at least
  },
  dead: { translucency: 0.35, transColor: 0x7a6a52, oil: 0.25 }, // the dead: little blood to glow, a waxy sheen
}
// ----------------

export const isSkin = (m: THREE.Material): boolean => /^mh_skin/.test(m.name)

/**
 * Thinness per vertex (0 thick .. 1 thin): distance to the nearest point of the skin on the other side (a vertex
 * behind this one whose normal faces the other way), mapped from thinFar..thinNear. P, N: xyz per vertex.
 */
export function thinness(P: ArrayLike<number>, N: ArrayLike<number>, o = SKIN): Float32Array {
  const n = P.length / 3, cell = o.searchRadius, out = new Float32Array(n)
  const key = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`
  const grid = new Map<string, number[]>()
  for (let i = 0; i < n; i++) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i) }
  for (let i = 0; i < n; i++) {
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]
    const cx = Math.floor(px / cell), cy = Math.floor(py / cell), cz = Math.floor(pz / cell)
    let best = o.searchRadius
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const l = grid.get(`${cx + a},${cy + b},${cz + c}`); if (!l) continue
      for (const j of l) {
        if (j === i) continue
        const dx = P[j * 3] - px, dy = P[j * 3 + 1] - py, dz = P[j * 3 + 2] - pz
        const behind = -(dx * nx + dy * ny + dz * nz) // along -N
        if (behind <= 0.0005) continue
        if (nx * N[j * 3] + ny * N[j * 3 + 1] + nz * N[j * 3 + 2] > -0.2) continue // must face away from us
        const d = Math.hypot(dx, dy, dz)
        if (d < best) best = d
      }
    }
    out[i] = Math.min(1, Math.max(0, (o.thinFar - best) / (o.thinFar - o.thinNear)))
  }
  return out
}

/** Average a per-vertex value over the vertices within r (one pass). */
export function smoothValues(P: ArrayLike<number>, v: Float32Array, r: number): Float32Array {
  const n = P.length / 3, out = new Float32Array(n), grid = new Map<string, number[]>()
  const k = (x: number, y: number, z: number) => `${Math.floor(x / r)},${Math.floor(y / r)},${Math.floor(z / r)}`
  for (let i = 0; i < n; i++) { const key = k(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let l = grid.get(key); if (!l) grid.set(key, (l = [])); l.push(i) }
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(P[i * 3] / r), cy = Math.floor(P[i * 3 + 1] / r), cz = Math.floor(P[i * 3 + 2] / r)
    let sum = 0, wsum = 0
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const j of grid.get(`${cx + a},${cy + b},${cz + c}`) ?? []) {
        const d = Math.hypot(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2])
        if (d > r) continue
        const w = 1 - d / r; sum += v[j] * w; wsum += w
      }
    }
    out[i] = wsum ? sum / wsum : v[i]
  }
  return out
}

const soft = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)))
const box = (v: number, lo: number, hi: number, f: number) => soft(v, lo - f, lo) * (1 - soft(v, hi, hi + f))

/**
 * Oiliness per vertex (0..1): forehead, nose and lips, placed from the eyes' midpoint (bind pose: x across, y up,
 * z forward); plus knuckles from the skin weights (the hand / first finger joint seam and the first / second).
 */
export function oiliness(P: ArrayLike<number>, eye: [number, number, number] | null, knuckle: (i: number) => number): Float32Array {
  const n = P.length / 3, out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let v = knuckle(i)
    if (eye) {
      const x = Math.abs(P[i * 3] - eye[0]), y = P[i * 3 + 1] - eye[1], z = P[i * 3 + 2] - eye[2]
      const front = soft(z, -0.035, -0.015)
      const forehead = box(y, 0.03, 0.07, 0.012) * (1 - soft(x, 0.02, 0.035))   // the T-zone: middle of the brow
      const nose = box(y, -0.055, -0.005, 0.006) * (1 - soft(x, 0.008, 0.016))
      const lips = box(y, -0.086, -0.064, 0.004) * (1 - soft(x, 0.016, 0.024))
      v = Math.max(v, front * Math.max(forehead * 0.7, nose, lips * 0.6))
    }
    out[i] = v
  }
  return out
}

/** Where thin geometry should not glow (0..1): eyelids and lips are thin in the mesh (their inner faces are
 *  millimetres away) but full of tissue and blood that keep the light in. */
export function noGlow(P: ArrayLike<number>, eye: [number, number, number] | null): Float32Array {
  const n = P.length / 3, out = new Float32Array(n)
  if (!eye) return out
  for (let i = 0; i < n; i++) {
    const x = Math.abs(P[i * 3] - eye[0]), y = P[i * 3 + 1] - eye[1], z = P[i * 3 + 2] - eye[2]
    if (z < -0.04) continue // the ears and the back of the head keep their glow
    const lids = box(y, -0.035, 0.02, 0.008) * (1 - soft(x, 0.05, 0.062))
    const lips = box(y, -0.1, -0.058, 0.008) * (1 - soft(x, 0.04, 0.048))
    // the rest of the face front keeps a little glow (nostrils) but no big lit patches
    const front = SKIN.faceFrontDamp * box(y, -0.13, 0.07, 0.01) * (1 - soft(x, 0.05, 0.06))
    out[i] = Math.max(lids, lips, front)
  }
  return out
}

/** Per vertex: pore pattern scale (tighter on the nose and cheeks, larger on the forehead), hand-line and crease weights. */
export function skinDetailData(P: ArrayLike<number>, eye: [number, number, number] | null, hand: (i: number) => number, knuckle: (i: number) => number, o = SKIN.detail): Float32Array {
  const n = P.length / 3, out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    let scale = 1
    if (eye) {
      const x = Math.abs(P[i * 3] - eye[0]), y = P[i * 3 + 1] - eye[1], z = P[i * 3 + 2] - eye[2]
      if (z > -0.04) {
        const tight = Math.max(box(y, -0.07, -0.005, 0.01) * (1 - soft(x, 0.05, 0.065)), 0)
        const wide = box(y, 0.03, 0.1, 0.01) * (1 - soft(x, 0.045, 0.06))
        scale = 1 + (o.poreTight - 1) * tight + (o.poreWide - 1) * wide
      }
    }
    const h = hand(i), k = knuckle(i)
    out[i * 3] = scale
    out[i * 3 + 1] = h * (1 - k)
    out[i * 3 + 2] = Math.min(1, k * 2.5)
  }
  return out
}

/** Work out (once) and attach the skinData attribute to a skinned skin mesh. */
export function skinData(mesh: THREE.SkinnedMesh, eye: [number, number, number] | null): void {
  const g = mesh.geometry
  if (g.getAttribute('skinData')) return
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal')
  if (!pos || !nrm) return
  const n = pos.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i); N[i * 3] = nrm.getX(i); N[i * 3 + 1] = nrm.getY(i); N[i * 3 + 2] = nrm.getZ(i) }
  const raw = thinness(P, N)
  const keep = noGlow(P, eye)
  for (let i = 0; i < n; i++) raw[i] *= 1 - keep[i]
  const thin = smoothValues(P, raw, SKIN.smoothRadius)
  for (let i = 0; i < n; i++) thin[i] *= 1 - keep[i] // smoothing must not leak glow back into lids and lips
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
  const names = mesh.skeleton?.bones.map((b) => b.name) ?? []
  const knuckle = (i: number) => {
    if (!si || !sw) return 0
    let w01 = 0, w02 = 0, hand = 0
    for (let k = 0; k < 4; k++) {
      const nm = names[si.getComponent(i, k)] ?? '', w = sw.getComponent(i, k)
      if (/^(index|middle|ring|pinky)_01_/.test(nm)) w01 += w
      else if (/^(index|middle|ring|pinky)_02_/.test(nm)) w02 += w
      else if (/^hand_/.test(nm)) hand += w
    }
    // only the seam itself: weights split about evenly between the hand and the first joint (or first and second)
    return Math.min(1, (4 * w01 * hand) ** 3 + 0.6 * (4 * w01 * w02) ** 3)
  }
  const oil = oiliness(P, eye, knuckle)
  // micro detail: pore scale, hand lines, knuckle creases
  const hand = (i: number) => {
    if (!si || !sw) return 0
    let h = 0
    for (let k = 0; k < 4; k++) if (/^(hand|thumb|index|middle|ring|pinky|metacarpal)/.test(names[si.getComponent(i, k)] ?? '')) h += sw.getComponent(i, k)
    return Math.min(1, h)
  }
  g.setAttribute('skinDetail', new THREE.BufferAttribute(skinDetailData(P, eye, hand, knuckle), 3))
  // Step 35: where grime settles first on a hand: the knuckles (widened a little) and the fingertips / nail folds
  const kn = new Float32Array(n)
  for (let i = 0; i < n; i++) kn[i] = knuckle(i)
  const knW = smoothValues(P, kn, SKIN.grimeKnuckleRadius)
  const grime = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let tip = 0
    if (si && sw) for (let k = 0; k < 4; k++) if (/^(thumb|index|middle|ring|pinky)_03_/.test(names[si.getComponent(i, k)] ?? '')) tip += sw.getComponent(i, k)
    grime[i] = Math.min(1, Math.max(knW[i] * 2.5, tip * 0.8))
  }
  g.setAttribute('skinGrime', new THREE.BufferAttribute(grime, 1))
  const data = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { data[i * 3] = thin[i]; data[i * 3 + 1] = oil[i]; data[i * 3 + 2] = hand(i) }
  g.setAttribute('skinData', new THREE.BufferAttribute(data, 3))
}

const SHADER_HEAD = /* glsl */ `
varying vec3 vBfSkin;
uniform vec4 bfSkin;       // x wrap scale, y translucency, z oil lobe, w hand wetness (wet.ts)
uniform vec3 bfTransColor;
uniform float bfFuzz;
vec3 bfUnshadowed = vec3( -1.0 );
vec3 bfSkinShadow( float s ) {
#ifdef BF_SKIN_SIMPLE
  return vec3( s );
#else
  return pow( vec3( s ), vec3( ${SKIN.shadowEdge.map((v) => v.toFixed(3)).join(', ')} ) );
#endif
}
`

const D = SKIN.detail
const SHADER_DETAIL = /* glsl */ `
#ifdef BF_SKIN_STUBBLE
varying float vBfStubble;
#endif
#ifdef BF_SKIN_BEARD
varying vec4 vBfBeard;
#endif
#ifdef BF_SKIN_DETAIL
uniform sampler2D bfDetail;
uniform float bfDetailK;
varying vec3 vBfObj;
varying vec3 vBfObjN;
varying vec3 vBfDetail;
// three's perturbNormalArb (bump from screen-space height slopes), here without needing USE_BUMPMAP
vec3 bfPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 vSigmaX = dFdx( surf_pos );
  vec3 vSigmaY = dFdy( surf_pos );
  vec3 R1 = cross( vSigmaY, surf_norm );
  vec3 R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}
#endif
`
const DETAIL_APPLY = /* glsl */ `
#ifdef BF_SKIN_DETAIL
{
  float fade = bfDetailK * ( 1.0 - smoothstep( ${D.fadeNear.toFixed(3)}, ${D.fadeFar.toFixed(3)}, length( vViewPosition ) ) );
  vec3 bw = pow( abs( normalize( vBfObjN ) ), vec3( 4.0 ) );
  bw /= dot( bw, vec3( 1.0 ) );
  vec3 p = vBfObj * ${D.tile.toFixed(1)};
  vec3 q = p * vBfDetail.x;
  float pr = texture2D( bfDetail, q.yz ).r * bw.x + texture2D( bfDetail, q.xz ).r * bw.y + texture2D( bfDetail, q.xy ).r * bw.z;
  vec2 lc = texture2D( bfDetail, p.yz ).gb * bw.x + texture2D( bfDetail, p.xz ).gb * bw.y + texture2D( bfDetail, p.xy ).gb * bw.z;
  float h = fade * ( ( pr - 0.5 ) * ${D.poreDepth.toExponential(3)} + ( lc.x - 0.5 ) * ${D.lineDepth.toExponential(3)} * vBfDetail.y + ( lc.y - 0.5 ) * ${D.creaseDepth.toExponential(3)} * vBfDetail.z );
#ifdef BF_SKIN_STUBBLE
  // stubble: the cut ends of short hairs, a finer, sharper bump than pores where the beard grows
  vec3 qs = p * ${D.stubbleTile.toFixed(2)};
  float st = texture2D( bfDetail, qs.yz ).r * bw.x + texture2D( bfDetail, qs.xz ).r * bw.y + texture2D( bfDetail, qs.xy ).r * bw.z;
  h += fade * vBfStubble * pow( st, 3.0 ) * ${D.stubbleDepth.toExponential(3)};
#endif
  normal = bfPerturb( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ), faceDirection );
}
#endif
`

const GR = SKIN.grime
const hex3 = (c: number) => new THREE.Color(c).toArray().map((v) => v.toFixed(4)).join(', ')
const SHADER_GRIME = /* glsl */ `
#ifdef BF_SKIN_GRIME
uniform vec4 bfGrime;      // x blood, y mud, z soot (0..1, handgrime.ts), w blood dryness
varying vec4 vBfGrime;     // object position, where grime settles first
float bfHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float bfNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( bfHash( i ), bfHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( bfHash( i + vec3( 0, 1, 0 ) ), bfHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( bfHash( i + vec3( 0, 0, 1 ) ), bfHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( bfHash( i + vec3( 0, 1, 1 ) ), bfHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
// how much of a layer at level lv covers this spot: the settle spots first, spreading over the hand as lv rises
float bfCover( float lv, float seed ) {
  vec3 p = vBfGrime.xyz;
  float n = bfNoise( p * ${GR.cell.toFixed(1)} + seed ) * 0.65 + bfNoise( p * ${GR.fine.toFixed(1)} + seed * 3.1 ) * 0.35;
  float s = vBfGrime.w * 0.6 + n * 0.55;
  float t = 1.1 - lv * 0.95;
  return vBfSkin.z * step( 0.001, lv ) * smoothstep( t, t + ${GR.edge.toFixed(3)}, s );
}
float bfGrimeRough = 0.0;
#endif
`
// Step 40: the skin under a beard takes the beard's colour (vec4 skinBeard: linear rgb, amount), broken by a fine
// hash so it reads as packed hair roots rather than paint; the cards over it then only add the loose tips.
const BEARD_APPLY = /* glsl */ `
#ifdef BF_SKIN_BEARD
{
  vec3 qb = floor( vBfObj * vec3( ${D.beardGrain[0]}.0, ${D.beardGrain[1]}.0, ${D.beardGrain[0]}.0 ) );
  float hb = fract( sin( dot( qb, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vBfBeard.rgb * ( 0.6 + 0.6 * hb ), vBfBeard.a * ( ${D.beardCover.toFixed(2)} + ${(1 - D.beardCover).toFixed(2)} * hb ) );
}
#endif
`
const GRIME_APPLY = /* glsl */ `
#ifdef BF_SKIN_GRIME
{
  float cm = bfCover( bfGrime.y, 1.7 ), cs = bfCover( bfGrime.z, 5.3 ), cb = bfCover( bfGrime.x, 9.1 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${hex3(GR.mud)} ), cm * 0.85 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${hex3(GR.soot)} ), cs * 0.8 );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( ${hex3(GR.blood)} ), vec3( ${hex3(GR.bloodDry)} ), bfGrime.w ), cb * 0.9 );
  bfGrimeRough = max( max( cm, cs ), cb * bfGrime.w );
}
#endif
`

const SHADER_RE = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction );
  float dotNL = saturate( nl );
  vec3 irradiance = dotNL * directLight.color;
#ifdef BF_SKIN_SIMPLE
  float ws = ${SKIN.wrapSimple.toFixed(3)} * bfSkin.x;
  vec3 diff = vec3( saturate( ( nl + ws ) / ( 1.0 + ws ) ) );
  reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
#else
  vec3 w = vec3( ${SKIN.wrap.map((v) => v.toFixed(3)).join(', ')} ) * bfSkin.x;
  vec3 diff = saturate( ( vec3( nl ) + w ) / ( 1.0 + w ) );
  float oily = vBfSkin.y;
  PhysicalMaterial oil = material;
  oil.roughness = max( 0.1, material.roughness * ${SKIN.oilRoughness.toFixed(3)} );
  reflectedLight.directSpecular += irradiance * ( BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material ) * ( 1.0 - 0.3 * oily )
    + BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, oil ) * oily * bfSkin.z );
  // light through thin parts, from the light before the shadow (a thin ear shadows its own front)
  vec3 lc = bfUnshadowed.x < 0.0 ? directLight.color : bfUnshadowed;
  vec3 hb = normalize( directLight.direction + geometryNormal * ${SKIN.transDistortion.toFixed(3)} );
  float back = pow( saturate( dot( geometryViewDir, -hb ) ), ${SKIN.transPower.toFixed(1)} );
  reflectedLight.directDiffuse += lc * back * vBfSkin.x * bfSkin.y * bfTransColor * ( 0.35 + material.diffuseColor );
  bfUnshadowed = vec3( -1.0 );
  // peach fuzz: fine hairs catch the light along the silhouette (faces, not hands)
  float fz = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), ${SKIN.fuzzPower.toFixed(2)} ) * saturate( nl + 0.5 ) * ( 1.0 - vBfSkin.z );
  reflectedLight.directDiffuse += directLight.color * fz * bfFuzz * vec3( ${SKIN.fuzzColor.map((v) => v.toFixed(3)).join(', ')} );
#endif
#ifdef USE_SHEEN
  sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
#endif
  reflectedLight.directDiffuse += diff * directLight.color * BRDF_Lambert( material.diffuseColor );
}
`

const SHADOW_LINE = /directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? [^;]*? : 1\.0);/g

/** The fragment / vertex edits (exported for the test). */
export function patchSkinShader(s: { vertexShader: string; fragmentShader: string }, lightsChunk: string): number {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 skinData;\nvarying vec3 vBfSkin;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfSkin = skinData;\n#ifdef BF_SKIN_STUBBLE\nvBfStubble = skinStubble;\n#endif\n#ifdef BF_SKIN_BEARD\nvBfBeard = skinBeard;\n#endif\n#ifdef BF_SKIN_GRIME\nvBfGrime = vec4( position, skinGrime );\n#endif\n#ifdef BF_SKIN_DETAIL\nvBfObj = position;\nvBfObjN = normal;\nvBfDetail = skinDetail;\n#endif')
    .replace('#include <common>', '#include <common>\n#ifdef BF_SKIN_STUBBLE\nattribute float skinStubble;\nvarying float vBfStubble;\n#endif\n#ifdef BF_SKIN_BEARD\nattribute vec4 skinBeard;\nvarying vec4 vBfBeard;\n#endif\n#ifdef BF_SKIN_GRIME\nattribute float skinGrime;\nvarying vec4 vBfGrime;\n#endif\n#ifdef BF_SKIN_DETAIL\nattribute vec3 skinDetail;\nvarying vec3 vBfObj;\nvarying vec3 vBfObjN;\nvarying vec3 vBfDetail;\n#endif')
  let shadows = 0
  const lights = lightsChunk.replace(SHADOW_LINE, (_m, expr: string) => { shadows++; return `bfUnshadowed = directLight.color;\n\t\tdirectLight.color *= bfSkinShadow( ${expr} );` })
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\n' + SHADER_HEAD + SHADER_DETAIL + SHADER_GRIME)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + DETAIL_APPLY)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + BEARD_APPLY + GRIME_APPLY)
    .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SHADER_RE)
    .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.roughness = max( 0.0525, material.roughness * ( 1.0 - ${SKIN.oilRoughnessDrop.toFixed(3)} * vBfSkin.y ) );\nmaterial.roughness = mix( material.roughness, ${SKIN.wetRoughness.toFixed(3)}, bfSkin.w * vBfSkin.z );\n#ifdef BF_SKIN_STUBBLE\nmaterial.roughness = min( 1.0, material.roughness + ${D.stubbleRough.toFixed(3)} * vBfStubble );\n#endif\n#ifdef BF_SKIN_GRIME\nmaterial.roughness = mix( material.roughness, ${GR.roughDry.toFixed(3)}, bfGrimeRough * ( 1.0 - bfSkin.w ) );\n#endif`)
    .replace('#include <lights_fragment_begin>', lights)
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n#ifdef BF_SKIN_DEBUG\ngl_FragColor = vec4( vBfSkin.x, vBfSkin.y, 0.0, 1.0 );\n#endif')
  return shadows
}

let detailTex: THREE.Texture | null = null
/** The shared micro-detail height map (loaded on first use, Medium and up). */
function detailTexture(): THREE.Texture {
  if (!detailTex) {
    detailTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}blight/textures/medium/skin_detail_h.png`)
    detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping
    detailTex.colorSpace = THREE.NoColorSpace
    detailTex.anisotropy = 4
  }
  return detailTex
}
/** Free the micro-detail map (on leaving Blighthold). */
export function disposeSkinDetail(): void { detailTex?.dispose(); detailTex = null }

/** Micro-detail strength per tier (0 = off). */
export const detailStrength = (tier: TierName): number => (tier === 'low' ? 0 : tier === 'medium' ? SKIN.detail.medium : 1)

/** Patch one skin material (once). simple: the phone version; detail: micro-detail strength (0 = none). */
export function skinMaterial(m: THREE.Material, simple: boolean, dead = false, detail = 0, grime = false): void {
  // &nodetail: switch the micro detail off (to compare)
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('nodetail')) detail = 0
  if (m.userData.bfSkin || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
  m.userData.bfSkin = true
  const d = dead ? SKIN.dead : SKIN
  const uni = { bfSkin: { value: new THREE.Vector4(1, d.translucency, d.oil, 0) }, bfTransColor: { value: new THREE.Color(d.transColor) }, bfFuzz: { value: dead ? SKIN.fuzzDead : SKIN.fuzz } }
  m.userData.bfSkinUniforms = uni
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('nofuzz')) uni.bfFuzz.value = 0
  if (grime) {
    Object.assign(uni, { bfGrime: { value: new THREE.Vector4() } })
    ;(m as THREE.MeshStandardMaterial).defines = { ...(m as THREE.MeshStandardMaterial).defines, BF_SKIN_GRIME: '' }
  }
  if (detail > 0) {
    Object.assign(uni, { bfDetail: { value: detailTexture() }, bfDetailK: { value: detail } })
    ;(m as THREE.MeshStandardMaterial).defines = { ...(m as THREE.MeshStandardMaterial).defines, BF_SKIN_DETAIL: '' }
  }
  if (simple) (m as THREE.MeshStandardMaterial).defines = { ...(m as THREE.MeshStandardMaterial).defines, BF_SKIN_SIMPLE: '' }
  // &skindebug: show the per-vertex data (red = thinness, green = oiliness)
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('skindebug')) (m as THREE.MeshStandardMaterial).defines = { ...(m as THREE.MeshStandardMaterial).defines, BF_SKIN_DEBUG: '' }
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r)
    Object.assign(s.uniforms, uni)
    // expand the lights chunk now: High / Ultra's cascaded shadows install their own version of it
    patchSkinShader(s, THREE.ShaderChunk.lights_fragment_begin)
  }
  const key = m.customProgramCacheKey.bind(m)
  m.customProgramCacheKey = () => key() + (simple ? '|bfskin-s' : '|bfskin') + (detail > 0 ? 'd' : '') + (grime ? 'g' : '')
  m.needsUpdate = true
}

/** Phones get the simple version. */
export const simpleSkin = (tier: TierName): boolean => tier === 'low' || tier === 'medium'

/** Give every skin mesh under root its skin data and the skin material. Safe to call again (late LOD meshes). */
export function applySkin(root: THREE.Object3D, tier: TierName, opts: { dead?: boolean; grime?: boolean } = {}): number {
  root.updateMatrixWorld(true)
  let eye: [number, number, number] | null = null
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!eye && m.isSkinnedMesh && /eyes/.test((m.material as THREE.Material).name) && !/_lod|_far/.test(m.name)) {
      m.geometry.computeBoundingBox()
      const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3())
      eye = [c.x, c.y, c.z]
    }
  })
  let n = 0
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    if (!mats.some(isSkin)) return
    skinData(m, /_lod|_far/.test(m.name) ? null : eye)
    for (const x of mats) if (isSkin(x)) { skinMaterial(x, simpleSkin(tier), opts.dead, detailStrength(tier), opts.grime); n++ }
  })
  return n
}
