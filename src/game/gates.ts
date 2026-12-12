// Gates you buy open (plan Step 22). Rules: rules/gates.ts. Here: what a gate looks like (a plank barrier
// across the trench), the box that stops you walking through it, buying it with the use key, and the planks
// falling flat when it opens. Which gates are open lasts for the current game only.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GATES, GateState, type GateDef } from './rules/gates.ts'
import { T, type MapBuild } from './map.ts'
import { NET } from './rules/trenchnet.ts'
import type { Box } from '../engine/collide.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

interface Built { def: GateDef; root: THREE.Group; panel: THREE.Mesh; box: Box; fallT: number }

export class Gates {
  readonly state = new GateState()
  private built: Built[] = []

  constructor(scene: THREE.Scene, private map: MapBuild, private audio: Audio) {
    for (const def of GATES.list) {
      if (def.kind === 'wire') continue // the ruin's coil: ruin.ts
      const root = new THREE.Group()
      const acrossBack = def.facing === 'z' // across a trench running back (the communication trench)
      root.position.set(def.x, def.y ?? (acrossBack ? NET.floor - 0.06 : T.floor), def.z ?? 0)
      if (acrossBack) root.rotation.y = Math.PI / 2 // its width along x; it topples back into that trench
      // the barrier: upright boards across the trench, two battens and a brace, hinged at its foot (west side)
      const parts: THREE.BufferGeometry[] = []
      const w = def.w ?? (acrossBack ? 2 * NET.half + 0.3 : T.back - T.front + 0.3), h = 2.05
      for (let z = -w / 2 + 0.11; z < w / 2; z += 0.23) {
        const g = new THREE.BoxGeometry(0.045, h - Math.random() * 0.12, 0.21)
        g.translate(0, (h - Math.random() * 0.12) / 2, z)
        parts.push(g)
      }
      for (const y of [0.45, 1.6]) { const g = new THREE.BoxGeometry(0.05, 0.12, w); g.translate(0.045, y, 0); parts.push(g) }
      const brace = new THREE.BoxGeometry(0.05, 0.1, 1.55)
      brace.rotateX(0.72); brace.translate(0.045, 1.03, 0); parts.push(brace)
      // pivot at the bottom west edge: the panel falls flat away from the open side
      const geo = mergeGeometries(parts)
      geo.translate(0.04, 0, 0)
      const panel = new THREE.Mesh(geo, map.mats.wood)
      panel.castShadow = true
      panel.receiveShadow = true
      panel.name = `gate-${def.id}`
      root.add(panel)
      scene.add(root)
      const z = def.z ?? 0
      const box: Box = acrossBack
        ? { minX: def.x - w / 2, maxX: def.x + w / 2, minZ: z - 0.16, maxZ: z + 0.12, top: 6 }
        : { minX: def.x - 0.12, maxX: def.x + 0.16, minZ: T.front - 0.6, maxZ: T.back + 0.6, top: 6 }
      map.walk.boxes.push(box)
      this.built.push({ def, root, panel, box, fallT: -1 })
    }
  }

  /** Buyable from either side: hold nothing, just press use with the Pay. */
  register(interact: Interact, spend: (cost: number, why: string) => boolean): void {
    for (const b of this.built) {
      interact.add({
        id: `gate-${b.def.id}`, at: new THREE.Vector3(b.def.x, T.duck, b.def.z ?? 0), button: 'BUY',
        inReach: b.def.facing === 'z'
          ? (p) => Math.abs(p.x - b.def.x) < 1.3 && Math.abs(p.z - (b.def.z ?? 0)) < 1.9 && p.y < T.step + 0.5 && p.y > (b.def.y ?? -9) - 1
          : (p) => Math.abs(p.x - b.def.x) < 1.8 && p.z > T.front - 0.2 && p.z < T.back + 0.2 && p.y < T.step + 0.5,
        enabled: () => !this.state.openGates.has(b.def.id),
        label: () => b.def.label,
        cost: () => b.def.cost,
        use: () => {
          const r = this.state.open(b.def.id, spend)
          if (r === 'poor') { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${b.def.cost} needed` }
          if (r === 'opened') { this.fall(b); return 'The way is open' }
        },
      })
    }
  }

  private fall(b: Built): void {
    b.fallT = 0
    const i = this.map.walk.boxes.indexOf(b.box)
    if (i >= 0) this.map.walk.boxes.splice(i, 1)
    const at = b.root.position.clone().setY(T.duck + 1)
    this.audio.play('drag', { at, volume: 0.9, ref: 6, cap: 'gate' })
  }

  update(dt: number): void {
    for (const b of this.built) {
      if (b.fallT < 0 || b.fallT > 2) continue
      b.fallT += dt
      const u = Math.min(1, b.fallT / 0.85)
      b.panel.rotation.z = (Math.PI / 2) * 0.96 * u * u // toppling: slow, then fast
      if (u >= 1 && b.fallT - dt < 0.85) this.audio.play('thud', { at: b.root.position.clone().setY(T.duck + 0.3), volume: 1, ref: 6, rate: 0.7 })
    }
  }

  /** Last Stand (Step 59): no Pay there, so every gate is already down (no sound, already fallen). */
  openAll(): void {
    for (const b of this.built) {
      if (this.state.openGates.has(b.def.id)) continue
      this.state.open(b.def.id, () => true)
      b.fallT = 9; b.panel.rotation.z = (Math.PI / 2) * 0.96
      const i = this.map.walk.boxes.indexOf(b.box)
      if (i >= 0) this.map.walk.boxes.splice(i, 1)
    }
  }

  /** A new game: every gate shut again. */
  reset(): void {
    this.state.reset()
    for (const b of this.built) {
      b.fallT = -1
      b.panel.rotation.z = 0
      if (!this.map.walk.boxes.includes(b.box)) this.map.walk.boxes.push(b.box)
    }
  }
}
