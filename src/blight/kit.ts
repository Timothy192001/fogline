// Blighthold Step 52 (the Layered Kit) and 52.5 (Knight and Watch loadouts), Realism stage 13.
//
// How the armour is made: every garment layer is the body's own clothing (or skin) surface, pushed out along its
// normal by the layer's thickness and drawn with that layer's material. Only the OUTERMOST layer of each body region
// is drawn (the inner ones would be hidden anyway), so a knight costs about the same triangles as the bare body.
// Because each layer is the body's own triangles with the body's own skin weights, it bends exactly with the body
// in every animation and cannot poke through. Where two layers meet, the shared vertices take the thicker one,
// which makes a little sloped hem instead of a crack.
// On top of the layers: separate rigid pieces on the bones (bascinet with mail aventail, kettle hat, pauldrons,
// couters, poleyns, belt) and a skinned surcoat skirt split front and back so each half follows its own leg.
// Patterns (mail rings, plate lames and rivets, gambeson quilting, the Thornwick livery and badge) are drawn in the
// shader from the rest-pose position, sized in metres, and fade out when they get smaller than a pixel (no shimmer).
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'

/** What a body region can be covered with (its outermost layer). */
export type LayerId = 'gambeson' | 'mail' | 'plate' | 'gauntlet' | 'sabaton' | 'leather' | 'livery' | 'tabard'
export type Region = 'chest' | 'belly' | 'hips' | 'upperarm' | 'forearm' | 'hand' | 'thighHi' | 'thighLo' | 'calf' | 'foot'
export type Piece = 'bascinet' | 'kettle' | 'pauldrons' | 'couters' | 'poleyns' | 'skirt' | 'belt'

export interface LayerDef {
  /** How far out from the body surface (m). */
  t: number
  /** Protection 0..1 against cuts, blows and thrusts (Phase F reads these), and the noise / stamina it costs. */
  cut: number; blunt: number; pierce: number; noise: number; weight: number
}
export const LAYERS: Record<LayerId, LayerDef> = {
  gambeson: { t: 0.011, cut: 0.35, blunt: 0.3, pierce: 0.25, noise: 0.05, weight: 0.10 },
  mail: { t: 0.014, cut: 0.8, blunt: 0.25, pierce: 0.45, noise: 0.35, weight: 0.30 },
  plate: { t: 0.02, cut: 0.95, blunt: 0.55, pierce: 0.8, noise: 0.3, weight: 0.30 },
  gauntlet: { t: 0.006, cut: 0.9, blunt: 0.5, pierce: 0.7, noise: 0.1, weight: 0.05 },
  sabaton: { t: 0.012, cut: 0.9, blunt: 0.5, pierce: 0.7, noise: 0.15, weight: 0.08 },
  leather: { t: 0.004, cut: 0.2, blunt: 0.1, pierce: 0.1, noise: 0.02, weight: 0.02 },
  // the surcoat / tabard is worn over mail or plates: it counts as what is under it (the loadout says so)
  livery: { t: 0.024, cut: 0.85, blunt: 0.45, pierce: 0.65, noise: 0.3, weight: 0.35 },
  tabard: { t: 0.02, cut: 0.4, blunt: 0.3, pierce: 0.3, noise: 0.05, weight: 0.12 },
}

export interface Loadout {
  name: string
  layers: Partial<Record<Region, LayerId>>
  pieces: Piece[]
  /** The livery cloth: 'knight' (madder red surcoat with the thorn badge) or 'watch' (linen with red sides). */
  livery: 'knight' | 'watch'
}

/** Step 52.5: the knight (player) and the Watch, all in one livery so the company reads as one group. */
export const LOADOUTS: Record<string, Loadout> = {
  knight: {
    name: 'Knight', livery: 'knight',
    layers: { chest: 'livery', belly: 'livery', hips: 'livery', upperarm: 'mail', forearm: 'plate', hand: 'gauntlet', thighHi: 'mail', thighLo: 'mail', calf: 'plate', foot: 'sabaton' },
    pieces: ['bascinet', 'pauldrons', 'couters', 'poleyns', 'skirt', 'belt'],
  },
  captain: {
    name: 'Watch captain', livery: 'watch',
    layers: { chest: 'tabard', belly: 'tabard', hips: 'mail', upperarm: 'mail', forearm: 'mail', hand: 'gauntlet', thighHi: 'mail', thighLo: 'mail', calf: 'plate', foot: 'leather' },
    pieces: ['bascinet', 'pauldrons', 'couters', 'skirt', 'belt'],
  },
  spear: {
    name: 'Watch spearman', livery: 'watch',
    layers: { chest: 'tabard', belly: 'tabard', hips: 'mail', upperarm: 'mail', forearm: 'gambeson', hand: 'leather', thighHi: 'mail' },
    pieces: ['kettle', 'couters', 'belt'],
  },
  crossbow: {
    name: 'Watch crossbowman', livery: 'watch',
    layers: { chest: 'tabard', belly: 'tabard', hips: 'mail', upperarm: 'gambeson', forearm: 'gambeson', hand: 'leather', thighHi: 'mail' },
    pieces: ['kettle', 'belt'],
  },
  archer: {
    name: 'Watch archer', livery: 'watch',
    layers: { chest: 'tabard', belly: 'tabard', hips: 'gambeson', upperarm: 'gambeson', forearm: 'leather', hand: 'leather' },
    pieces: ['kettle', 'belt'],
  },
}

/** The loadout for a cast member, by id (Step 28 ids): player = knight, watch_<role>_N = that role. */
export function loadoutFor(id: string): Loadout | null {
  if (id.startsWith('player')) return LOADOUTS.knight
  const m = /^watch_(captain|spear|crossbow|archer)/.exec(id)
  return m ? LOADOUTS[m[1]] : null
}

/** Protection of a loadout, averaged over the body (regions weighted by how much of the body they are). */
const SHARE: Record<Region, number> = { chest: 0.16, belly: 0.1, hips: 0.1, upperarm: 0.1, forearm: 0.08, hand: 0.04, thighHi: 0.12, thighLo: 0.08, calf: 0.14, foot: 0.08 }
export function protection(l: Loadout): { cut: number; blunt: number; pierce: number; noise: number; weight: number } {
  const out = { cut: 0, blunt: 0, pierce: 0, noise: 0, weight: 0 }
  for (const r of Object.keys(SHARE) as Region[]) {
    const id = l.layers[r]
    if (!id) continue
    const d = LAYERS[id]
    out.cut += d.cut * SHARE[r]; out.blunt += d.blunt * SHARE[r]; out.pierce += d.pierce * SHARE[r]
    out.noise += d.noise * SHARE[r]; out.weight += d.weight * SHARE[r]
  }
  const helm = l.pieces.includes('bascinet') ? 0.08 : l.pieces.includes('kettle') ? 0.05 : 0
  out.weight += helm; out.noise += l.pieces.includes('pauldrons') ? 0.03 : 0
  return out
}

/** Which region a bone belongs to (thigh is split at mid-thigh by height: see regionOf). */
export function boneRegion(name: string): Region | null {
  if (/^spine_0[23]$|^clavicle/.test(name)) return 'chest'
  if (name === 'spine_01') return 'belly'
  if (name === 'pelvis') return 'hips'
  if (/^upperarm/.test(name)) return 'upperarm'
  if (/^lowerarm/.test(name)) return 'forearm'
  if (/^(hand|thumb|index|middle|ring|pinky)/.test(name)) return 'hand'
  if (/^thigh/.test(name)) return 'thighHi'
  if (/^calf/.test(name)) return 'calf'
  if (/^(foot|ball)/.test(name)) return 'foot'
  return null
}

/** Per vertex: the thickest layer of the triangles around it (a hem slopes instead of cracking). */
export function vertexThickness(tris: ArrayLike<number>, triT: ArrayLike<number>, nVerts: number, weld: ArrayLike<number>): Float32Array {
  const byWeld = new Float32Array(nVerts)
  for (let t = 0; t < triT.length; t++) for (let k = 0; k < 3; k++) { const w = weld[tris[t * 3 + k]]; if (triT[t] > byWeld[w]) byWeld[w] = triT[t] }
  const out = new Float32Array(nVerts)
  for (let v = 0; v < nVerts; v++) out[v] = byWeld[weld[v]]
  return out
}

// ---------------------------------------------------------------- materials (shader patterns)

const LIVERY = { madder: new THREE.Color('#7a2a20'), linen: new THREE.Color('#b9ad94'), black: new THREE.Color('#1c1814'), walnut: new THREE.Color('#4a3626') }

const GLSL = /* glsl */ `
  varying vec3 vKB; varying vec3 vKN;
  float k_h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float k_n(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(k_h(i), k_h(i + vec3(1,0,0)), f.x), mix(k_h(i + vec3(0,1,0)), k_h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(k_h(i + vec3(0,0,1)), k_h(i + vec3(1,0,1)), f.x), mix(k_h(i + vec3(0,1,1)), k_h(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // mail: rows of interlocking rings (two staggered lattices), ring size in metres
  float k_ring(vec2 q) {
    vec2 a = q; a.x += 0.5 * mod(floor(a.y), 2.0);
    float d1 = length((fract(a) - 0.5) * vec2(1.0, 1.25));
    vec2 b = q + vec2(0.5, 0.5); b.x += 0.5 * mod(floor(b.y), 2.0);
    float d2 = length((fract(b) - 0.5) * vec2(1.0, 1.25));
    float r1 = 1.0 - smoothstep(0.0, 0.13, abs(d1 - 0.36)), r2 = 1.0 - smoothstep(0.0, 0.13, abs(d2 - 0.36));
    return max(r1, r2 * 0.85);
  }
  // three projections blended by the rest-pose normal
  float k_tri(vec3 p, vec3 n, float size, out float fw) {
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
    vec3 q = p / size;
    fw = fwidth(q.x + q.y + q.z) * 0.6;
    return k_ring(q.zy) * w.x + k_ring(q.xy) * w.z + k_ring(q.xz) * w.y;
  }
  float k_quilt(vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
    vec2 uv = p.xy * w.z + p.zy * w.x + p.xz * w.y;
    float a = abs(fract((uv.x + uv.y) / 0.055) - 0.5), b = abs(fract((uv.x - uv.y) / 0.055) - 0.5);
    float seam = min(a, b);
    return smoothstep(0.0, 0.22, seam); // 0 in the stitched groove, 1 on the puff
  }
  vec3 k_bump(vec3 pos, vec3 n, vec2 dH, float fd) {
    vec3 dpx = dFdx(pos), dpy = dFdy(pos);
    vec2 slope = dH / vec2(max(length(dpx), 1e-6), max(length(dpy), 1e-6));
    vec3 sx = normalize(dpx), sy = normalize(dpy);
    vec3 R1 = cross(sy, n), R2 = cross(n, sx);
    float det = dot(sx, R1) * fd;
    vec3 g = sign(det) * (slope.x * R1 + slope.y * R2);
    return normalize(abs(det) * n - g);
  }`

type MatKind = LayerId | 'steel' | 'aventail' | 'beltLeather' | 'skirtKnight' | 'skirtWatch'

/** The pattern code for each kind: sets kCol (albedo), kH (height, m), kRough, kMetal. */
function patternOf(kind: MatKind, liv: 'knight' | 'watch'): string {
  const v3 = (c: THREE.Color) => `vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)})`
  const lin = (c: THREE.Color) => c.clone().convertSRGBToLinear()
  const steel = 'vec3(0.5, 0.53, 0.57)' // a touch cool: torchlit steel still reads as steel, not brass
  switch (kind) {
    case 'mail': case 'aventail':
      return `
        float fw; float r = k_tri(vKB, vKN, 0.0085, fw);
        float vis = 1.0 - smoothstep(0.18, 0.5, fw);
        float rust = smoothstep(0.62, 0.85, k_n(vKB * 14.0)) * 0.6;
        kCol = mix(${steel} * 0.55, ${steel} * mix(0.35, 1.0, r), vis);
        kCol = mix(kCol, vec3(0.32, 0.17, 0.08), rust * 0.6);
        kH = r * vis * 0.0016; kRough = mix(0.58, 0.42, r * vis) + rust * 0.3; kMetal = 0.78 - rust * 0.45;`
    case 'plate': case 'steel': case 'gauntlet': case 'sabaton': {
      const lame = kind === 'gauntlet' ? 0.022 : kind === 'sabaton' ? 0.03 : 0.0
      return `
        float sc = k_n(vKB * vec3(260.0, 18.0, 260.0)) * 0.6 + k_n(vKB * 40.0) * 0.4; // brushing and old scratches
        kH = 0.0;
        ${lame > 0 ? `float ax = abs(vKB.x) > 0.25 ? abs(vKB.x) : vKB.y; float l = fract(ax / ${lame.toFixed(3)}); kH = l * 0.0014; float fwl = fwidth(ax / ${lame.toFixed(3)}); kH *= 1.0 - smoothstep(0.3, 0.6, fwl);` : ''}
        float dent = k_n(vKB * 9.0);
        kCol = ${steel} * (0.82 + 0.25 * sc) * (0.9 + 0.1 * dent);
        float rust = smoothstep(0.7, 0.9, k_n(vKB * 11.0 + 3.0)) * 0.5;
        kCol = mix(kCol, vec3(0.3, 0.16, 0.08), rust * 0.5);
        kRough = 0.32 + 0.2 * sc + rust * 0.4; kMetal = 0.82 - rust * 0.5;`
    }
    case 'gambeson':
      return `
        float q = k_quilt(vKB, vKN);
        float fwq = fwidth(vKB.y / 0.055); q = mix(0.8, q, 1.0 - smoothstep(0.25, 0.6, fwq));
        kCol = ${v3(lin(LIVERY.linen))} * (0.62 + 0.38 * q) * (0.9 + 0.12 * k_n(vKB * 60.0));
        kH = q * 0.0035; kRough = 0.93; kMetal = 0.0;`
    case 'leather': case 'beltLeather':
      return `
        float g = k_n(vKB * 180.0) * 0.5 + k_n(vKB * 25.0) * 0.5;
        kCol = ${v3(lin(LIVERY.walnut))} * (0.7 + 0.5 * g);
        kH = g * 0.0004; kRough = 0.55 + 0.2 * g; kMetal = 0.0;`
    case 'livery': case 'skirtKnight': case 'tabard': case 'skirtWatch': {
      const knight = kind === 'livery' || kind === 'skirtKnight' || liv === 'knight' && kind !== 'tabard' && kind !== 'skirtWatch'
      const field = knight ? lin(LIVERY.madder) : lin(LIVERY.linen)
      const side = knight ? lin(LIVERY.madder) : lin(LIVERY.madder)
      // the badge (front of the chest): knight = a linen roundel with the black thorn; Watch = the black thorn on the linen
      return `
        float wn = k_n(vKB * 70.0) * 0.5 + k_n(vKB * 9.0) * 0.5;
        vec3 col = ${v3(field)};
        ${knight ? '' : `col = mix(col, ${v3(side)}, smoothstep(0.125, 0.135, abs(vKB.x)));`}
        float front = smoothstep(0.2, 0.5, vKN.z);
        vec2 b = vec2(vKB.x, vKB.y - uChestY);
        ${knight ? `float disc = (1.0 - smoothstep(0.068, 0.074, length(b))) * front; col = mix(col, ${v3(lin(LIVERY.linen))}, disc);` : 'float disc = front * (1.0 - smoothstep(0.08, 0.09, abs(b.x))) * (1.0 - smoothstep(0.08, 0.09, abs(b.y)));'}
        // the thorn branch: a wavy stem with alternate spikes
        float sx = b.x - 0.008 * sin(b.y * 55.0);
        float stem = (1.0 - smoothstep(0.004, 0.007, abs(sx))) * (1.0 - smoothstep(0.05, 0.056, abs(b.y)));
        float cell = floor(b.y / 0.022), ty = fract(b.y / 0.022), sd = mod(cell, 2.0) * 2.0 - 1.0;
        float spike = step(0.0, sx * sd) * (1.0 - smoothstep(0.0, 0.003, abs(sx * sd) - (0.022 * (1.0 - ty)))) * step(abs(sx), 0.024) * (1.0 - smoothstep(0.044, 0.05, abs(b.y)));
        float thorn = max(stem, spike) * front * disc;
        col = mix(col, ${v3(lin(LIVERY.black))}, thorn);
        kCol = col * (0.82 + 0.25 * wn);
        kH = wn * 0.0006; kRough = 0.9; kMetal = 0.0;`
    }
  }
}

/**
 * A material of this kind for one character (its own instance: Blighthold's LOD dither keeps its fade on the
 * material). The shader program is shared by every character with the same kind and livery.
 */
export function kitMaterial(kind: MatKind, liv: 'knight' | 'watch', chestY: number, own?: Map<string, THREE.MeshStandardMaterial>): THREE.MeshStandardMaterial {
  const key = `kit|${kind}|${liv}`
  const hit = own?.get(key)
  if (hit) return hit
  const m = new THREE.MeshStandardMaterial({ name: `kit_${kind}`, roughness: 0.6, metalness: 0, side: kind === 'skirtKnight' || kind === 'skirtWatch' || kind === 'aventail' ? THREE.DoubleSide : THREE.FrontSide })
  const code = patternOf(kind, liv)
  const uChestY = { value: chestY }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uChestY = uChestY
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKB; varying vec3 vKN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKB = position; vKN = normal;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uChestY;\n' + GLSL + '\nvec3 kCol; float kH; float kRough; float kMetal;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{' + code + '\n diffuseColor.rgb = kCol; }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = kRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec2 kD = vec2(dFdx(kH), dFdy(kH)); normal = k_bump(-vViewPosition, normal, kD, faceDirection); }')
  }
  m.customProgramCacheKey = () => key
  m.userData.kit = kind
  own?.set(key, m)
  return m
}

// ---------------------------------------------------------------- the layered body

/** Rest-pose position of each bone in a skinned mesh's own space. */
function bindBones(mesh: THREE.SkinnedMesh): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>()
  const s = mesh.skeleton
  s.bones.forEach((b, i) => out.set(b.name, new THREE.Vector3().setFromMatrixPosition(s.boneInverses[i].clone().invert()).applyMatrix4(mesh.bindMatrixInverse)))
  return out
}

/** Weld vertices that share a position (UV seams), so the push-out uses one normal and seams do not open. */
function weldOf(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Int32Array {
  const map = new Map<string, number>(), out = new Int32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`
    let w = map.get(k)
    if (w === undefined) { w = i; map.set(k, i) }
    out[i] = w
  }
  return out
}

/** Re-make one body mesh with the loadout's layers on it (multi-material groups; returns null if nothing applies). */
function layerMesh(mesh: THREE.SkinnedMesh, l: Loadout, chestY: number, own: Map<string, THREE.MeshStandardMaterial>): boolean {
  const src = mesh.geometry
  const pos = src.getAttribute('position'), idx = src.getIndex()
  const si = src.getAttribute('skinIndex'), sw = src.getAttribute('skinWeight')
  if (!idx || !si || !sw || !pos) return false
  const names = mesh.skeleton.bones.map((b) => b.name)
  const bones = bindBones(mesh)
  const knee = Math.max(bones.get('calf_l')?.y ?? 0.5, bones.get('calf_r')?.y ?? 0.5)
  const hip = bones.get('thigh_l')?.y ?? 0.9
  const split = knee + (hip - knee) * 0.5
  const nT = idx.count / 3
  const layerOfTri: (LayerId | null)[] = new Array(nT)
  const triT = new Float32Array(nT)
  const acc = new Map<number, number>()
  let any = false
  for (let t = 0; t < nT; t++) {
    acc.clear()
    let y = 0
    for (let k = 0; k < 3; k++) {
      const v = idx.getX(t * 3 + k)
      y += pos.getY(v) / 3
      for (let j = 0; j < 4; j++) { const w = sw.getComponent(v, j); if (w > 0) { const b = si.getComponent(v, j); acc.set(b, (acc.get(b) ?? 0) + w) } }
    }
    let best = -1, bw = 0
    for (const [b, w] of acc) if (w > bw) { bw = w; best = b }
    let r = best >= 0 ? boneRegion(names[best]) : null
    if (r === 'thighHi' && y < split) r = 'thighLo'
    const id = r ? l.layers[r] ?? null : null
    layerOfTri[t] = id
    triT[t] = id ? LAYERS[id].t : 0
    if (id) any = true
  }
  if (!any) return false
  const geo = src.clone()
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  const weld = weldOf(p)
  // welded, area-weighted normals
  const nAcc = new Float32Array(p.count * 3)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3()
  const tris = new Uint32Array(idx.count)
  for (let i = 0; i < idx.count; i++) tris[i] = idx.getX(i)
  for (let t = 0; t < nT; t++) {
    a.fromBufferAttribute(p, tris[t * 3]); b.fromBufferAttribute(p, tris[t * 3 + 1]); c.fromBufferAttribute(p, tris[t * 3 + 2])
    n.subVectors(c, b).cross(a.clone().sub(b))
    for (let k = 0; k < 3; k++) { const w = weld[tris[t * 3 + k]]; nAcc[w * 3] += n.x; nAcc[w * 3 + 1] += n.y; nAcc[w * 3 + 2] += n.z }
  }
  const tv = vertexThickness(tris, triT, p.count, weld)
  for (let v = 0; v < p.count; v++) {
    if (tv[v] <= 0) continue
    const w = weld[v]
    n.set(nAcc[w * 3], nAcc[w * 3 + 1], nAcc[w * 3 + 2]).normalize()
    p.setXYZ(v, p.getX(v) + n.x * tv[v], p.getY(v) + n.y * tv[v], p.getZ(v) + n.z * tv[v])
  }
  p.needsUpdate = true
  // index regrouped: the body's own material first, then one group per layer
  const order: (LayerId | null)[] = [null, ...(Object.keys(LAYERS) as LayerId[])]
  const out: number[] = []
  const mats: THREE.Material[] = []
  geo.clearGroups()
  for (const id of order) {
    const start = out.length
    for (let t = 0; t < nT; t++) if (layerOfTri[t] === id) out.push(tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2])
    if (out.length === start) continue
    mats.push(id ? kitMaterial(id === 'livery' && l.livery === 'watch' ? 'tabard' : id, l.livery, chestY, own) : (mesh.material as THREE.Material))
    geo.addGroup(start, out.length - start, mats.length - 1)
  }
  geo.setIndex(out)
  geo.computeBoundingSphere()
  mesh.geometry = geo
  mesh.material = mats
  mesh.userData.kit = true
  return true
}

/** Rest-pose bone position in the character root's space. */
function rootPos(c: Character, bone: string): THREE.Vector3 | null {
  const b = c.bones.get(bone)
  return b ? c.root.worldToLocal(b.getWorldPosition(new THREE.Vector3())) : null
}

/** How far down the dome reaches at column angle th (0 = front), in radians from the top. */
export function helmDown(kind: 'bascinet' | 'kettle', th: number): number {
  const front = Math.max(0, Math.cos(th))
  return kind === 'bascinet' ? 2.05 - 0.72 * Math.pow(front, 1.5) : 1.45
}

/** A dome over the skull: rim at the brow in front, down to the ears and nape (a bascinet) or level (kettle hat). */
function helmGeometry(kind: 'bascinet' | 'kettle', r: number): THREE.BufferGeometry {
  const seg = 32, rows = 12
  const P: number[] = [], I: number[] = []
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2 // 0 = front (+z)
      const ph = (i / rows) * helmDown(kind, th)
      const lift = kind === 'bascinet' ? 0.38 * Math.pow(Math.max(0, Math.cos(ph)), 5) : 0 // the bascinet's point
      const rr = r * Math.sin(ph)
      P.push(rr * Math.sin(th) * 0.9, r * Math.cos(ph) * (kind === 'kettle' ? 0.8 : 1) + r * lift, rr * Math.cos(th) * 1.08 - (kind === 'bascinet' ? 0.018 * lift / 0.38 : 0))
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1
    I.push(a, b, a + 1, a + 1, b, b + 1)
  }
  if (kind === 'kettle') {
    // the brim: a ring sloping down and out from the rim
    const base = P.length / 3, y0 = r * Math.cos(1.45) * 0.8, r0 = r * Math.sin(1.45)
    for (let k = 0; k < 2; k++) for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2, rr = r0 + k * 0.06
      P.push(rr * Math.sin(th) * 0.92, y0 - k * 0.03, rr * Math.cos(th) * 1.06)
    }
    for (let j = 0; j < seg; j++) { const a = base + j, b = a + seg + 1; I.push(a, b, a + 1, a + 1, b, b + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

/**
 * The mail aventail: from the helmet's rim at the sides and back, and from under the chin in front (the face stays
 * open), down over the neck onto the top of the shoulders.
 */
function aventailGeometry(r: number, chin: number): THREE.BufferGeometry {
  const seg = 32, rows = 6
  const P: number[] = [], I: number[] = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2, front = Math.pow(Math.max(0, Math.cos(th)), 2)
      const ph = helmDown('bascinet', th)
      const rimY = r * Math.cos(ph), rimR = r * Math.sin(ph)
      const y0 = rimY * (1 - front) + chin * front
      const y = y0 - t * (0.12 - 0.03 * front)
      const rr = (Math.max(rimR, r * 0.72) * (1 - front) + 0.072 * front) * (1 + t * (0.5 - 0.1 * front)) + 0.006
      P.push(rr * Math.sin(th) * 0.95, y, rr * Math.cos(th) * 1.02)
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, b, a + 1, a + 1, b, b + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

/** A shell cap (part of a sphere) whose open side faces -`dir`. */
function capGeometry(r: number, open: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, open)
  g.scale(sx, sy, sz)
  return g
}

/** Attach a rigid piece: placed in the rest pose (root space), then parented to the bone so it moves with it. */
function attach(c: Character, bone: string, m: THREE.Object3D, at: THREE.Vector3, look?: THREE.Vector3): void {
  const b = c.bones.get(bone)
  if (!b) return
  m.position.copy(at)
  if (look) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), look.clone().normalize())
  m.traverse((o) => { o.castShadow = true; o.userData.kit = true })
  c.root.add(m)
  b.attach(m)
}

/** The surcoat skirt: two panels (left and right, slit front and back), each following its own thigh. */
function skirtMesh(body: THREE.SkinnedMesh, bones: Map<string, THREE.Vector3>, mat: THREE.Material): THREE.SkinnedMesh | null {
  const names = body.skeleton.bones.map((b) => b.name)
  const iP = names.indexOf('pelvis'), iL = names.indexOf('thigh_l'), iR = names.indexOf('thigh_r')
  const pel = bones.get('pelvis'), kl = bones.get('calf_l'), kr = bones.get('calf_r')
  if (iP < 0 || iL < 0 || iR < 0 || !pel || !kl || !kr) return null
  const yTop = pel.y + 0.02, yBot = (kl.y + kr.y) / 2 + 0.06
  // the body's outline round the hips and legs at each height: the skirt hangs just outside it
  const pos = body.geometry.getAttribute('position')
  const rows = 9, cols = 16, slit = 0.1
  const hull = (y: number, th: number): number => {
    let best = 0.12
    for (let v = 0; v < pos.count; v += 2) {
      const py = pos.getY(v)
      if (Math.abs(py - y) > 0.03) continue
      const dx = pos.getX(v) - pel.x, dz = pos.getZ(v) - pel.z
      const a = Math.atan2(dx, dz)
      let d = a - th; d = Math.atan2(Math.sin(d), Math.cos(d))
      if (Math.abs(d) < 0.3) best = Math.max(best, Math.hypot(dx, dz) * Math.cos(d))
    }
    return best
  }
  const P: number[] = [], SI: number[] = [], SW: number[] = [], I: number[] = []
  for (const side of [1, -1]) {
    const base = P.length / 3
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, y = yTop + (yBot - yTop) * t
      for (let j = 0; j <= cols; j++) {
        const u = j / cols
        const sl = slit * Math.max(0, (t - 0.35) / 0.65) // closed at the waist, slit open toward the hem
        const th = side > 0 ? sl + u * (Math.PI - 2 * sl) : -(sl + u * (Math.PI - 2 * sl))
        const r = hull(y, th) + 0.028 + 0.02 * t
        P.push(pel.x + Math.sin(th) * r, y, pel.z + Math.cos(th) * r)
        const k = Math.min(1, Math.pow(t, 0.8) * 1.15)
        SI.push(iP, side > 0 ? iL : iR, 0, 0); SW.push(1 - k, k, 0, 0)
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = base + i * (cols + 1) + j, b = a + cols + 1
      if (side > 0) I.push(a, a + 1, b, a + 1, b + 1, b); else I.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  g.setIndex(I)
  g.computeVertexNormals()
  const m = new THREE.SkinnedMesh(g, mat)
  m.name = 'kit_skirt'
  m.bind(body.skeleton, body.bindMatrix)
  m.castShadow = true
  m.frustumCulled = false
  m.userData.kit = true
  return m
}

/** The state kept on a dressed character (so late .lod / .far meshes get the same kit). */
interface Kitted { loadout: Loadout; done: WeakSet<THREE.Object3D>; chestY: number; mats: Map<string, THREE.MeshStandardMaterial> }

/** Put a loadout on a character: layers on every body mesh (now and when its .lod / .far arrive), pieces on the bones. */
export function wearKit(c: Character, l: Loadout): void {
  c.model.updateMatrixWorld(true)
  const bodyMesh = c.detail.high.find((m) => /outfit/.test((m.material as THREE.Material).name)) ?? c.detail.high[0]
  if (!bodyMesh) return
  const bones = bindBones(bodyMesh)
  const chestY = ((bones.get('spine_02')?.y ?? 1.2) + (bones.get('spine_03')?.y ?? 1.3)) / 2 + 0.02
  const mats = new Map<string, THREE.MeshStandardMaterial>()
  const k: Kitted = { loadout: l, done: new WeakSet(), chestY, mats }
  // the top of the skull (measured before the skin gets its layers)
  const skin = c.detail.high.find((m) => /skin/.test((m.material as THREE.Material).name))
  let top = (c.meta.builtHeight ?? c.meta.height ?? 1.75) * c.model.scale.y
  if (skin) { skin.geometry.computeBoundingBox(); top = c.root.worldToLocal(new THREE.Vector3(0, skin.geometry.boundingBox!.clone().applyMatrix4(skin.matrixWorld).max.y, 0)).y }
  c.root.userData.kit = k
  kitCatchUp(c)
  // the skirt is skinned with the body's skeleton (same space as the body mesh)
  if (l.pieces.includes('skirt')) {
    const sk = skirtMesh(bodyMesh, bones, kitMaterial(l.livery === 'knight' ? 'skirtKnight' : 'skirtWatch', l.livery, chestY, mats))
    if (sk) bodyMesh.parent?.add(sk)
  }
  // rigid pieces, placed from the rest pose
  const head = rootPos(c, 'Head')
  const steel = kitMaterial('steel', l.livery, chestY, mats)
  const helm = l.pieces.includes('bascinet') ? 'bascinet' : l.pieces.includes('kettle') ? 'kettle' : null
  if (head && helm) {
    for (const m of [...c.detail.high, ...c.detail.low, ...c.detail.far]) if ((m.material as THREE.Material).name?.includes('hair')) { m.visible = false; m.userData.hidden = true }
    c.root.userData.hideHair = true
    const r = helm === 'kettle' ? 0.122 : 0.112
    const g = new THREE.Group()
    const dome = new THREE.Mesh(helmGeometry(helm, r), steel)
    g.add(dome)
    if (helm === 'bascinet') g.add(new THREE.Mesh(aventailGeometry(r, -0.155), kitMaterial('aventail', l.livery, chestY, mats)))
    attach(c, 'Head', g, new THREE.Vector3(head.x, top - (helm === 'bascinet' ? 0.088 : 0.1), head.z + 0.01))
  }
  const capAt = (bone: string, child: string, back: number, out: THREE.Vector3, r: number, open: number, sx = 1, sy = 1, sz = 1, lift = 0.02): void => {
    const p = rootPos(c, bone), q = rootPos(c, child)
    if (!p || !q) return
    const at = p.clone().lerp(q, back).addScaledVector(out.clone().normalize(), lift)
    attach(c, bone, new THREE.Mesh(capGeometry(r, open, sx, sy, sz), steel), at, out)
  }
  for (const s of ['l', 'r'] as const) {
    const sx = s === 'l' ? 1 : -1
    if (l.pieces.includes('pauldrons')) capAt(`upperarm_${s}`, `lowerarm_${s}`, 0.06, new THREE.Vector3(sx * 0.8, 1, 0), 0.08, 1.2, 1, 0.75, 1.1, -0.022)
    if (l.pieces.includes('couters')) capAt(`lowerarm_${s}`, `hand_${s}`, 0.0, new THREE.Vector3(sx * 0.3, 0, -1), 0.048, 1.2)
    if (l.pieces.includes('poleyns')) capAt(`calf_${s}`, `foot_${s}`, 0.0, new THREE.Vector3(0, 0, 1), 0.056, 1.25, 1, 1, 0.9)
  }
  mergeRigidSteel(c, bodyMesh, steel) // Step 53: one draw for the figure's steel
  if (l.pieces.includes('belt')) {
    const pel = bones.get('pelvis')
    if (pel) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.014, 6, 28), kitMaterial('beltLeather', l.livery, chestY, mats))
      ring.rotation.x = Math.PI / 2
      ring.scale.set(1.0, 0.8, 1)
      const g = new THREE.Group(); g.add(ring)
      const at = rootPos(c, 'pelvis')!
      attach(c, 'pelvis', g, new THREE.Vector3(at.x, at.y + 0.04, at.z + 0.01))
    }
  }
}

/**
 * Blighthold Step 53 (merge with Realism stage 13): one draw for all of a figure's rigid steel. The bascinet or kettle
 * hat, pauldrons, couters and poleyns each rode their own bone as a separate mesh (up to 7 draws a figure: the Watch
 * and the knight together broke phone Medium's 270). Here they become one skinned mesh, each piece weighted wholly
 * to its own bone, so they move exactly as before.
 */
export function mergeRigidSteel(c: Character, body: THREE.SkinnedMesh, steel: THREE.Material): void {
  const parts: { m: THREE.Mesh; bi: number }[] = []
  c.root.updateMatrixWorld(true)
  const bones = body.skeleton.bones
  c.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || m.material !== steel || !m.userData.kit) return
    let a: THREE.Object3D | null = m.parent
    while (a && !bones.includes(a as THREE.Bone)) a = a.parent
    if (a) parts.push({ m, bi: bones.indexOf(a as THREE.Bone) })
  })
  if (parts.length < 2) return
  body.updateMatrixWorld(true)
  const bindInv = body.bindMatrix.clone().invert()
  const P: number[] = [], N: number[] = [], SI: number[] = [], SW: number[] = [], I: number[] = []
  const v = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4(), NM = new THREE.Matrix3()
  for (const { m, bi } of parts) {
    // world now -> the bone's bind frame -> the body's bind space
    M.copy(bones[bi].matrixWorld).invert().premultiply(body.skeleton.boneInverses[bi].clone().invert()).premultiply(bindInv).multiply(m.matrixWorld)
    NM.getNormalMatrix(M)
    const g = m.geometry, gp = g.getAttribute('position'), gn = g.getAttribute('normal'), base = P.length / 3
    for (let i = 0; i < gp.count; i++) {
      v.fromBufferAttribute(gp, i).applyMatrix4(M); P.push(v.x, v.y, v.z)
      if (gn) { n.fromBufferAttribute(gn, i).applyMatrix3(NM).normalize(); N.push(n.x, n.y, n.z) } else N.push(0, 1, 0)
      SI.push(bi, 0, 0, 0); SW.push(1, 0, 0, 0)
    }
    const idx = g.getIndex()
    if (idx) for (let i = 0; i < idx.count; i++) I.push(base + idx.getX(i))
    else for (let i = 0; i < gp.count; i++) I.push(base + i)
    m.removeFromParent()
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  g.setIndex(I)
  const sm = new THREE.SkinnedMesh(g, steel)
  sm.name = 'kit_steel'
  sm.castShadow = true
  sm.userData.kit = true
  body.parent!.add(sm)
  sm.bind(body.skeleton, body.bindMatrix)
  sm.computeBoundingSphere()
  sm.boundingSphere!.radius *= 1.3 // the limbs' reach in any clip
}

/** Layer any body meshes that arrived since (the .lod / .far levels load after the character). Cheap when nothing is new. */
export function kitCatchUp(c: Character): void {
  const k = c.root.userData.kit as Kitted | undefined
  if (!k) return
  for (const m of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    if (k.done.has(m)) continue
    k.done.add(m)
    const name = (m.material as THREE.Material).name ?? ''
    if (c.root.userData.hideHair && name.includes('hair')) { m.visible = false; m.userData.hidden = true }
    if (/skin|outfit/.test(name)) layerMesh(m, k.loadout, k.chestY, k.mats)
  }
}
