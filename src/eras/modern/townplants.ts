// Realism stage 15 (B5): green round Ridgeway, so a night out there reads like the edge of a wood and not a car
// park on a plain. A dark forest floor past the town edge; a belt of tall, straight-trunked trees round it (pines
// and broadleaves, a few more on the playing field); long grass and weeds on the field, along the verges and out in
// the trees, swaying in the wind. Everything is instanced: one draw call per kind (grass, pines, broadleaves).
// Counts follow the quality tier.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tracker } from '../../genre/track.ts'
import { BLOCKS, blockRect, TOWN } from './ridgeway.ts'

/** Tim: how much green, per quality tier (multiplier), and where. */
export const TOWN_PLANTS = {
  tier: { low: 0.35, medium: 1, high: 1.5 } as Record<string, number>,
  grass: { field: 1700, verge: 900, wood: 2600 },
  trees: { wood: 420, field: 12 },
  /** The wood: from the town edge (m from the middle) out to here. */
  woodFrom: 83, woodTo: 150,
  floor: 0x232a1c,
  wind: 0.12,
}

const WIND = { uPlantT: { value: 0 }, uPlantAmp: { value: TOWN_PLANTS.wind } }

type Rgb = [number, number, number]
function shade(g: THREE.BufferGeometry, col: (x: number, y: number) => Rgb): void {
  const p = g.attributes.position, c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const [r, gg, b] = col(p.getX(i), p.getY(i)); c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
}

/** Blades on a card: an alpha texture of thin tapering strokes. */
function bladeTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const g = c.getContext('2d')!
  let s = 9
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  g.fillStyle = '#fff'
  for (let i = 0; i < 46; i++) {
    const x = 6 + r() * 116, h = 50 + r() * 76, lean = (r() - 0.5) * 34, w = 1.6 + r() * 2.4
    g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.5, x + lean, 128 - h); g.quadraticCurveTo(x + lean * 0.3 + w * 0.4, 128 - h * 0.5, x + w, 128); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 4
  return t
}

/** Three crossed cards. */
function cards(w: number, h: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(w, h, 1, 2); g.translate(0, h / 2, 0); g.rotateY(i * Math.PI / 3); parts.push(g) }
  const g = mergeGeometries(parts, false)!
  for (const p of parts) p.dispose()
  // normals straight up: a tuft is lit like the ground it grows from, not as black cut-outs against it
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  shade(g, (_x, y) => { const k = y / h; return [0.16 + 0.3 * k, 0.2 + 0.34 * k, 0.1 + 0.16 * k] }) // dark at the roots, lit at the tips
  return g
}

/** A tall pine: a long bare trunk and dark tiers high up. */
function pine(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.16, 0.3, 15, 7).translate(0, 7.5, 0)]
  for (let i = 0; i < 4; i++) parts.push(new THREE.ConeGeometry(2.1 - i * 0.42, 3 - i * 0.35, 8, 1, true).translate(0, 9 + i * 1.55, 0))
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()), false)!
  for (const p of parts) p.dispose()
  g.computeVertexNormals()
  shade(g, (x, y) => Math.hypot(x, 0) < 0.35 && y < 8.6 ? [0.32 + 0.04 * y / 8, 0.27, 0.22] : [0.11 + 0.05 * (y - 8) / 6, 0.17 + 0.07 * (y - 8) / 6, 0.1])
  return g
}

/** A broadleaf: a straight trunk, a fork and a lumpy crown. */
function broadleaf(): THREE.BufferGeometry {
  let s = 41
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.2, 0.36, 9, 7).translate(0, 4.5, 0)]
  for (const a of [0.4, 2.5, 4.4]) parts.push(new THREE.CylinderGeometry(0.07, 0.13, 3.2, 5).translate(0, 1.6, 0).rotateZ(0.5).rotateY(a).translate(0, 8.2, 0))
  for (let i = 0; i < 6; i++) {
    const g = new THREE.IcosahedronGeometry(1.5 + r() * 0.8, 0) // 20 triangles a lump: a night silhouette, not a close-up
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) { const f = 0.85 + r() * 0.3; p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * 0.8, p.getZ(k) * f) }
    const a = r() * 6.28, d = i === 0 ? 0 : 1.4 + r() * 0.8
    g.translate(Math.cos(a) * d, 10 + r() * 2.2 + (i === 0 ? 1 : 0), Math.sin(a) * d)
    parts.push(g)
  }
  const g = mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p), false)!
  for (const p of parts) p.dispose()
  g.computeVertexNormals()
  shade(g, (x, y, ) => y < 8.4 && Math.hypot(x, 0) < 0.4 ? [0.34, 0.29, 0.23] : [0.12 + 0.04 * (y - 8) / 5, 0.19 + 0.06 * (y - 8) / 5, 0.09])
  return g
}

/** Sway the tops in the wind (instanced; the higher, the more). */
function sway(m: THREE.Material, stiff: number, flatLit = false): void {
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, rr) => {
    prev.call(m, sh, rr)
    sh.uniforms.uPlantT = WIND.uPlantT; sh.uniforms.uPlantAmp = WIND.uPlantAmp
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPlantT, uPlantAmp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 ip = instanceMatrix[3].xyz;
          float ph = uPlantT * 1.3 + ip.x * 0.21 + ip.z * 0.17;
          float w = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.3 + sin(ph * 5.1) * 0.1;
          float k = uPlantAmp * transformed.y * transformed.y * ${stiff.toFixed(3)};
          transformed.x += w * k; transformed.z += cos(ph * 0.8) * k * 0.5;
        }`)
    // grass: both faces lit as the ground is (a back face would otherwise flip the normal down and go black)
    if (flatLit) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
  }
  m.customProgramCacheKey = () => `town-plant-${stiff}-${flatLit}`
}

export class TownPlants {
  private time = 0

  constructor(t: Tracker, root: THREE.Object3D, tier: string) {
    const P = TOWN_PLANTS, mul = P.tier[tier] ?? 1
    let s = 17
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3()
    const at = (x: number, z: number, yaw: number, sxz: number, sy: number): THREE.Matrix4 => {
      q.setFromEuler(e.set((r() - 0.5) * 0.06, yaw, (r() - 0.5) * 0.06))
      return m4.compose(v.set(x, 0, z), q, sc.set(sxz, sy, sxz)).clone()
    }
    const half = TOWN.size / 2
    // the forest floor past the town's paving, out to where the fog closes in (no sky showing under its edge)
    const floor = new THREE.Mesh(t.track(new THREE.PlaneGeometry(1100, 1100)), t.track(new THREE.MeshStandardMaterial({ color: P.floor, roughness: 1 })))
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.03; floor.receiveShadow = true; floor.name = 'forest-floor'
    root.add(floor)
    // the far treeline: a ring inside the camera's reach with a ragged top, lost in the fog (fog colour by night or day)
    const ring = new THREE.CylinderGeometry(330, 330, 1, 720, 1, true)
    const rp = ring.attributes.position
    for (let i = 0; i < rp.count; i++) {
      if (rp.getY(i) < 0) { rp.setY(i, -2); continue }
      const a = Math.atan2(rp.getZ(i), rp.getX(i))
      rp.setY(i, 24 + Math.sin(a * 23) * 3 + Math.sin(a * 61 + 1.3) * 2 + (i % 2 ? r() * 9 : r() * 3)) // crowns and gaps
    }
    const line = new THREE.Mesh(t.track(ring), t.track(new THREE.MeshBasicMaterial({ color: 0x0c0f0b, side: THREE.BackSide })))
    line.name = 'far-treeline'; line.frustumCulled = false
    root.add(line)
    const inWood = (): [number, number] => {
      for (;;) {
        const x = (r() * 2 - 1) * P.woodTo, z = (r() * 2 - 1) * P.woodTo
        if (Math.max(Math.abs(x), Math.abs(z)) > P.woodFrom) return [x, z]
      }
    }
    // trees
    const pines: THREE.Matrix4[] = [], broad: THREE.Matrix4[] = []
    for (let i = 0; i < Math.round(P.trees.wood * mul); i++) {
      const [x, z] = inWood(), k = 0.8 + r() * 0.45
      ;(r() < 0.55 ? pines : broad).push(at(x, z, r() * 6.28, k, k * (0.85 + r() * 0.35)))
    }
    const field = blockRect(BLOCKS.find((b) => b.id === 'lot-se')!)
    for (let i = 0; i < Math.round(P.trees.field * Math.min(1, mul)); i++) { // along the field's far edges
      const side = r() < 0.5, f = r()
      const x = side ? field.x1 - 2 - r() * 2 : field.x0 + f * (field.x1 - field.x0), z = side ? field.z0 + f * (field.z1 - field.z0) : field.z1 - 2 - r() * 2
      broad.push(at(x, z, r() * 6.28, 0.9, 0.9 + r() * 0.2))
    }
    const bark = (): THREE.MeshStandardMaterial => t.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }))
    const inst = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean): void => {
      if (!list.length) return
      const m = new THREE.InstancedMesh(t.track(geo), mat, list.length)
      list.forEach((x, i) => m.setMatrixAt(i, x))
      m.computeBoundingSphere(); m.castShadow = cast; m.receiveShadow = true; m.name = name
      root.add(m)
    }
    const pm = bark(), bm = bark(); sway(pm, 0.0012); sway(bm, 0.0016)
    inst('pines', pine(), pm, pines, tier === 'high')
    inst('broadleaves', broadleaf(), bm, broad, tier === 'high')
    // grass: the playing field, the verges round each block, and long grass in the wood
    const grass: THREE.Matrix4[] = []
    const tuft = (x: number, z: number, big: number): void => { const k = (0.6 + r() * 0.6) * big; grass.push(at(x, z, r() * 6.28, k, k * (0.7 + r() * 0.7))) }
    for (let i = 0; i < Math.round(P.grass.field * mul); i++) tuft(field.x0 + 1 + r() * (field.x1 - field.x0 - 2), field.z0 + 1 + r() * (field.z1 - field.z0 - 2), 1)
    for (let i = 0; i < Math.round(P.grass.verge * mul); i++) {
      const b = BLOCKS[Math.floor(r() * BLOCKS.length)], R = blockRect(b), sd = Math.floor(r() * 4), f = r(), d = 0.3 + r() * 1.1
      const x = sd < 2 ? R.x0 + f * (R.x1 - R.x0) : sd === 2 ? R.x0 + d : R.x1 - d
      const z = sd < 2 ? (sd === 0 ? R.z0 + d : R.z1 - d) : R.z0 + f * (R.z1 - R.z0)
      if (b.id === 'holdfast' && Math.abs(x) < 4) continue // keep the gate clear
      tuft(x, z, 0.8)
    }
    for (let i = 0; i < Math.round(P.grass.wood * mul); i++) {
      const [x, z] = inWood()
      if (Math.max(Math.abs(x), Math.abs(z)) < half + 0.5) continue
      tuft(x, z, 1.35)
    }
    const gm = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8a9a6a, roughness: 1, side: THREE.DoubleSide, alphaMap: t.track(bladeTexture()), alphaTest: 0.45, alphaToCoverage: true }))
    sway(gm, 0.35, true)
    inst('grass', cards(1.0, 0.7), gm, grass, false)
  }

  update(dt: number): void { this.time += dt; WIND.uPlantT.value = this.time }
}
