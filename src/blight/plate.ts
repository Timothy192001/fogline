// Step 51: plate and steel. Sets `plate` (forged steel: faint hammer marks, uneven polish, where rust starts first)
// and `rust` (orange bloom to dark scale, pits, lifted flakes), both made by tools/blight/plate.py. One shader:
//   - hammer marks and polish from the plate set
//   - file marks along the piece's edges (fine striations, bare bright steel, less rust)
//   - rust in three stages from one amount (0 clean .. 1 ruined): a light orange bloom in the dents first, then deep
//     pitting (the rust normal, darker, not metal), then flaking (raised flakes) at the heaviest
// Pieces carry piece coordinates in metres (`bfPiece`, leather.ts leatherPiece) or, on skinned kit, project on the
// bind pose like mail. Rivets are domed heads (rivetGeometry); straps use leather.ts.
import * as THREE from 'three'
import type { Tracker } from './memory.ts'
import type { TierName } from './tiers.ts'
import { TextureSets, texTierFor } from './textures.ts'

// ---- Tim: tune here ----
export const PLATE = {
  tile: 0.3,                 // m per repeat (tools/blight/plate.py TILE)
  tint: 0xd8dade,            // steel colour (the plate col map is ~0.62 grey)
  /** Rust amount per wearer: the Watch keep theirs oiled, the Dead Knight's has lain out for a winter. */
  rust: { clean: 0, watch: 0.16, worn: 0.4, dead_knight: 0.85 } as Record<string, number>,
  /** Stage thresholds on the amount: pitting from .. to, flaking from .. to. */
  pitting: [0.3, 0.6] as [number, number],
  flaking: [0.6, 0.9] as [number, number],
  spread: 0.12,              // how soft the edge of a rust patch is
  bloomMix: 0.55,            // how much a light bloom covers the steel colour
  file: { width: 0.007, freq: 2600, rough: 0.16, bright: 1.12 }, // file marks: m from the edge, striations per m
  normal: 0.7,
  rustNormal: 2.2,
  rivet: { radius: 0.0045, height: 0.0028 }, // m, domed rivet head
}
// -------------------------

/** Rust coverage (0..1) at a point whose rust field (plate ORM blue) is `field`, for an amount: the shader's maths. */
export function rustCover(field: number, amount: number, spread = PLATE.spread): number {
  const t = Math.min(1, Math.max(0, (amount - field * (1 - spread) + spread / 2) / spread))
  return amount <= 0 ? 0 : t * t * (3 - 2 * t)
}
/** Stage weights for an amount: bloom is wherever rust is, pitting and flaking come in with more. */
export function rustStages(amount: number): { pitting: number; flaking: number } {
  const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  return { pitting: ss(PLATE.pitting[0], PLATE.pitting[1], amount), flaking: ss(PLATE.flaking[0], PLATE.flaking[1], amount) }
}

const PARS = /* glsl */ `
uniform sampler2D bfPlCol, bfPlNrm, bfPlOrm, bfRuCol, bfRuNrm, bfRuOrm;
uniform vec4 bfSteel; // 1/tile, rust amount, piece w, piece h (0 = no edges)
#ifdef BF_STEEL_PIECE
varying vec2 vBfPiece;
#else
varying vec3 vBfStP;
varying vec3 vBfStN;
#endif
vec2 bfStUv;
vec4 bfPo, bfRo;
float bfRc, bfPit, bfFlk, bfFile;
mat3 bfStTbn( vec3 N, vec3 p, vec2 uv ) {
  vec3 dp1 = dFdx( p ), dp2 = dFdy( p );
  vec2 duv1 = dFdx( uv ), duv2 = dFdy( uv );
  vec3 dp2perp = cross( dp2, N ), dp1perp = cross( N, dp1 );
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt( max( dot( T, T ), dot( B, B ) ) + 1e-12 );
  return mat3( T * invmax, B * invmax, N );
}
`
const COLOR = /* glsl */ `
{
#ifdef BF_STEEL_PIECE
  vec2 p = vBfPiece;
#else
  vec3 a = abs( normalize( vBfStN ) );
  vec2 p = a.x > a.y && a.x > a.z ? vBfStP.zy : ( a.z > a.y ? vBfStP.xy : vBfStP.xz );
#endif
  bfStUv = p * bfSteel.x;
  bfPo = texture2D( bfPlOrm, bfStUv );
  bfRo = texture2D( bfRuOrm, bfStUv * 1.7 );
  // file marks: bare filed steel in a band along the edges, fine striations along the edge
  bfFile = 0.0;
#ifdef BF_STEEL_PIECE
  if ( bfSteel.z > 0.0 ) {
    float ex = min( p.x, bfSteel.z - p.x ), ey = min( p.y, bfSteel.w - p.y );
    float e = min( ex, ey ), along = ex < ey ? p.y : p.x;
    float band = 1.0 - smoothstep( ${(PLATE.file.width * 0.5).toFixed(4)}, ${PLATE.file.width.toFixed(4)}, e );
    float stri = 0.5 + 0.5 * sin( ( along * 0.93 + e * 0.37 ) * ${PLATE.file.freq.toFixed(1)} + sin( along * 310.0 ) * 2.0 );
    bfFile = band * ( 0.6 + 0.4 * stri );
  }
#endif
  float amt = bfSteel.y;
  float t = clamp( ( amt - bfPo.b * ${(1 - PLATE.spread).toFixed(3)} + ${(PLATE.spread / 2).toFixed(3)} ) / ${PLATE.spread.toFixed(3)}, 0.0, 1.0 );
  bfRc = amt <= 0.0 ? 0.0 : t * t * ( 3.0 - 2.0 * t );
  bfRc *= 1.0 - 0.8 * bfFile;
  bfPit = smoothstep( ${PLATE.pitting[0].toFixed(2)}, ${PLATE.pitting[1].toFixed(2)}, amt ) * bfRc;
  bfFlk = smoothstep( ${PLATE.flaking[0].toFixed(2)}, ${PLATE.flaking[1].toFixed(2)}, amt ) * bfRo.b * bfRc;
  vec3 steel = texture2D( bfPlCol, bfStUv ).rgb * 1.6 * mix( 1.0, ${PLATE.file.bright.toFixed(2)}, bfFile );
  vec3 rc = texture2D( bfRuCol, bfStUv * 1.7 ).rgb;
  vec3 bloom = mix( steel, rc * 0.8, ${PLATE.bloomMix.toFixed(2)} );
  // heavy rust: dark brown scale, crusted, the bright orange only in fresh bloom
  vec3 deep = mix( rc * 0.55, vec3( 0.045, 0.022, 0.012 ), 0.45 * bfPit * ( 1.0 - bfRo.r * 0.6 ) );
  diffuseColor.rgb *= mix( mix( steel, bloom, bfRc ), deep, max( bfPit, bfFlk ) );
  // the pits themselves: dark holes eaten into the steel
  diffuseColor.rgb *= mix( 1.0, bfRo.r * bfRo.r * bfRo.r, bfPit );
  diffuseColor.rgb *= mix( 1.0, bfPo.r, 0.5 );
}
`
const ROUGH = /* glsl */ `
roughnessFactor = mix( bfPo.g, bfRo.g, max( bfRc * 0.7, max( bfPit, bfFlk ) ) );
roughnessFactor = mix( roughnessFactor, ${PLATE.file.rough.toFixed(2)}, bfFile * 0.8 );
`
const METAL = /* glsl */ `
metalnessFactor = mix( 1.0, 0.05, max( bfRc * 0.35, max( bfPit, bfFlk ) ) );
`
const NORMAL = /* glsl */ `
{
  vec3 pn = texture2D( bfPlNrm, bfStUv ).xyz * 2.0 - 1.0;
  vec3 rn = texture2D( bfRuNrm, bfStUv * 1.7 ).xyz * 2.0 - 1.0;
  pn.xy *= ${PLATE.normal.toFixed(2)} * ( 1.0 - bfFile * 0.6 );
  rn.xy *= ${PLATE.rustNormal.toFixed(2)};
  vec3 tn = normalize( mix( pn, rn, max( bfPit, bfFlk ) ) );
  // file striations: a faint ridge pattern across the band
  tn.x += bfFile * 0.12 * sin( dot( bfStUv, vec2( 1.0, 0.4 ) ) * 900.0 );
  normal = normalize( bfStTbn( normal, - vViewPosition, bfStUv ) * normalize( tn ) );
}
`

/** A steel material. mode 'piece' needs `bfPiece` (m) and the piece size (for file marks along its edges); 'bind'
 *  projects on the bind pose (skinned kit). rust = amount 0..1 or a PLATE.rust preset name. */
export async function steelMaterial(t: Tracker, sets: TextureSets, tier: TierName, rust: number | string = 'watch', mode: 'piece' | 'bind' = 'piece', size: [number, number] = [0, 0]): Promise<THREE.MeshStandardMaterial> {
  const tt = texTierFor(tier)
  const [pl, ru] = await Promise.all([sets.load('plate', tt), sets.load('rust', tt)])
  const amount = typeof rust === 'number' ? rust : (PLATE.rust[rust] ?? 0)
  const mat = t.track(new THREE.MeshStandardMaterial({ name: 'steel', color: PLATE.tint, roughness: 1, metalness: 1 }))
  const uni = {
    bfPlCol: { value: pl.col }, bfPlNrm: { value: pl.nrm }, bfPlOrm: { value: pl.orm },
    bfRuCol: { value: ru.col }, bfRuNrm: { value: ru.nrm }, bfRuOrm: { value: ru.orm },
    bfSteel: { value: new THREE.Vector4(1 / PLATE.tile, amount, size[0], size[1]) },
  }
  mat.userData.steel = amount
  mat.userData.bfSteelUniforms = uni
  if (mode === 'piece') mat.defines = { ...mat.defines, BF_STEEL_PIECE: '' }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + (mode === 'piece' ? 'attribute vec2 bfPiece;\nvarying vec2 vBfPiece;' : 'varying vec3 vBfStP;\nvarying vec3 vBfStN;'))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (mode === 'piece' ? 'vBfPiece = bfPiece;' : 'vBfStP = position;\nvBfStN = normal;'))
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + ROUGH)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + METAL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NORMAL)
  }
  mat.customProgramCacheKey = () => '|bfsteel-' + mode
  return mat
}

/** A domed rivet head (lies on +z), `bfPiece` included so it can share a steel material. */
export function rivetGeometry(r = PLATE.rivet.radius, h = PLATE.rivet.height): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  g.rotateX(Math.PI / 2)
  g.scale(1, 1, h / r)
  const n = g.getAttribute('position').count
  g.setAttribute('bfPiece', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.05), 2))
  return g
}

/** A breastplate shell (piece coordinates in m, UVs 0..1): width x height, with a centre ridge, a bulge, narrower
 *  at the arm holes and a slight outward flare at the waist. Lies in xy, bulging toward +z. */
export function breastplateGeometry(w = 0.38, h = 0.46, seg = 64): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], piece: number[] = [], idx: number[] = []
  for (let j = 0; j <= seg; j++) {
    const v = j / seg, y = (v - 0.5) * h
    // narrower near the top (arm holes), widest across the chest, a little in at the waist
    const half = (w / 2) * (0.78 + 0.22 * Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.5) - 0.06 * Math.max(0, 0.25 - v) * 4)
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, x = (u - 0.5) * 2 * half
      const bulge = 0.11 * Math.pow(Math.cos((x / (w / 2)) * Math.PI / 2), 0.8) * (0.55 + 0.45 * Math.sin(v * Math.PI))
      const ridge = 0.01 * Math.exp(-Math.pow(x / 0.025, 2)) * (0.3 + 0.7 * v)
      const flare = 0.025 * Math.pow(Math.max(0, 0.15 - v) / 0.15, 2)
      pos.push(x, y, bulge + ridge + flare)
      uv.push(u, v)
      piece.push(u * w, v * h)
    }
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('bfPiece', new THREE.Float32BufferAttribute(piece, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
