// Step 50: mail (riveted, European 4-in-1) drawn with textures, not ring geometry. tools/blight/mail.py makes the
// set `mail` (colour with rust in the crevices, ring normals, ORM with the ring coverage in blue); this shader:
//   - cuts the gaps (alpha from the coverage, sharpened by its screen-space width so rings stay crisp up close;
//     with MSAA it becomes coverage, see post.ts cutout) so the cloth under the mail shows through
//   - lays the rings at real scale (about 9 mm) without stretching: by piece coordinates in metres (`bfPiece`, flat
//     pieces and the bench) or, on skinned kit, projected on the bind pose from the side the surface faces
//   - polishes the ring tops (low roughness), leaves the rusty crevices rough and not metallic
//   - fades to a solid steel surface (the texture's own average) between fadeNear and fadeFar so nothing shimmers
//     where the rings are smaller than a pixel
import * as THREE from 'three'
import type { Tracker } from './memory.ts'
import type { TierName } from './tiers.ts'
import { TextureSets, texTierFor } from './textures.ts'
import { cutout, liveAa, type AaMode } from './post.ts'

// ---- Tim: tune here ----
export const MAIL = {
  tile: [0.05256, 0.05472] as [number, number], // m one texture repeat covers (written by mail.py: tile.txt)
  ring: 0.009,                // m, ring outer diameter (mail.py D)
  /** Where the rings give way to a solid steel look (m), per tier: phones sooner. */
  fade: { low: [1.0, 3.0], medium: [1.5, 5.0], high: [2.5, 7.0], ultra: [3.0, 8.0] } as Record<TierName, [number, number]>,
  normal: 1.0,                // ring normal strength
  coverFar: 1.0,              // alpha far away (solid)
  rustMetal: 0.15,            // metalness left in the rust
  tint: 0xffffff,
}
// -------------------------

/** Rings per metre each way (for tests and placement). */
export const ringsPerMetre = (): number => 1 / MAIL.ring

const GLSL_PARS = /* glsl */ `
uniform sampler2D bfMailCol;
uniform sampler2D bfMailNrm;
uniform sampler2D bfMailOrm;
uniform vec4 bfMail; // 1/tile u, 1/tile v, fade near, fade far
#ifdef BF_MAIL_PIECE
varying vec2 vBfPiece;
#else
varying vec3 vBfMailP;
varying vec3 vBfMailN;
#endif
vec2 bfMailUv() {
#ifdef BF_MAIL_PIECE
  return vBfPiece * bfMail.xy;
#else
  // project from the side the surface faces (no blending: blended alpha masks ghost)
  vec3 a = abs( normalize( vBfMailN ) );
  vec2 p = a.x > a.y && a.x > a.z ? vBfMailP.zy : ( a.z > a.y ? vBfMailP.xy : vBfMailP.xz );
  return p * bfMail.xy;
#endif
}
// cotangent frame from screen derivatives (no tangents on the kit meshes)
mat3 bfMailTbn( vec3 N, vec3 p, vec2 uv ) {
  vec3 dp1 = dFdx( p ), dp2 = dFdy( p );
  vec2 duv1 = dFdx( uv ), duv2 = dFdy( uv );
  vec3 dp2perp = cross( dp2, N ), dp1perp = cross( N, dp1 );
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt( max( dot( T, T ), dot( B, B ) ) + 1e-12 );
  return mat3( T * invmax, B * invmax, N );
}
vec2 bfMailUV_;
vec4 bfMailOrm_;
float bfMailFar_;
`

const GLSL_COLOR = /* glsl */ `
bfMailUV_ = bfMailUv();
bfMailFar_ = smoothstep( bfMail.z, bfMail.w, length( vViewPosition ) );
bfMailOrm_ = texture2D( bfMailOrm, bfMailUV_ );
vec4 bfMc = texture2D( bfMailCol, bfMailUV_ );
diffuseColor.rgb *= bfMc.rgb * mix( 1.0, bfMailOrm_.r, 0.5 );
{
  // coverage, sharpened to its own screen width up close (crisp rings), solid far away
  float c = bfMailOrm_.b;
  float w = max( fwidth( c ), 1e-4 );
  float sharp = clamp( ( c - 0.5 ) / w + 0.5, 0.0, 1.0 );
  diffuseColor.a *= mix( sharp, ${MAIL.coverFar.toFixed(2)}, bfMailFar_ );
}
`
const GLSL_ROUGH = /* glsl */ `
roughnessFactor = bfMailOrm_.g;
`
const GLSL_METAL = /* glsl */ `
{
  vec4 c = texture2D( bfMailCol, bfMailUV_ );
  float rust = clamp( ( c.r - c.b ) * 5.0, 0.0, 1.0 );
  metalnessFactor = mix( 1.0, ${MAIL.rustMetal.toFixed(2)}, rust );
}
`
const GLSL_NORMAL = /* glsl */ `
{
  vec3 tn = texture2D( bfMailNrm, bfMailUV_ ).xyz * 2.0 - 1.0;
  tn.xy *= ${MAIL.normal.toFixed(2)} * ( 1.0 - bfMailFar_ );
  normal = normalize( bfMailTbn( normal, - vViewPosition, bfMailUV_ ) * tn );
}
`

/** A mail material. mode 'piece': the geometry has `bfPiece` (m, leather.ts leatherPiece); 'bind': skinned kit,
 *  projected on the bind pose. */
export async function mailMaterial(t: Tracker, sets: TextureSets, tier: TierName, mode: 'piece' | 'bind' = 'bind', aa: AaMode = liveAa): Promise<THREE.MeshStandardMaterial> {
  const m = await sets.load('mail', texTierFor(tier))
  const mat = t.track(new THREE.MeshStandardMaterial({ name: 'mail', color: MAIL.tint, roughness: 1, metalness: 1, side: THREE.DoubleSide }))
  const [near, far] = MAIL.fade[tier] ?? MAIL.fade.medium
  const uni = {
    bfMailCol: { value: m.col }, bfMailNrm: { value: m.nrm }, bfMailOrm: { value: m.orm },
    bfMail: { value: new THREE.Vector4(1 / MAIL.tile[0], 1 / MAIL.tile[1], near, far) },
  }
  mat.userData.mail = true
  mat.userData.bfMailUniforms = uni
  if (mode === 'piece') mat.defines = { ...mat.defines, BF_MAIL_PIECE: '' }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + (mode === 'piece' ? 'attribute vec2 bfPiece;\nvarying vec2 vBfPiece;' : 'varying vec3 vBfMailP;\nvarying vec3 vBfMailN;'))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (mode === 'piece' ? 'vBfPiece = bfPiece;' : 'vBfMailP = position;\nvBfMailN = normal;'))
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + GLSL_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + GLSL_ROUGH)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + GLSL_METAL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + GLSL_NORMAL)
  }
  mat.customProgramCacheKey = () => '|bfmail-' + mode
  cutout(mat, aa)
  return mat
}
