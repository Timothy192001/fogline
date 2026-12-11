// Weapon racks (plan Step 26). Rules and places: rules/racks.ts. Each rack is a board of three weathered planks
// fixed to a trench wall, the gun hung on two pegs, and the gun's outline chalked round it (traced from the gun
// itself, so every rack's outline fits its own gun), all merged into one mesh: one draw call a rack.
import * as THREE from 'three'
import { buildGun, GUNS, type GunId } from './guns.ts'
import { bake } from './pickups.ts'
import { buildBayonet, buildClub, buildSpade } from './meleemodels.ts'
import { MELEE, MELEE_RACKS, meleeOffer, type MeleeId, type MeleeRack } from './rules/melee.ts'
import { RACKS, rackOffer, rackLabel, afterBuy, type RackSpot } from './rules/racks.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

/** What racks need of the gun viewmodel. */
export interface RackArmoury {
  readonly owned: readonly GunId[]
  readonly gun: { id: GunId }
  full(id: GunId): boolean
  refill(id: GunId): void
  takeGun(id: GunId, order: GunId[]): void
}

const FACE: Record<RackSpot['facing'], number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }

export class Racks {
  readonly spots: { def: RackSpot; at: THREE.Vector3; dir: THREE.Vector3 }[] = []
  readonly tools: { def: MeleeRack; at: THREE.Vector3; dir: THREE.Vector3 }[] = []

  /** `floorY(x, z)`: added to a spot's y where the rack hangs above open ground (the ruin). */
  constructor(scene: THREE.Scene, private audio: Audio, floorY: (s: RackSpot) => number) {
    const planks = [0x4e3b28, 0x5b4530, 0x544029].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }))
    const chalk = new THREE.MeshStandardMaterial({ color: 0xcfcabb, roughness: 1 })
    const peg = new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.85 })
    this.mats = { planks, chalk, peg }
    for (const def of RACKS.spots) {
      // the gun, barrel along the board (muzzle to the left)
      const gun = buildGun(def.gun).root
      gun.rotation.set(0, Math.PI / 2, 0)
      const root = this.board(gun, def, floorY(def), `rack-${def.gun}`)
      scene.add(root)
      const dir = new THREE.Vector3(Math.sin(FACE[def.facing]), 0, Math.cos(FACE[def.facing]))
      this.spots.push({ def, at: root.position.clone(), dir })
    }
    // Step 42: the melee weapons' boards
    const tools: Record<string, () => THREE.Object3D> = { bayonet: buildBayonet, club: buildClub, spade: buildSpade }
    for (const def of MELEE_RACKS) {
      const item = tools[def.id]()
      if (def.id === 'bayonet') item.rotation.set(0, Math.PI / 2, 0)
      else item.rotation.set(0, 0, Math.PI / 2)
      const root = this.board(item, def, 0, `rack-${def.id}`)
      scene.add(root)
      const dir = new THREE.Vector3(Math.sin(FACE[def.facing]), 0, Math.cos(FACE[def.facing]))
      this.tools.push({ def, at: root.position.clone(), dir })
    }
  }

  private mats: { planks: THREE.MeshStandardMaterial[]; chalk: THREE.MeshStandardMaterial; peg: THREE.MeshStandardMaterial }

  /** A board of three planks with `item` hung on two pegs and its outline chalked round it, baked to one mesh. */
  private board(item: THREE.Object3D, def: { x: number; y: number; z: number; facing: RackSpot['facing'] }, lift: number, name: string): THREE.Object3D {
    const { planks, chalk, peg } = this.mats
    const gun = item
    const root = new THREE.Group()
    const W = 1.25, H = 0.5
    // the board: three planks with gaps, two battens behind
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(W, H / 3 - 0.008, 0.022), planks[i])
      p.position.set(0, -H / 2 + H / 6 + i * (H / 3), 0.011)
      root.add(p)
    }
    for (const bx of [-0.45, 0.45]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, H + 0.06, 0.02), planks[0])
      b.position.set(bx, 0, -0.008)
      root.add(b)
    }
    // the item along the board, on two pegs
    const holder = new THREE.Group()
    holder.add(gun)
    holder.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(gun)
    gun.position.set(-(box.min.x + box.max.x) / 2, -(box.min.y + box.max.y) / 2, 0.09 - box.min.z)
    holder.updateMatrixWorld(true)
    root.add(holder)
    const len = box.max.x - box.min.x
    for (const px of [-len * 0.25, len * 0.22]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 6), peg)
      p.rotation.x = Math.PI / 2
      p.position.set(px, -(box.max.y - box.min.y) / 2 - 0.004, 0.065)
      root.add(p)
    }
    // the chalk outline: the gun's silhouette (top and bottom of its parts along its length), a little proud
    const pts = outline(holder, 26, 0.022)
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      const d = a.distanceTo(b)
      if (d < 1e-3) continue
      const s = new THREE.Mesh(new THREE.BoxGeometry(d + 0.008, 0.009, 0.002), chalk)
      s.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0.0235)
      s.rotation.z = Math.atan2(b.y - a.y, b.x - a.x)
      root.add(s)
    }
    bake(root, false)
    root.position.set(def.x, def.y + lift, def.z)
    root.rotation.y = FACE[def.facing]
    root.name = name
    return root
  }

  /** The melee racks (Step 42): take that weapon (paying its price); yours goes up on the rack in its place. */
  registerMelee(interact: Interact, has: () => MeleeId, take: (id: MeleeId) => void, spend: (cost: number, why: string) => boolean, open: (area: string) => boolean): void {
    for (const s of this.tools) {
      const id = s.def.id
      const name = MELEE[id].name.toLowerCase()
      interact.add({
        id: `rack-${id}`, at: s.at, button: id === 'spade' ? 'TAKE' : 'BUY',
        inReach: (p) => {
          const dx = p.x - s.at.x, dz = p.z - s.at.z
          const front = dx * s.dir.x + dz * s.dir.z, side = Math.abs(dx * s.dir.z - dz * s.dir.x)
          return front > 0 && front < 1.5 && side < 1.0 && p.y > s.at.y - 1.75 && p.y < s.at.y - 0.4
        },
        enabled: () => open(s.def.area),
        label: () => {
          const o = meleeOffer(id, has())
          if (o.kind === 'have') return `${MELEE[id].name}: carried`
          const verb = o.cost > 0 ? 'buy' : 'take'
          return o.drops ? `${verb} the ${name} (leaves the ${MELEE[o.drops].name.toLowerCase()})` : `${verb} the ${name}`
        },
        cost: () => { const o = meleeOffer(id, has()); return o.kind === 'take' ? o.cost : 0 },
        use: () => {
          const o = meleeOffer(id, has())
          if (o.kind === 'have') return `You already carry the ${name}`
          if (o.cost > 0 && !spend(o.cost, `rack ${id}`)) { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${o.cost} needed` }
          take(id)
          this.audio.play(id === 'bayonet' ? 'bolt_back' : 'thud_wood', { volume: 0.8, group: 'effects', rate: id === 'bayonet' ? 1.3 : 1 })
          return `${MELEE[id].name} ${o.cost > 0 ? 'bought' : 'taken'}` + (id === 'bayonet' ? ' (fixed on the rifle)' : '')
        },
      })
    }
  }

  /** Buy with the use key. `open(area)`: is that part of the map open yet? */
  register(interact: Interact, vm: RackArmoury, spend: (cost: number, why: string) => boolean, open: (area: string) => boolean, carry: () => number = () => RACKS.carry): void {
    for (const s of this.spots) {
      const g = s.def.gun
      const name = GUNS[g].name.charAt(0).toLowerCase() + GUNS[g].name.slice(1)
      const offer = () => rackOffer(g, vm.owned, vm.gun.id, vm.full(g), carry())
      interact.add({
        id: `rack-${g}`, at: s.at, button: 'BUY',
        // in front of the board, standing on the floor below it (not reaching over the wall from behind)
        inReach: (p) => {
          const dx = p.x - s.at.x, dz = p.z - s.at.z
          const front = dx * s.dir.x + dz * s.dir.z, side = Math.abs(dx * s.dir.z - dz * s.dir.x)
          return front > 0 && front < 1.5 && side < 1.0 && p.y > s.at.y - 1.75 && p.y < s.at.y - 0.4
        },
        enabled: () => open(s.def.area),
        label: () => rackLabel(name, offer()),
        cost: () => offer().cost,
        use: () => {
          const o = offer()
          if (o.kind === 'full') return 'Ammunition already full'
          if (!spend(o.cost, `rack ${g}`)) { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${o.cost} needed` }
          this.audio.play('clip', { volume: 0.9, group: 'effects' })
          if (o.kind === 'ammo') {
            vm.refill(g)
            this.audio.play('shell', { volume: 0.6, group: 'effects', rate: 0.8 })
            return `${GUNS[g].name}: full load`
          }
          vm.takeGun(g, afterBuy(vm.owned, vm.gun.id, g, carry()))
          this.audio.play('bolt_back', { volume: 0.8, group: 'effects', rate: 0.8 })
          return o.drops ? `${GUNS[g].name} bought (${GUNS[o.drops].name.toLowerCase()} dropped at your feet)` : `${GUNS[g].name} bought`
        },
      })
    }
  }
}

/** The silhouette of everything under `node`, in node's space (x along, y up), as a closed loop: the top edge
 *  left to right, then the bottom edge back, from `bins` slices along x, pushed out by `pad`. */
function outline(node: THREE.Object3D, bins: number, pad: number): THREE.Vector2[] {
  node.updateWorldMatrix(true, true)
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert()
  const v = new THREE.Vector3()
  // every triangle as its x span and y span (a long barrel has vertices only at its ends: its triangles
  // still cover every slice between them)
  const tris: [number, number, number, number][] = []
  node.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)
    const p = m.geometry.getAttribute('position'), idx = m.geometry.getIndex()
    const n = idx ? idx.count : p.count
    for (let i = 0; i + 2 < n; i += 3) {
      let ax = Infinity, bx = -Infinity, ay = Infinity, by = -Infinity
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(M)
        ax = Math.min(ax, v.x); bx = Math.max(bx, v.x); ay = Math.min(ay, v.y); by = Math.max(by, v.y)
      }
      tris.push([ax, bx, ay, by])
    }
  })
  let x0 = Infinity, x1 = -Infinity
  for (const t of tris) { x0 = Math.min(x0, t[0]); x1 = Math.max(x1, t[1]) }
  const top = new Array(bins).fill(-Infinity), bot = new Array(bins).fill(Infinity)
  const bin = (x: number) => Math.min(bins - 1, Math.max(0, Math.floor(((x - x0) / (x1 - x0)) * bins)))
  for (const [ax, bx, ay, by] of tris) for (let b = bin(ax); b <= bin(bx); b++) { top[b] = Math.max(top[b], by); bot[b] = Math.min(bot[b], ay) }
  // fill empty slices from their neighbours
  for (let b = 0; b < bins; b++) if (!isFinite(top[b])) { top[b] = top[b - 1] ?? 0; bot[b] = bot[b - 1] ?? 0 }
  const out: THREE.Vector2[] = []
  const w = (x1 - x0) / bins
  out.push(new THREE.Vector2(x0 - pad, (top[0] + bot[0]) / 2))
  for (let b = 0; b < bins; b++) out.push(new THREE.Vector2(x0 + (b + 0.5) * w, top[b] + pad))
  out.push(new THREE.Vector2(x1 + pad, (top[bins - 1] + bot[bins - 1]) / 2))
  for (let b = bins - 1; b >= 0; b--) out.push(new THREE.Vector2(x0 + (b + 0.5) * w, bot[b] - pad))
  return out
}
