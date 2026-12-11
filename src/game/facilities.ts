// Facility models in the base slots (plan Step 64): simple shapes built from boxes and tubes with vertex colours,
// all slots merged into one mesh (1 draw call, plus 1 for lit lamp glass and stove fires), rebuilt when the base changes. Work under way tonight shows a timber
// frame and a pile of planks. Steps 65-67 dress the Aid Post, Workshop and Kitchen up. Last Stand only.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { slotAt, slotSize, type BaseData, type FacilityId } from './base.ts'
import { NET } from './rules/trenchnet.ts'

const C = { wood: 0x6b5638, dark: 0x45382a, pale: 0x8f8264, cloth: 0x585a45, blanket: 0x4c4636, iron: 0x34372f, tin: 0x5a5e55, sack: 0x6d6248 }

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  g = g.index ? g.toNonIndexed() : g
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const k = 0.88 + ((i * 7919) % 11) / 60; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.deleteAttribute('uv')
  return g
}
/** A box w x h x d sitting on y, centred on (x, z). */
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y + h / 2, z); return paint(g, color)
}
/** An upright tube. */
const tube = (r: number, h: number, x: number, y: number, z: number, color: number) => {
  const g = new THREE.CylinderGeometry(r, r, h, 8, 1); g.translate(x, y + h / 2, z); return paint(g, color)
}

/** Lanterns: where each facility hangs its lamps (slot space x, z; the glass at y 1.35-1.5). */
const LAMPS: Partial<Record<FacilityId, [number, number][]>> = { aidPost: [[-1.95, -0.05], [1.95, -0.05]] }

/** One facility's shapes, in slot space (x along the trench, +z toward the back wall, floor at y = 0). */
function shapes(id: FacilityId, level: number): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = []
  switch (id) {
    case 'aidPost': // stretchers on trestles, a plain medical chest (no emblems), lantern posts (Step 65)
      for (const x of [-1, 0.6]) {
        p.push(box(1.9, 0.05, 0.55, x, 0.42, 0.0, C.cloth), box(0.04, 0.42, 0.5, x - 0.85, 0, 0, C.dark), box(0.04, 0.42, 0.5, x + 0.85, 0, 0, C.dark))
      }
      p.push(box(0.6, 0.45, 0.4, 1.4, 0, 0.08, C.pale), box(0.62, 0.06, 0.42, 1.4, 0.45, 0.08, C.wood))
      p.push(box(0.6, 0.03, 0.02, 1.4, 0.25, -0.13, C.iron), box(0.08, 0.06, 0.03, 1.4, 0.3, -0.135, C.iron)) // the chest's strap and hasp
      for (const [x, z] of LAMPS.aidPost!) p.push(box(0.05, 1.75, 0.05, x, 0, z + 0.06, C.dark), box(0.3, 0.04, 0.04, x, 1.72, z + 0.06, C.dark), box(0.14, 0.04, 0.14, x, 1.5, z, C.iron), box(0.15, 0.04, 0.15, x, 1.32, z, C.iron))
      if (level >= 2) p.push(box(0.4, 0.3, 0.3, 1.4, 0.51, 0.08, C.tin))
      if (level >= 3) p.push(box(1.9, 0.05, 0.55, -1, 1.1, 0.05, C.cloth), box(0.04, 1.1, 0.04, -1.9, 0, 0.25, C.dark), box(0.04, 1.1, 0.04, -0.1, 0, 0.25, C.dark))
      break
    case 'workshop': // a bench with a vice, tools on a board, sandbag ends
      p.push(box(2.2, 0.08, 0.6, 0, 0.85, 0.02, C.wood))
      for (const x of [-1.0, 1.0]) for (const z of [-0.22, 0.24]) p.push(box(0.07, 0.85, 0.07, x, 0, z, C.dark))
      p.push(box(0.18, 0.16, 0.14, 0.7, 0.93, -0.2, C.iron), box(1.6, 0.7, 0.04, 0, 1.0, 0.31, C.wood))
      for (const x of [-0.5, -0.2, 0.15]) p.push(box(0.05, 0.4, 0.03, x, 1.1, 0.28, C.iron))
      for (const x of [-1.55, 1.55]) for (let k = 0; k < 3; k++) p.push(box(0.5, 0.22, 0.35, x, k * 0.22, 0.05, C.sack, k * 0.2))
      if (level >= 2) p.push(box(0.5, 0.3, 0.35, -0.5, 0.93, 0.0, C.tin))
      if (level >= 3) p.push(tube(0.18, 0.5, 0.2, 0, -0.1, C.iron), box(0.8, 0.12, 0.5, 0.2, 0.5, -0.1, C.iron))
      break
    case 'kitchen': // a stove with a chimney, dixies, a crate of tins
      p.push(box(0.7, 0.55, 0.5, -0.25, 0, 0.05, C.iron), tube(0.06, 1.2, -0.45, 0.55, 0.2, C.iron))
      p.push(tube(0.15, 0.22, -0.1, 0.55, 0.0, C.tin), tube(0.13, 0.2, -0.42, 0.55, -0.05, C.tin))
      p.push(box(0.45, 0.35, 0.4, 0.45, 0, 0.08, C.wood))
      if (level >= 2) p.push(tube(0.16, 0.45, 0.45, 0.35, 0.08, C.dark)) // the rum jar
      if (level >= 3) p.push(box(0.45, 0.3, 0.4, 0.45, 0.8, 0.08, C.wood))
      break
    case 'bunks': // two-tier timber bunks with blankets, more of them each level
      for (let k = 0; k < level + 1 && k < 4; k++) {
        const x = -1.25 + k * 0.84
        for (const y of [0.3, 1.05]) p.push(box(0.72, 0.06, 0.6, x, y, 0, C.wood), box(0.66, 0.08, 0.5, x, y + 0.06, 0, C.blanket))
        p.push(box(0.05, 1.5, 0.05, x - 0.34, 0, -0.27, C.dark), box(0.05, 1.5, 0.05, x + 0.34, 0, -0.27, C.dark))
      }
      break
    case 'shelter': { // a corrugated sheet leaning from the wall over a bench
      const sheet = box(1.4, 0.03, 0.9, 0, 0, 0, C.tin); sheet.rotateX(-0.55); sheet.translate(0, 1.2, 0.0); p.push(sheet)
      p.push(box(1.2, 0.08, 0.32, 0, 0.42, 0.12, C.wood), box(0.06, 0.42, 0.3, -0.55, 0, 0.12, C.dark), box(0.06, 0.42, 0.3, 0.55, 0, 0.12, C.dark))
      for (let k = 0; k < level; k++) p.push(box(0.5, 0.08, 0.28, -0.35 + k * 0.35, 0.5, 0.12, C.blanket))
      break
    }
  }
  return p
}

/** Timber frame and planks: work under way tonight (`size`: how wide the slot is). */
function frame(size: 'small' | 'large'): THREE.BufferGeometry[] {
  const w = size === 'small' ? 1.4 : 3.2, p: THREE.BufferGeometry[] = []
  for (const x of [-w / 2, w / 2]) p.push(box(0.08, 1.6, 0.08, x, 0, -0.2, C.pale), box(0.08, 1.6, 0.08, x, 0, 0.25, C.pale))
  p.push(box(w, 0.07, 0.07, 0, 1.55, -0.2, C.pale), box(w, 0.07, 0.07, 0, 0.8, 0.25, C.pale))
  for (let k = 0; k < 4; k++) p.push(box(w * 0.55, 0.05, 0.2, -w * 0.1 + (k % 2) * 0.1, k * 0.05, 0.05, C.pale, (k % 2) * 0.08))
  return p
}

/** Lit lamp glass and stove fire (the glow mesh: plain colour, unlit, so it reads as light in the dark). */
function glows(id: FacilityId, level: number): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = []
  for (const [x, z] of LAMPS[id] ?? []) p.push(box(0.11, 0.14, 0.11, x, 1.36, z, 0xffcf80))
  if (id === 'kitchen' && level) p.push(box(0.22, 0.12, 0.02, -0.25, 0.12, -0.205, 0xff9a40))
  return p
}

export class FacilityModels {
  readonly mesh: THREE.Mesh
  /** Lamp glass and stove fires, one more draw call. */
  readonly glow: THREE.Mesh
  private key = ''

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))
    this.mesh.name = 'facilities'
    this.mesh.castShadow = false; this.mesh.receiveShadow = true
    this.mesh.visible = false
    scene.add(this.mesh)
    this.glow = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }))
    this.glow.name = 'facility-lamps'
    this.mesh.add(this.glow)
  }

  /** Rebuild for this base (does nothing when unchanged). `night`: work under way shows its frame. */
  show(b: BaseData, night: boolean): void {
    const key = JSON.stringify(b.slots) + night
    if (key === this.key) return
    this.key = key
    const parts: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = []
    b.slots.forEach((s, i) => {
      if (!s) return
      const [x, z] = slotAt(i)
      const here = [...(s.level ? shapes(s.id, s.level) : []), ...(s.next && night ? frame(slotSize(i)) : [])]
      for (const g of here) { g.translate(x, NET.floor, z); parts.push(g) }
      if (s.level) for (const g of glows(s.id, s.level)) { g.translate(x, NET.floor, z); lit.push(g) }
    })
    for (const [m, list] of [[this.mesh, parts], [this.glow, lit]] as [THREE.Mesh, THREE.BufferGeometry[]][]) {
      m.geometry.dispose()
      if (list.length) {
        const g = mergeGeometries(list)!
        g.computeVertexNormals(); g.computeBoundingSphere()
        m.geometry = g
      } else m.geometry = new THREE.BufferGeometry()
      m.visible = m === this.mesh ? m.visible : list.length > 0
      for (const g of list) g.dispose()
    }
  }
}
