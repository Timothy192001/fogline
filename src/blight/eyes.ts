// Layered eyes (Step 36). The forge's eyes are a coarse ball with a painted iris; Blighthold rebuilds each one at
// load into three layers that move with it (same skin weights):
//   eyeball  rings round the line of sight: sclera (warm edge, fine veins, red inner corner, the upper lid's soft
//            shadow), an iris seen through the cornea (parallax: it sits behind the clear dome and shifts with the
//            view), a dark limbal ring, and a pupil that shrinks in firelight and opens in the dark;
//   cornea   a clear dome over the iris drawn additively: only its reflection shows, a sharp highlight;
//   tear     a thin wet line along the lower lid (found from the lower lashes' roots).
// The dead: milky clouded iris and cornea, burst vessels, a fixed half-open pupil, a darker lid shadow.
// Low keeps the forge eyes. Pure maths at the top is node-tested (eyes.test.ts).
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'

// ---- tuning ----
export const EYE = {
  /** Eyeball rings (from the front pole back) and segments round, per tier; how far back it goes (rad from front). */
  mesh: { medium: [9, 18], high: [14, 28], ultra: [20, 40] } as Record<Exclude<TierName, 'low'>, [number, number]>,
  back: 1.75,
  /** Cornea rings, how far it reaches (x the iris angle) and how far it bulges at the apex (share of the radius). */
  corneaRings: { medium: 4, high: 6, ultra: 9 } as Record<Exclude<TierName, 'low'>, number>,
  corneaReach: 1.15, corneaBulge: 0.07, corneaRough: 0.03, corneaRoughDead: 0.32,
  /** Iris radius (as sin of its angle from the line of sight), its depth under the cornea (share of the radius),
   *  the painted pupil in the forge texture (skipped: our own pupil is drawn), cornea refraction. */
  iris: 0.5, irisDepth: 0.16, paintedPupil: 0.42, refract: 1.376,
  /** Pupil: share of the iris radius in bright light (>= brightLux) and in the dark (<= darkLux); seconds to adapt. */
  pupilBright: 0.27, pupilDark: 0.58, brightLux: 150, darkLux: 0.05, pupilSeconds: 1.2, pupilDead: 0.45,
  /** Sclera colour, the warm edge, vein amount (alive / dead), inner corner redness. */
  sclera: 0xd8cec2, veins: 0.35, veinsDead: 1, corner: 0.45,
  /** Upper lid shadow: how dark right under the lid (alive / dead) and how far down it fades (share of the radius). */
  lidShadow: 0.42, lidShadowDead: 0.22, lidFade: 0.38,
  /** Lids where the lashes don't tell (eye-local y). */
  upperLid: 0.45, lowerLid: -0.42,
  /** Tear line: width (share of the radius), how far off the ball, roughness. */
  tearWidth: 0.07, tearLift: 0.006, tearRough: 0.04, tearUp: -0.1, tearColor: 0xd9a49a, tearOpacity: 0.55,
  /** The dead: how milky the iris goes, its colour. */
  milky: 0.68, milkColor: 0xa9a69a, roughBall: 0.32,
}
// ----------------

/** Pupil size (share of the iris radius) for the light falling on the face (lux): log scale between dark and bright. */
export function pupilFor(lux: number, o = EYE): number {
  const k = (Math.log10(Math.max(1e-4, lux)) - Math.log10(o.darkLux)) / (Math.log10(o.brightLux) - Math.log10(o.darkLux))
  const t = Math.min(1, Math.max(0, k))
  return o.pupilDark + (o.pupilBright - o.pupilDark) * t
}

/** A pupil that eases toward its size. */
export class Pupil {
  value = EYE.pupilDark
  update(dt: number, lux: number): number {
    const want = pupilFor(lux)
    this.value += (want - this.value) * Math.min(1, dt / EYE.pupilSeconds)
    return this.value
  }
}

export interface EyeBall { centre: [number, number, number]; radius: number; side: 1 | -1; verts: number[] }

/** The two eyes in the forge eye mesh (bind pose, x across, y up, z forward): split by x, centre, radius; `side` is
 *  the sign of x toward the nose. */
export function splitEyes(P: ArrayLike<number>): EyeBall[] {
  const n = P.length / 3
  let mx = 0
  for (let i = 0; i < n; i++) mx += P[i * 3]
  mx /= n
  const eyes: EyeBall[] = []
  for (const s of [-1, 1] as const) {
    const verts: number[] = []
    for (let i = 0; i < n; i++) if ((P[i * 3] - mx) * s > 0) verts.push(i)
    if (!verts.length) continue
    // a sphere fitted to the points (the forge eye may be only the front of a ball, so not its box centre)
    const { centre: c, radius } = fitSphere(verts.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]] as [number, number, number]))
    eyes.push({ centre: c, radius, side: (mx - c[0] > 0 ? 1 : -1), verts })
  }
  return eyes
}

/** Least-squares sphere through points: |p|^2 = 2 p.c + k, k = r^2 - |c|^2. */
export function fitSphere(pts: [number, number, number][]): { centre: [number, number, number]; radius: number } {
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0])
  for (const p of pts) {
    const row = [2 * p[0], 2 * p[1], 2 * p[2], 1], rhs = p[0] ** 2 + p[1] ** 2 + p[2] ** 2
    for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += row[a] * row[b]; A[a][4] += row[a] * rhs }
  }
  for (let c = 0; c < 4; c++) {
    let p = c
    for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    ;[A[c], A[p]] = [A[p], A[c]]
    if (Math.abs(A[c][c]) < 1e-18) break
    for (let r = 0; r < 4; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 5; k++) A[r][k] -= f * A[c][k] }
  }
  const x = A.map((row, i) => row[4] / row[i])
  const centre: [number, number, number] = [x[0], x[1], x[2]]
  const r2 = x[3] + x[0] ** 2 + x[1] ** 2 + x[2] ** 2
  if (!(r2 > 0)) return { centre, radius: 0 }
  return { centre, radius: Math.sqrt(r2) }
}

/** Eye-local unit direction of a point (x toward the nose, y up, z forward). */
export function eyeLocal(e: EyeBall, x: number, y: number, z: number): [number, number, number] {
  const dx = (x - e.centre[0]) * e.side, dy = y - e.centre[1], dz = z - e.centre[2]
  const l = Math.hypot(dx, dy, dz) || 1
  return [dx / l, dy / l, dz / l]
}

/** Least-squares affine map from eye-local (x, y) to texture uv over the front of the ball: [cu, cv, a, b, c, d] with
 *  uv = (cu + a x + b y, cv + c x + d y). */
export function fitUv(local: [number, number, number][], uv: [number, number][], minZ = 0.35): number[] {
  // normal equations for [1, x, y] -> u and -> v
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0]
  let used = 0
  local.forEach((p, i) => {
    if (p[2] < minZ) return
    const r = [1, p[0], p[1]]
    for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) A[a][b] += r[a] * r[b]; bu[a] += r[a] * uv[i][0]; bv[a] += r[a] * uv[i][1] }
    used++
  })
  if (used < 3) return [0.5, 0.5, 0.25, 0, 0, -0.25]
  const solve = (b: number[]) => {
    const m = A.map((row, i) => [...row, b[i]])
    for (let c = 0; c < 3; c++) {
      let p = c
      for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r
      ;[m[c], m[p]] = [m[p], m[c]]
      if (Math.abs(m[c][c]) < 1e-12) return [0, 0, 0]
      for (let r = 0; r < 3; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k] }
    }
    return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]]
  }
  const u = solve(bu), v = solve(bv)
  return [u[0], v[0], u[1], u[2], v[1], v[2]]
}

/** The lid edges from lash roots near one eye: upper mean y and a lower lid line (y at x from -0.8 to 0.8, `bins`
 *  values). Lash points are in the eye mesh's space. Falls back to EYE.upperLid / lowerLid. */
export function lidLines(e: EyeBall, lash: ArrayLike<number>, bins = 9, o = EYE): { upper: number; lower: number[] } {
  const up = new Array<number>(bins).fill(NaN), low = new Array<number>(bins).fill(NaN)
  const bestU = new Array<number>(bins).fill(Infinity), bestL = new Array<number>(bins).fill(Infinity)
  for (let i = 0; i < lash.length / 3; i++) {
    const x = lash[i * 3], y = lash[i * 3 + 1], z = lash[i * 3 + 2]
    const d = Math.hypot(x - e.centre[0], y - e.centre[1], z - e.centre[2])
    if (d < e.radius * 0.9 || d > e.radius * 1.7) continue
    const p = eyeLocal(e, x, y, z)
    if (p[2] < 0.2 || Math.abs(p[0]) > 0.85) continue
    const b = Math.min(bins - 1, Math.max(0, Math.round(((p[0] + 0.8) / 1.6) * (bins - 1))))
    if (p[1] > 0 && d < bestU[b]) { bestU[b] = d; up[b] = p[1] }
    if (p[1] < 0 && d < bestL[b]) { bestL[b] = d; low[b] = p[1] }
  }
  const ups = up.filter((v) => !Number.isNaN(v))
  const upper = ups.length >= 3 ? ups.reduce((a, v) => a + v, 0) / ups.length : o.upperLid
  const known = low.filter((v) => !Number.isNaN(v)).length
  const lower = known >= 3 ? fill(low) : new Array<number>(bins).fill(o.lowerLid)
  return { upper, lower }
}

/** Fill NaN gaps in a line by the nearest known values (linear between). */
function fill(a: number[]): number[] {
  const out = a.slice()
  const idx = a.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter((i) => i >= 0)
  for (let i = 0; i < a.length; i++) {
    if (!Number.isNaN(out[i])) continue
    const l = idx.filter((j) => j < i).pop(), r = idx.find((j) => j > i)
    out[i] = l === undefined ? a[r!] : r === undefined ? a[l] : a[l] + (a[r] - a[l]) * ((i - l) / (r - l))
  }
  return out
}

/** A grid of rings round +z (the front pole): unit directions and triangle indices. radius(theta) shapes it. */
export function ringGrid(rings: number, segs: number, thetaMax: number, radius: (t: number) => number = () => 1): { pos: number[]; dir: number[]; index: number[] } {
  const pos: number[] = [], dir: number[] = [], index: number[] = []
  pos.push(0, 0, radius(0)); dir.push(0, 0, 1)
  for (let r = 1; r <= rings; r++) {
    const t = (thetaMax * r) / rings, rad = radius(t)
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2
      const d = [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)]
      dir.push(...d)
      pos.push(d[0] * rad, d[1] * rad, d[2] * rad)
    }
  }
  const at = (r: number, s: number) => (r === 0 ? 0 : 1 + (r - 1) * segs + (s % segs))
  for (let s = 0; s < segs; s++) index.push(0, at(1, s), at(1, s + 1))
  for (let r = 1; r < rings; r++) for (let s = 0; s < segs; s++) {
    const a = at(r, s), b = at(r, s + 1), c = at(r + 1, s), d = at(r + 1, s + 1)
    index.push(a, c, d, a, d, b)
  }
  return { pos, dir, index }
}

// ---------------------------------------------------------------- three side

const NOISE = /* glsl */ `
float bfeH( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float bfeN( vec3 x ) {
  vec3 i = floor( x ), f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( bfeH( i ), bfeH( i + vec3( 1, 0, 0 ) ), f.x ), mix( bfeH( i + vec3( 0, 1, 0 ) ), bfeH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( bfeH( i + vec3( 0, 0, 1 ) ), bfeH( i + vec3( 1, 0, 1 ) ), f.x ), mix( bfeH( i + vec3( 0, 1, 1 ) ), bfeH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
`

const f3 = (c: number) => new THREE.Color(c).toArray().map((v) => v.toFixed(4)).join(', ')

/** The eyeball material (one per character: its own pupil). */
function ballMaterial(src: THREE.MeshStandardMaterial, fits: Record<'1' | '-1', number[]>, lid: number, dead: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: src.map, roughness: EYE.roughBall, metalness: 0 })
  m.name = 'bf_eyes_ball'
  const uni = {
    bfPupil: { value: dead ? EYE.pupilDead : EYE.pupilDark },
    // per eye (x toward the nose is +x for one, -x for the other): uv = c + M p
    bfUvC: { value: new THREE.Vector4(fits['1'][0], fits['1'][1], fits['-1'][0], fits['-1'][1]) },
    bfUvMa: { value: new THREE.Vector4(...fits['1'].slice(2)) },
    bfUvMb: { value: new THREE.Vector4(...fits['-1'].slice(2)) },
    bfLid: { value: new THREE.Vector2(lid, dead ? EYE.lidShadowDead : EYE.lidShadow) },
  }
  m.userData.bfEye = uni
  if (dead) m.defines = { BF_EYE_DEAD: '' }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 eyeP;\nvarying vec3 vEyeP;\nvarying float vEyeSide;\nvarying vec3 vEyeF;\nvarying vec3 vEyeU;\nvarying vec3 vEyeR;')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
vEyeP = eyeP.xyz;
vEyeSide = eyeP.w;
vec3 eF = vec3( 0.0, 0.0, 1.0 ), eU = vec3( 0.0, 1.0, 0.0 ), eR = vec3( eyeP.w, 0.0, 0.0 );
#ifdef USE_SKINNING
eF = ( skinMatrix * vec4( eF, 0.0 ) ).xyz; eU = ( skinMatrix * vec4( eU, 0.0 ) ).xyz; eR = ( skinMatrix * vec4( eR, 0.0 ) ).xyz;
#endif
vEyeF = normalize( normalMatrix * eF ); vEyeU = normalize( normalMatrix * eU ); vEyeR = normalize( normalMatrix * eR );`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float bfPupil;
uniform vec4 bfUvC;
uniform vec4 bfUvMa;
uniform vec4 bfUvMb;
varying float vEyeSide;
uniform vec2 bfLid;
varying vec3 vEyeP;
varying vec3 vEyeF;
varying vec3 vEyeU;
varying vec3 vEyeR;
${NOISE}`)
      .replace('#include <map_fragment>', `
{
  vec3 p = normalize( vEyeP );
  vec3 V = normalize( vViewPosition );
  vec3 ve = vec3( dot( V, normalize( vEyeR ) ), dot( V, normalize( vEyeU ) ), dot( V, normalize( vEyeF ) ) );
  float irisR = ${EYE.iris.toFixed(3)};
  // the iris lies under the cornea's dome: seen through it, it shifts against the view
  float dome = ${EYE.irisDepth.toFixed(3)} * max( 0.0, 1.0 - dot( p.xy, p.xy ) / ( irisR * irisR ) );
  vec2 ip = p.xy - ve.xy / max( ve.z, 0.3 ) * dome / ${EYE.refract.toFixed(3)};
  float rr = length( ip ) / irisR;
  vec2 dir = ip / max( length( ip ), 1e-5 );
  float t = clamp( ( rr - bfPupil ) / ( 1.0 - bfPupil ), 0.0, 1.0 );
  vec2 tp = dir * irisR * mix( ${EYE.paintedPupil.toFixed(3)}, 0.97, t );
  vec4 M = vEyeSide > 0.0 ? bfUvMa : bfUvMb;
  vec2 uv = ( vEyeSide > 0.0 ? bfUvC.xy : bfUvC.zw ) + vec2( M.x * tp.x + M.y * tp.y, M.z * tp.x + M.w * tp.y );
  vec3 iris = texture2D( map, uv ).rgb;
  float ang = atan( dir.y, dir.x );
  iris *= 0.82 + 0.36 * bfeN( vec3( cos( ang ) * 9.0, sin( ang ) * 9.0, t * 2.5 ) );       // fibres
  iris *= 1.0 + 0.3 * smoothstep( 0.14, 0.0, abs( t - 0.22 ) );                             // the collarette
  iris = mix( iris, iris * 0.22, smoothstep( 0.8, 1.0, rr ) );                               // limbal ring
#ifdef BF_EYE_DEAD
  iris = mix( iris, vec3( ${f3(EYE.milkColor)} ), ${EYE.milky.toFixed(3)} );
  vec3 pupilCol = vec3( ${f3(EYE.milkColor)} ) * 0.35;
#else
  vec3 pupilCol = vec3( 0.003 );
#endif
  vec3 eye = mix( pupilCol, iris, smoothstep( bfPupil - 0.035, bfPupil + 0.035, rr ) );
  // sclera: warm toward the sides, fine veins from the edges, a red inner corner
  vec3 scl = vec3( ${f3(EYE.sclera)} );
  scl = mix( scl, scl * vec3( 1.0, 0.8, 0.74 ), smoothstep( 0.65, 0.0, p.z ) * 0.65 );
  float vn = abs( bfeN( p * 16.0 ) - 0.5 ) + abs( bfeN( p * 41.0 + 3.0 ) - 0.5 ) * 0.5;
#ifdef BF_EYE_DEAD
  float veins = ${EYE.veinsDead.toFixed(3)};
  scl = mix( scl, vec3( 0.42, 0.05, 0.04 ), smoothstep( 0.62, 0.8, bfeN( p * 7.0 + 11.0 ) ) * 0.8 ); // burst vessels
#else
  float veins = ${EYE.veins.toFixed(3)};
#endif
  scl = mix( scl, vec3( 0.6, 0.1, 0.08 ), smoothstep( 0.05, 0.0, vn ) * smoothstep( 0.9, 0.35, p.z ) * veins );
  scl = mix( scl, vec3( 0.78, 0.38, 0.34 ), smoothstep( 0.5, 0.95, p.x ) * ${EYE.corner.toFixed(3)} );
  vec3 col = mix( eye, scl, smoothstep( 0.97, 1.05, rr ) );
  // the upper lid's soft shadow
  col *= mix( 1.0, bfLid.y, smoothstep( bfLid.x - ${EYE.lidFade.toFixed(3)}, bfLid.x, p.y ) );
  diffuseColor.rgb = col;
}`)
  }
  m.customProgramCacheKey = () => 'bf_eyes_ball' + (dead ? 'd' : '')
  return m
}

/** The tear line: a thin wet pink rim, half see-through, very smooth. */
function tearMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: EYE.tearColor, roughness: EYE.tearRough, metalness: 0, transparent: true, opacity: EYE.tearOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  m.name = 'bf_eyes_tear'
  return m
}

/** Additive clear layers (cornea, tear line): only their reflection shows. */
function clearMaterial(name: string, rough: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: rough, metalness: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  m.name = name
  return m
}

interface Built { ball: THREE.BufferGeometry; cornea: THREE.BufferGeometry; tear: THREE.BufferGeometry; uvFit: Record<'1' | '-1', number[]>; lids: number }
const cache = new WeakMap<THREE.BufferGeometry, Map<string, Built>>()

/** Copy each new vertex's skin from the nearest forge vertex of the same eye. */
function skinFrom(src: THREE.BufferGeometry, e: EyeBall, pts: number[]): { si: number[]; sw: number[] } {
  const P = src.getAttribute('position'), si = src.getAttribute('skinIndex'), sw = src.getAttribute('skinWeight')
  const outI: number[] = [], outW: number[] = []
  for (let k = 0; k < pts.length / 3; k++) {
    let best = e.verts[0], bd = Infinity
    for (const i of e.verts) {
      const d = (P.getX(i) - pts[k * 3]) ** 2 + (P.getY(i) - pts[k * 3 + 1]) ** 2 + (P.getZ(i) - pts[k * 3 + 2]) ** 2
      if (d < bd) { bd = d; best = i }
    }
    for (let c = 0; c < 4; c++) { outI.push(si ? si.getComponent(best, c) : 0); outW.push(sw ? sw.getComponent(best, c) : c === 0 ? 1 : 0) }
  }
  return { si: outI, sw: outW }
}

function build(src: THREE.BufferGeometry, lash: THREE.BufferGeometry | null, tier: Exclude<TierName, 'low'>): Built | null {
  const P = src.getAttribute('position'), UV = src.getAttribute('uv')
  if (!P) return null
  const arr = new Float32Array(P.count * 3)
  for (let i = 0; i < P.count; i++) { arr[i * 3] = P.getX(i); arr[i * 3 + 1] = P.getY(i); arr[i * 3 + 2] = P.getZ(i) }
  const eyes = splitEyes(arr)
  if (eyes.length !== 2) return null
  const lashP: number[] = []
  const LP = lash?.getAttribute('position')
  if (LP) for (let i = 0; i < LP.count; i++) lashP.push(LP.getX(i), LP.getY(i), LP.getZ(i))
  const [rings, segs] = EYE.mesh[tier], cr = EYE.corneaRings[tier]
  const irisT = Math.asin(EYE.iris), cornT = irisT * EYE.corneaReach
  const parts = { ball: { p: [] as number[], n: [] as number[], e: [] as number[], si: [] as number[], sw: [] as number[], i: [] as number[] }, cornea: { p: [] as number[], n: [] as number[], e: [] as number[], si: [] as number[], sw: [] as number[], i: [] as number[] }, tear: { p: [] as number[], n: [] as number[], e: [] as number[], si: [] as number[], sw: [] as number[], i: [] as number[] } }
  const uvFit: Record<'1' | '-1', number[]> = { '1': [0.5, 0.5, 0.25, 0, 0, -0.25], '-1': [0.5, 0.5, 0.25, 0, 0, -0.25] }
  let lidUp = 0
  const add = (part: typeof parts.ball, e: EyeBall, g: { pos: number[]; dir: number[]; index: number[] }) => {
    const base = part.p.length / 3, pts: number[] = []
    for (let k = 0; k < g.pos.length / 3; k++) {
      // eye-local (x toward the nose) back to the mesh's space
      pts.push(e.centre[0] + g.pos[k * 3] * e.side * e.radius, e.centre[1] + g.pos[k * 3 + 1] * e.radius, e.centre[2] + g.pos[k * 3 + 2] * e.radius)
      part.n.push(g.dir[k * 3] * e.side, g.dir[k * 3 + 1], g.dir[k * 3 + 2])
      part.e.push(g.dir[k * 3], g.dir[k * 3 + 1], g.dir[k * 3 + 2], e.side)
    }
    part.p.push(...pts)
    const sk = skinFrom(src, e, pts)
    part.si.push(...sk.si); part.sw.push(...sk.sw)
    // mirrored eyes flip the winding
    for (let k = 0; k < g.index.length; k += 3) {
      const a = base + g.index[k], b = base + g.index[k + 1], c = base + g.index[k + 2]
      if (e.side > 0) part.i.push(a, b, c); else part.i.push(a, c, b)
    }
  }
  eyes.forEach((e) => {
    if (UV) {
      const loc = e.verts.map((i) => eyeLocal(e, P.getX(i), P.getY(i), P.getZ(i)))
      uvFit[String(e.side) as '1' | '-1'] = fitUv(loc, e.verts.map((i) => [UV.getX(i), UV.getY(i)] as [number, number]))
    }
    const lids = lidLines(e, lashP)
    lidUp += lids.upper / 2
    add(parts.ball, e, ringGrid(rings, segs, EYE.back))
    add(parts.cornea, e, ringGrid(cr, segs, cornT, (t) => 1.004 + EYE.corneaBulge * Math.max(0, 1 - (t / cornT) ** 2) ** 1.5))
    // the tear line: a thin strip on the ball along the lower lid, lifted a hair
    const n = lids.lower.length, tear = { pos: [] as number[], dir: [] as number[], index: [] as number[] }
    for (let b = 0; b < n; b++) {
      const x = -0.8 + (1.6 * b) / (n - 1)
      for (const dy of [0, EYE.tearWidth]) {
        const y = lids.lower[b] + EYE.tearUp + dy, z = Math.sqrt(Math.max(0.01, 1 - x * x - y * y))
        const l = Math.hypot(x, y, z), d = [x / l, y / l, z / l], r = 1 + EYE.tearLift
        tear.dir.push(...d); tear.pos.push(d[0] * r, d[1] * r, d[2] * r)
      }
      if (b < n - 1) { const a = b * 2; tear.index.push(a, a + 2, a + 3, a, a + 3, a + 1) }
    }
    add(parts.tear, e, tear)
  })
  const geo = (part: typeof parts.ball) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(part.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(part.n, 3))
    g.setAttribute('eyeP', new THREE.Float32BufferAttribute(part.e, 4))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(part.si, 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(part.sw, 4))
    g.setIndex(part.i)
    g.computeBoundingSphere()
    return g
  }
  return { ball: geo(parts.ball), cornea: geo(parts.cornea), tear: geo(parts.tear), uvFit, lids: lidUp }
}

/** Replace the forge eyes under root with layered ones (skips Low and meshes already done; .lod / .far keep theirs). */
export function applyEyes(root: THREE.Object3D, tier: TierName, t: Tracker, opts: { dead?: boolean } = {}): THREE.MeshStandardMaterial[] {
  const out: THREE.MeshStandardMaterial[] = []
  if (tier === 'low') return out
  const found: THREE.SkinnedMesh[] = []
  let lash: THREE.SkinnedMesh | null = null
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || /_lod|_far/.test(m.name)) return
    const name = (m.material as THREE.Material).name
    if (name === 'fire_eyes' && !m.userData.bfEyes) found.push(m)
    if (name === 'fire_lashes') lash = m
  })
  for (const m of found) {
    const src = m.geometry
    let per = cache.get(src)
    if (!per) cache.set(src, (per = new Map()))
    let b = per.get(tier)
    if (!b) {
      const made = build(src, (lash as THREE.SkinnedMesh | null)?.geometry ?? null, tier)
      if (!made) continue
      b = made
      per.set(tier, b)
      t.track(b.ball); t.track(b.cornea); t.track(b.tear)
    }
    const ball = ballMaterial(m.material as THREE.MeshStandardMaterial, b.uvFit, b.lids, !!opts.dead)
    t.track(ball)
    m.geometry = b.ball
    m.material = ball
    m.userData.bfEyes = true
    m.castShadow = false
    out.push(ball)
    const layer = (g: THREE.BufferGeometry, mat: THREE.Material, order: number) => {
      t.track(mat)
      const s = new THREE.SkinnedMesh(g, mat)
      s.name = m.name + '_' + mat.name
      s.bind(m.skeleton, m.bindMatrix)
      s.frustumCulled = false
      s.castShadow = false
      s.renderOrder = order
      m.add(s)
    }
    layer(b.cornea, clearMaterial('bf_eyes_cornea', opts.dead ? EYE.corneaRoughDead : EYE.corneaRough), 1)
    if (!opts.dead) layer(b.tear, tearMaterial(), 1)
  }
  return out
}

/** Set the pupil on a character's eyeball materials. */
export function setPupil(mats: THREE.MeshStandardMaterial[], v: number): void {
  for (const m of mats) (m.userData.bfEye as { bfPupil: { value: number } }).bfPupil.value = v
}
