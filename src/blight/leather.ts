// Step 49: leather. One CC0 scan (Poly Haven brown_leather, neutral grey via tools/blight/fabrics.py; its ORM blue
// channel carries a fine crack network) dyed three ways, plus what makes a leather piece read as made and used:
//   - stitching: a groove a few mm in from every edge with thread dashes raised in it, in the thread's colour
//   - edges: the cut edge burnished (veg-tan darker and glossier, black leather worn through to brown, rawhide
//     paler and see-through-looking where it is thin)
//   - worn shine: rubbed patches (and the edges) lower roughness, polished where hands and straps rub
//   - cracks: only across a bend line, where the leather flexes
// Pieces carry their own size in metres in a `bfPiece` attribute (u, v in m across the piece) so the details are
// at real scale whatever the UVs; `leatherPiece()` adds it. Belts, straps, scabbards, quivers, pouches and gloves
// use leatherMaterial() as they are made (the layered kit, Step 52); boots on the forge outfits get the grain and
// polish from clothshade.ts.
import * as THREE from 'three'
import type { Tracker } from './memory.ts'
import { TextureSets, texTierFor } from './textures.ts'

// ---- Tim: tune here ----
export const LEATHERS = {
  veg_tan: { tint: 0x7a4a26, rough: 0.62, polish: 0.5, edge: { color: 0x2e1a0c, mix: 0.55, rough: 0.35 }, thread: 0xd9cdb0, crack: 0.7, label: 'Vegetable-tanned leather' },
  rawhide: { tint: 0xcbb488, rough: 0.5, polish: 0.7, edge: { color: 0xf2dfae, mix: 0.45, rough: 0.4 }, thread: 0x9c7a4c, crack: 0.35, label: 'Rawhide' },
  black_worn: { tint: 0x1e1a17, rough: 0.48, polish: 0.55, edge: { color: 0x5a3a22, mix: 0.6, rough: 0.4 }, thread: 0x2a2520, crack: 1.0, label: 'Worn black leather' },
} as const
export type LeatherName = keyof typeof LEATHERS
export const LEATHER_NAMES = Object.keys(LEATHERS) as LeatherName[]
export const LEATHER = {
  tile: 0.4,            // m across one repeat of the grain scan
  stitchInset: 0.006,   // m from the edge to the stitch line
  stitchLen: 0.0042,    // m per stitch (about 6 per inch, hand sewn)
  stitchDuty: 0.62,     // share of each stitch the thread covers (the rest is the awl hole)
  threadWidth: 0.0011,  // m
  grooveWidth: 0.0016,  // m, the creased line the stitches sit in
  threadHeight: 0.00035, grooveDepth: 0.0003, crackDepth: 0.00025, // m
  edgeWidth: 0.0035,    // m of burnished edge
  rubScale: 9,          // rub patches per metre
  bendWidth: 0.025,     // m half-width of the cracked band round a bend line
}
// -------------------------

/** Give a geometry its piece coordinates in metres (from its 0..1 UVs and the piece's size). */
export function leatherPiece(geo: THREE.BufferGeometry, w: number, h: number): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv')
  const a = new Float32Array(uv.count * 2)
  for (let i = 0; i < uv.count; i++) { a[i * 2] = uv.getX(i) * w; a[i * 2 + 1] = uv.getY(i) * h }
  geo.setAttribute('bfPiece', new THREE.BufferAttribute(a, 2))
  return geo
}

/** Stitch mask at a point of a piece (m): 1 on thread, for tests and the shader's maths. */
export function stitchAt(x: number, y: number, w: number, h: number, L = LEATHER): { groove: number; thread: number } {
  const ex = Math.min(x, w - x), ey = Math.min(y, h - y)
  const e = Math.min(ex, ey), along = ex < ey ? y : x
  const d = Math.abs(e - L.stitchInset)
  const groove = Math.max(0, 1 - d / (L.grooveWidth / 2))
  const on = ((along / L.stitchLen) % 1 + 1) % 1 < L.stitchDuty
  return { groove, thread: on && d < L.threadWidth / 2 ? 1 : 0 }
}

const hex3 = (c: number) => new THREE.Color(c).toArray().map((v) => v.toFixed(4)).join(', ')

function glsl(name: LeatherName): { vert: string; pars: string; color: string; rough: string; normal: string } {
  const f = LEATHERS[name], L = LEATHER
  return {
    vert: `attribute vec2 bfPiece;\nvarying vec2 vBfPiece;`,
    pars: /* glsl */ `
varying vec2 vBfPiece;
uniform vec3 bfLeather; // piece width, height (m), bend line v (m, < 0 = none)
float bfLHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float bfLNoise( vec2 x ) { vec2 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( bfLHash( i ), bfLHash( i + vec2( 1, 0 ) ), f.x ), mix( bfLHash( i + vec2( 0, 1 ) ), bfLHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float bfLEdge, bfLGroove, bfLThread, bfLRub, bfLCrack;
void bfLeatherMasks( float crackTex ) {
  vec2 p = vBfPiece, s = bfLeather.xy;
  float ex = min( p.x, s.x - p.x ), ey = min( p.y, s.y - p.y );
  float e = min( ex, ey ), along = ex < ey ? p.y : p.x;
  float d = abs( e - ${L.stitchInset.toFixed(4)} );
  bfLGroove = 1.0 - smoothstep( 0.0, ${(L.grooveWidth / 2).toFixed(5)}, d );
  float on = step( fract( along / ${L.stitchLen.toFixed(5)} ), ${L.stitchDuty.toFixed(2)} );
  bfLThread = on * ( 1.0 - smoothstep( ${(L.threadWidth * 0.3).toFixed(5)}, ${(L.threadWidth / 2).toFixed(5)}, d ) );
  bfLEdge = 1.0 - smoothstep( 0.0, ${L.edgeWidth.toFixed(4)}, e );
  bfLRub = max( smoothstep( 0.55, 0.85, bfLNoise( p * ${L.rubScale.toFixed(1)} ) * 0.7 + bfLNoise( p * ${(L.rubScale * 3.1).toFixed(1)} ) * 0.3 ), bfLEdge * 0.8 );
  float bend = bfLeather.z < 0.0 ? 0.0 : exp( - pow( ( p.y - bfLeather.z ) / ${L.bendWidth.toFixed(3)}, 2.0 ) );
  bfLCrack = smoothstep( 0.25, 0.7, crackTex ) * bend * ${f.crack.toFixed(2)};
}
vec3 bfLPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 vSigmaX = dFdx( surf_pos ), vSigmaY = dFdy( surf_pos );
  vec3 R1 = cross( vSigmaY, surf_norm ), R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}
`,
    color: /* glsl */ `
bfLeatherMasks( texture2D( roughnessMap, vRoughnessMapUv ).b );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${hex3(f.edge.color)} ), bfLEdge * ${f.edge.mix.toFixed(2)} );
diffuseColor.rgb *= 1.0 - 0.35 * bfLGroove - 0.5 * bfLCrack;
diffuseColor.rgb *= 1.0 + 0.12 * bfLRub;
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${hex3(f.thread)} ), bfLThread );
`,
    rough: /* glsl */ `
roughnessFactor *= mix( 1.0, ${f.polish.toFixed(2)}, bfLRub );
roughnessFactor = mix( roughnessFactor, ${f.edge.rough.toFixed(2)}, bfLEdge * 0.7 );
roughnessFactor = mix( roughnessFactor, 0.85, max( bfLThread, bfLCrack ) );
`,
    normal: /* glsl */ `
{
  float h = bfLThread * ${L.threadHeight.toExponential(2)} - bfLGroove * ${L.grooveDepth.toExponential(2)} - bfLCrack * ${L.crackDepth.toExponential(2)} - bfLEdge * 0.0004;
  normal = bfLPerturb( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ), faceDirection );
}
`,
  }
}

/** A leather material for a piece `w` x `h` metres (geometry made with leatherPiece). `bend` = the v (m) of a
 *  bend line where it cracks, or null. */
export async function leatherMaterial(t: Tracker, sets: TextureSets, name: LeatherName, tier: string, w: number, h: number, bend: number | null = null): Promise<THREE.MeshStandardMaterial> {
  const f = LEATHERS[name]
  const m = await sets.load('fab_leather', texTierFor(tier))
  const rx = w / LEATHER.tile, ry = h / LEATHER.tile
  const clone = (tex: THREE.Texture) => { const c = tex.clone(); c.repeat.set(rx, ry); return t.track(c) }
  const orm = clone(m.orm)
  const mat = t.track(new THREE.MeshStandardMaterial({
    name: `leather_${name}`, color: new THREE.Color(f.tint).multiplyScalar(2), map: clone(m.col), normalMap: clone(m.nrm),
    roughnessMap: orm, aoMap: orm, roughness: f.rough, metalness: 0, side: THREE.DoubleSide,
  }))
  mat.userData.leather = name
  const g = glsl(name)
  const uni = { bfLeather: { value: new THREE.Vector3(w, h, bend ?? -1) } }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + g.vert)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfPiece = bfPiece;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + g.pars)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + g.color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + g.rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + g.normal)
  }
  mat.customProgramCacheKey = () => '|bfleather-' + name
  return mat
}
