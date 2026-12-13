// Blighthold weapons for holding (Step 34): stand-in models for each weapon family, built from primitives, each with
// the grips a hand closes round. Phase E (Steps 70+) replaces the models; the grip data stays the contract:
//   at     the middle of the grip, in the weapon's own space (m)
//   axis   along the grip, the way the index finger side of the fist faces (pinky -> index)
//   palm   from the palm toward the grip (the side the hand comes from is -palm)
//   r      grip radius (m), len: how long the gripped part is
//   style  how the fingers close: wrap (round it), hook (three fingers on a bowstring), trigger (index along the
//          stock), cradle (under a fore-end, not closed over the top), fist (through straps)
// Loadouts pair a right-hand weapon with what the left hand holds (a shield, a torch, the same spear...).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type GripStyle = 'wrap' | 'hook' | 'trigger' | 'cradle' | 'fist'
export interface Grip { at: THREE.Vector3; axis: THREE.Vector3; palm: THREE.Vector3; r: number; len: number; style: GripStyle }
export type WeaponId = 'sword' | 'axe' | 'spear' | 'bow' | 'crossbow' | 'shield' | 'torch'
export interface Weapon { id: WeaponId; object: THREE.Group; grips: { r?: Grip; l?: Grip }; /** blade base / tip (weapon space) for hits */ edge?: [THREE.Vector3, THREE.Vector3] }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

// ---- tuning: sizes (m) ----
export const ARMS = {
  sword: { grip: 0.11, gripR: 0.016, blade: 0.78, bladeW: 0.045 },
  axe: { haft: 0.72, haftR: 0.018, headW: 0.16 },
  spear: { shaft: 2.1, shaftR: 0.016, gripR: 0.62, gripL: 0.55 },
  bow: { stave: 1.5, gripR: 0.019, brace: 0.16, draw: 0.05 },
  crossbow: { stock: 0.7, gripR: 0.017, prod: 0.62 },
  shield: { radius: 0.32, handleR: 0.013 },
  torch: { len: 0.5, r: 0.02 },
}
// ----------------

function mats() {
  return {
    steel: new THREE.MeshStandardMaterial({ name: 'w_steel', color: 0xbfc4c8, metalness: 1, roughness: 0.32 }),
    iron: new THREE.MeshStandardMaterial({ name: 'w_iron', color: 0x6c6a66, metalness: 0.9, roughness: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ name: 'w_wood', color: 0x6b4a2e, roughness: 0.75 }),
    leather: new THREE.MeshStandardMaterial({ name: 'w_leather', color: 0x3a2516, roughness: 0.7 }),
    string: new THREE.MeshStandardMaterial({ name: 'w_string', color: 0xd8d0b8, roughness: 0.9 }),
    pitch: new THREE.MeshStandardMaterial({ name: 'w_pitch', color: 0x1c140e, roughness: 0.95, emissive: 0x6a2a08, emissiveIntensity: 0.6 }),
  }
}

const cyl = (r: number, l: number, m: THREE.Material, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg), m)
const box = (x: number, y: number, z: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m)
const put = (g: THREE.Group, o: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o }

/** Step 53: one mesh per material (a sword's blade, guard and pommel are one draw, not three). */
function mergeByMaterial(g: THREE.Group): void {
  const by = new Map<THREE.Material, THREE.Mesh[]>()
  for (const o of g.children) { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) by.set(m.material, [...(by.get(m.material) ?? []), m]) }
  for (const [mat, list] of by) {
    if (list.length < 2) continue
    const geos = list.map((m) => { m.updateMatrix(); const q = (m.geometry.index ? m.geometry : m.geometry.toNonIndexed()).clone().applyMatrix4(m.matrix); m.geometry.dispose(); m.removeFromParent(); return q })
    const merged = mergeGeometries(geos.every((q) => q.index) ? geos : geos.map((q) => q.index ? q.toNonIndexed() : q))
    for (const q of geos) q.dispose()
    if (merged) g.add(new THREE.Mesh(merged, mat))
  }
}

/** Build a stand-in weapon. Every weapon stands along +y, the hand's grip at its origin side. */
export function buildWeapon(id: WeaponId): Weapon {
  const m = mats(), g = new THREE.Group()
  g.name = 'weapon_' + id
  let grips: Weapon['grips'] = {}, edge: Weapon['edge']
  switch (id) {
    case 'sword': {
      const s = ARMS.sword
      put(g, cyl(s.gripR, s.grip, m.leather), 0, 0, 0)
      put(g, new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), m.steel), 0, -s.grip / 2 - 0.02, 0)
      put(g, box(0.2, 0.022, 0.03, m.steel), 0, s.grip / 2 + 0.011, 0)
      put(g, box(s.bladeW, s.blade, 0.007, m.steel), 0, s.grip / 2 + 0.022 + s.blade / 2, 0)
      // the edge leads with the knuckles: the palm comes at the grip from -x
      grips = { r: { at: V(0, 0, 0), axis: V(0, 1, 0), palm: V(1, 0, 0), r: s.gripR, len: s.grip, style: 'wrap' } }
      edge = [V(0, s.grip / 2 + 0.05, 0), V(0, s.grip / 2 + 0.022 + s.blade, 0)]
      break
    }
    case 'axe': {
      const s = ARMS.axe
      put(g, cyl(s.haftR, s.haft, m.wood), 0, s.haft / 2 - 0.08, 0)
      const head = box(s.headW, 0.09, 0.022, m.iron); put(g, head, -s.headW / 2 + 0.02, s.haft - 0.14, 0)
      put(g, box(0.012, 0.15, 0.024, m.steel), -s.headW + 0.02, s.haft - 0.14, 0)
      grips = { r: { at: V(0, 0, 0), axis: V(0, 1, 0), palm: V(1, 0, 0), r: s.haftR, len: 0.12, style: 'wrap' } }
      edge = [V(-s.headW, s.haft - 0.2, 0), V(-s.headW, s.haft - 0.08, 0)]
      break
    }
    case 'spear': {
      const s = ARMS.spear
      put(g, cyl(s.shaftR, s.shaft, m.wood), 0, s.shaft / 2 - s.gripR, 0)
      put(g, new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.28, 4), m.steel), 0, s.shaft - s.gripR + 0.14, 0)
      // two hands on the shaft, the left nearer the head, both palms from -x
      grips = {
        r: { at: V(0, 0, 0), axis: V(0, 1, 0), palm: V(1, 0, 0), r: s.shaftR, len: 0.1, style: 'wrap' },
        l: { at: V(0, s.gripL - s.gripR, 0), axis: V(0, 1, 0), palm: V(1, 0, 0), r: s.shaftR, len: 0.1, style: 'wrap' },
      }
      edge = [V(0, s.shaft - s.gripR - 0.1, 0), V(0, s.shaft - s.gripR + 0.28, 0)]
      break
    }
    case 'bow': {
      // held in the left hand; the right hand's three fingers on the string. Stave along +y, the archer at -z
      const s = ARMS.bow
      const curve = new THREE.CatmullRomCurve3([V(0, -s.stave / 2, -0.06), V(0, -0.2, 0.01), V(0, 0, 0.03), V(0, 0.2, 0.01), V(0, s.stave / 2, -0.06)])
      put(g, new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.013, 6), m.wood), 0, 0, 0)
      put(g, cyl(s.gripR, 0.1, m.leather), 0, 0, 0.03)
      const nock = V(0, 0, 0.03 - s.brace - s.draw)
      // the string: two thin tubes from the tips to the nock
      for (const end of [V(0, -s.stave / 2, -0.06), V(0, s.stave / 2, -0.06)]) put(g, new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(end, nock), 1, 0.0015, 4), m.string), 0, 0, 0)
      grips = {
        l: { at: V(0, 0, 0.03), axis: V(0, 1, 0), palm: V(0, 0, 1), r: s.gripR, len: 0.1, style: 'wrap' },
        r: { at: nock.clone().add(V(0, -0.01, 0)), axis: V(0, -1, 0), palm: V(0, 0, 1), r: 0.003, len: 0.06, style: 'hook' },
      }
      break
    }
    case 'crossbow': {
      // stock along +y (pointing forward when held); the right hand round the grip under the lath, the left under the fore-end
      const s = ARMS.crossbow
      put(g, box(0.05, s.stock, 0.06, m.wood), 0, s.stock / 2 - 0.12, 0)
      put(g, box(s.prod, 0.03, 0.03, m.iron), 0, s.stock - 0.16, 0.02)
      grips = {
        r: { at: V(0, 0, -0.04), axis: V(0, 1, 0), palm: V(1, 0, 0), r: s.gripR, len: 0.1, style: 'trigger' },
        l: { at: V(0, 0.27, -0.02), axis: V(0, 1, 0), palm: V(0, 0, 1), r: 0.03, len: 0.1, style: 'cradle' },
      }
      put(g, cyl(s.gripR, 0.1, m.wood), 0, 0, -0.04)
      break
    }
    case 'shield': {
      // a round centre-grip shield: the face toward +z (away from the holder), a bar behind the boss
      const s = ARMS.shield
      put(g, cyl(s.radius, 0.018, m.wood, 28), 0, 0, 0.05, Math.PI / 2)
      put(g, new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.iron), 0, 0, 0.06, Math.PI / 2)
      put(g, cyl(s.handleR, 0.13, m.leather), 0, 0, 0)
      grips = { l: { at: V(0, 0, 0), axis: V(0, 1, 0), palm: V(0, 0, 1), r: s.handleR, len: 0.1, style: 'wrap' } }
      break
    }
    case 'torch': {
      const s = ARMS.torch
      put(g, cyl(s.r, s.len, m.wood, 8), 0, s.len / 2 - 0.1, 0)
      put(g, cyl(s.r * 1.6, 0.1, m.pitch, 8), 0, s.len - 0.08, 0)
      grips = { l: { at: V(0, 0, 0), axis: V(0, 1, 0), palm: V(1, 0, 0), r: s.r, len: 0.1, style: 'wrap' } }
      break
    }
  }
  mergeByMaterial(g)
  g.traverse((o) => { o.castShadow = true })
  return { id, object: g, grips, edge }
}

/** What the hands hold: the right-hand weapon (or the bow, held left) and the left hand's item. */
export interface Loadout { id: string; right: WeaponId; left?: WeaponId }
export const LOADOUTS: Loadout[] = [
  { id: 'sword', right: 'sword' },
  { id: 'sword_shield', right: 'sword', left: 'shield' },
  { id: 'sword_torch', right: 'sword', left: 'torch' },
  { id: 'axe', right: 'axe' },
  { id: 'spear', right: 'spear' },
  { id: 'bow', right: 'bow' },
  { id: 'crossbow', right: 'crossbow' },
]
export const loadoutById = (id: string | null): Loadout => LOADOUTS.find((l) => l.id === id) ?? LOADOUTS[0]

/** Dispose a built weapon's geometries and materials. */
export function disposeWeapon(w: Weapon): void {
  w.object.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.geometry) return
    m.geometry.dispose()
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose()
  })
  w.object.removeFromParent()
}
