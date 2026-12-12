// Eyelashes, brows and fine hair (Step 37). The forge's lash and brow cards are alpha-tested: hard-edged and they
// crawl in motion. Here they follow the tier's anti-aliasing (alpha to coverage under MSAA / TAA, post.ts cutout),
// lashes are thinned toward their tips, and on Ultra the hero's forearms and the backs of the hands get small hair
// cards (skinned like the skin under them). Peach fuzz on faces is a rim term in skin.ts.
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'
import { cutout, liveAa } from './post.ts'

// ---- tuning ----
export const HAIR = {
  /** Lashes: alpha thinning (alpha^thin: higher = finer strands), cut-off without MSAA, colour, roughness. */
  lashThin: 1.8, lashCut: 0.35, lashRough: 0.42,
  /** Brows: alpha thinning and cut-off. */
  browThin: 1.3, browCut: 0.4,
  /** Card alpha below this is clear (the forge cards carry a faint haze that coverage would show as a dark band). */
  alphaFloor: 0.3,
  /** Arm hair (Ultra): cards per square metre of forearm skin, card size (m), lift off the skin (rad), the strand
   *  texture's strands per card, colour, which skin counts (weight on these bones), keep off the palm (bind-pose
   *  normal y below this = palm side). */
  armDensity: 60000, armMax: 1400, cardLength: 0.009, cardWidth: 0.004, cardLift: 0.25, strands: 4,
  armColor: 0x3a2a1e, armRough: 0.55, armOpacity: 1,
  armBones: /^(lowerarm|hand)_/, palmBelow: -0.25,
  tiers: ['ultra'] as TierName[],
}
// ----------------

/** A small RGBA strand texture: `n` thin, tapered, slightly wavy strands along v (alpha only matters). */
export function strandTexture(size = 64, n = HAIR.strands, seed = 3): Uint8Array<ArrayBuffer> {
  const px = new Uint8Array(size * size * 4)
  const rnd = (i: number) => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x) }
  for (let k = 0; k < n; k++) {
    const x0 = (k + 0.5) / n + (rnd(k) - 0.5) * 0.5 / n, len = 0.65 + rnd(k + 9) * 0.35, w = 0.6 + rnd(k + 17) * 0.6
    for (let y = 0; y < size; y++) {
      const v = y / (size - 1)
      if (v > len) continue
      const taper = 1 - v / len
      const cx = (x0 + Math.sin(v * 5 + k) * 0.03) * size
      for (let x = 0; x < size; x++) {
        const d = Math.abs(x + 0.5 - cx)
        const a = Math.max(0, 1 - d / (w * (0.4 + 0.6 * taper))) * Math.min(1, taper * 3)
        const i = (y * size + x) * 4
        px[i] = px[i + 1] = px[i + 2] = 255
        px[i + 3] = Math.max(px[i + 3], Math.round(a * 255))
      }
    }
  }
  return px
}

/** Pick `count` points on the triangles of a mesh, area-weighted by weight(triangle) (deterministic). */
export function scatter(P: ArrayLike<number>, index: ArrayLike<number>, weight: (t: number) => number, count: number, seed = 1): { tri: number; b: [number, number, number] }[] {
  const nt = index.length / 3, cum = new Float64Array(nt)
  let total = 0
  for (let t = 0; t < nt; t++) {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2]
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2]
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    total += area * Math.max(0, weight(t))
    cum[t] = total
  }
  const out: { tri: number; b: [number, number, number] }[] = []
  if (total <= 0) return out
  let s = seed >>> 0
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  for (let i = 0; i < count; i++) {
    const r = rnd() * total
    let lo = 0, hi = nt - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m }
    let u = rnd(), v = rnd()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    out.push({ tri: lo, b: [1 - u - v, u, v] })
  }
  return out
}

/** Total weighted area (m^2) of the triangles scatter() would use. */
export function weightedArea(P: ArrayLike<number>, index: ArrayLike<number>, weight: (t: number) => number): number {
  let total = 0
  for (let t = 0; t < index.length / 3; t++) {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2]
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2]
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]
    total += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * Math.max(0, weight(t))
  }
  return total
}

/** Thin the strands of an alpha-cut material: alpha^k before the test / coverage. */
function thin(m: THREE.Material, k: number, floor = HAIR.alphaFloor): void {
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r)
    s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', `diffuseColor.a = pow( smoothstep( ${floor.toFixed(3)}, 1.0, diffuseColor.a ), ${k.toFixed(2)} );\n#include <alphatest_fragment>`)
  }
  const key = m.customProgramCacheKey.bind(m)
  m.customProgramCacheKey = () => key() + '|thin' + k
}

/** Lashes and brows: anti-aliased cut-outs, finer lashes. Safe to call again. */
export function applyLashesBrows(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m.userData.bfHair) continue
      const sm = m as THREE.MeshStandardMaterial
      // with coverage instead of an alpha test the shadow pass would see the whole card: lashes and brows cast none
      if (m.name === 'fire_lashes' || m.name === 'fire_brows') mesh.castShadow = false
      if (m.name === 'fire_lashes') {
        m.userData.bfHair = true
        cutout(m, liveAa, HAIR.lashCut)
        thin(m, HAIR.lashThin)
        sm.roughness = HAIR.lashRough
      } else if (m.name === 'fire_brows') {
        m.userData.bfHair = true
        cutout(m, liveAa, HAIR.browCut)
        thin(m, HAIR.browThin)
      }
    }
  })
}

let strandTex: THREE.DataTexture | null = null

/** Ultra: hair cards on a skin mesh's forearms and backs of the hands, as a child skinned mesh. Returns it (or null). */
export function addArmHair(skin: THREE.SkinnedMesh, tier: TierName, t: Tracker, o = HAIR): THREE.SkinnedMesh | null {
  if (!o.tiers.includes(tier) || skin.userData.bfArmHair) return null
  const g = skin.geometry, pos = g.getAttribute('position'), nrm = g.getAttribute('normal')
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
  if (!pos || !nrm || !si || !sw || !g.index) return null
  const names = skin.skeleton.bones.map((b) => b.name)
  const n = pos.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), arm = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i)
    N[i * 3] = nrm.getX(i); N[i * 3 + 1] = nrm.getY(i); N[i * 3 + 2] = nrm.getZ(i)
    for (let k = 0; k < 4; k++) if (o.armBones.test(names[si.getComponent(i, k)] ?? '') && !/^(thumb|index|middle|ring|pinky)/.test(names[si.getComponent(i, k)] ?? '')) arm[i] += sw.getComponent(i, k)
  }
  const idx = g.index.array
  const weight = (tri: number) => {
    const a = idx[tri * 3], b = idx[tri * 3 + 1], c = idx[tri * 3 + 2]
    const w = Math.min(arm[a], arm[b], arm[c])
    const ny = (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) / 3
    return w > 0.5 && ny > o.palmBelow ? w * Math.min(1, (ny - o.palmBelow) * 2) : 0
  }
  const count = Math.min(o.armMax, Math.round(weightedArea(P, idx, weight) * o.armDensity))
  if (count < 1) return null
  const pts = scatter(P, idx, weight, count, 7)
  // hair lies toward the wrist / fingers: along the arm bones (bind pose), from elbow to hand
  const bindPos = (name: string) => {
    const i = names.indexOf(name)
    return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(skin.skeleton.boneInverses[i].clone().invert())
  }
  const toBind = skin.bindMatrixInverse
  const sideDir = (x: number, s: 'l' | 'r') => {
    const e = bindPos(`lowerarm_${s}`), h = bindPos(`hand_${s}`)
    if (!e || !h) return new THREE.Vector3(Math.sign(x), 0, 0)
    return h.applyMatrix4(toBind).sub(e.applyMatrix4(toBind)).normalize()
  }
  const dirL = sideDir(1, 'l'), dirR = sideDir(-1, 'r')
  const outP: number[] = [], outN: number[] = [], outUv: number[] = [], outI: number[] = [], outW: number[] = [], index: number[] = []
  let s = 99
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  const p = new THREE.Vector3(), nn = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3()
  for (const q of pts) {
    const a = idx[q.tri * 3], b = idx[q.tri * 3 + 1], c = idx[q.tri * 3 + 2]
    p.set(0, 0, 0); nn.set(0, 0, 0)
    ;[a, b, c].forEach((v, k) => { p.x += P[v * 3] * q.b[k]; p.y += P[v * 3 + 1] * q.b[k]; p.z += P[v * 3 + 2] * q.b[k]; nn.x += N[v * 3] * q.b[k]; nn.y += N[v * 3 + 1] * q.b[k]; nn.z += N[v * 3 + 2] * q.b[k] })
    nn.normalize()
    const dom = q.b[0] >= q.b[1] && q.b[0] >= q.b[2] ? a : q.b[1] >= q.b[2] ? b : c
    // which arm: the side the point is on (the figure faces +z, its left is +x)
    const d = p.x > 0 ? dirL : dirR
    along.copy(d).addScaledVector(nn, -d.dot(nn)).normalize()
    along.applyAxisAngle(nn, (rnd() - 0.5) * 0.7)
    across.crossVectors(nn, along).normalize()
    // lift the far end off the skin a little
    up.copy(along).multiplyScalar(Math.cos(o.cardLift)).addScaledVector(nn, Math.sin(o.cardLift))
    const len = o.cardLength * (0.7 + rnd() * 0.6), w = o.cardWidth * (0.7 + rnd() * 0.6)
    const base = outP.length / 3
    const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]
    for (const [cx, cy] of corners) {
      outP.push(p.x + across.x * cx * w + up.x * cy * len + nn.x * 0.0003, p.y + across.y * cx * w + up.y * cy * len + nn.y * 0.0003, p.z + across.z * cx * w + up.z * cy * len + nn.z * 0.0003)
      outN.push(nn.x, nn.y, nn.z)
      outUv.push(cx + 0.5, cy)
      for (let k = 0; k < 4; k++) { outI.push(si.getComponent(dom, k)); outW.push(sw.getComponent(dom, k)) }
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outI, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outW, 4))
  geo.setIndex(index)
  geo.computeBoundingSphere()
  if (!strandTex) {
    strandTex = new THREE.DataTexture(strandTexture(), 64, 64, THREE.RGBAFormat)
    strandTex.magFilter = THREE.LinearFilter
    strandTex.minFilter = THREE.LinearMipmapLinearFilter
    strandTex.generateMipmaps = true
    strandTex.needsUpdate = true
  }
  const mat = new THREE.MeshStandardMaterial({ color: o.armColor, roughness: o.armRough, map: strandTex, side: THREE.DoubleSide })
  mat.name = 'bf_arm_hair'
  cutout(mat, liveAa, 0.35)
  const mesh = new THREE.SkinnedMesh(geo, mat)
  mesh.name = skin.name + '_armhair'
  mesh.bind(skin.skeleton, skin.bindMatrix)
  mesh.frustumCulled = false
  mesh.castShadow = false
  skin.add(mesh)
  skin.userData.bfArmHair = true
  t.track(geo); t.track(mat); t.track(strandTex)
  return mesh
}

/** Free the shared strand texture (on leaving Blighthold). */
export function disposeFineHair(): void { strandTex?.dispose(); strandTex = null }
