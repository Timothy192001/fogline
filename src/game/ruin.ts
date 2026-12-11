// The ruined farm's door (plan Step 25). The ruin itself (walls, barn, beams, hatch) is built with the rest of
// no-man's-land in field.ts from rules/ruin.ts; here is the coil of wire staked across its only door, the box
// that keeps you out until a sapper is paid to cut it (gate 'ruin' in rules/gates.ts), and how dark it is in
// there: the game asks `darkness` each frame and thickens the fog and dims the sky light by it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RUIN, inRuin } from './rules/ruin.ts'
import { outsideHeight, type MapBuild } from './map.ts'
import { wireMaterial } from './wire.ts'
import type { Box } from '../engine/collide.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'
import type { GateState } from './rules/gates.ts'

export class RuinDoor {
  private coil: THREE.Group
  private box: Box
  private cutT = -1
  private y: number
  /** 0..1, eased: how far into the ruin's dark the player is. */
  darkness = 0

  constructor(scene: THREE.Scene, private map: MapBuild, private audio: Audio, private gates: GateState) {
    const { door, z1 } = RUIN
    this.y = outsideHeight(door.x, z1)
    // a concertina coil: loops a little under a metre across, neighbours leaning opposite ways, staked at each end
    this.coil = new THREE.Group()
    this.coil.position.set(door.x, this.y, z1)
    // two halves (each one merged mesh, so 3 draw calls in all): when it's cut they spring apart to each side
    const halves: THREE.BufferGeometry[][] = [[], []]
    const n = 9
    for (let i = 0; i < n; i++) {
      const g = new THREE.TorusGeometry(0.46, 0.007, 3, 14)
      g.rotateY(Math.PI / 2 + (i % 2 ? 0.32 : -0.32))
      const x = -door.w / 2 + 0.15 + (i / (n - 1)) * (door.w - 0.3)
      g.translate(x, 0.47, (i % 2 ? 0.05 : -0.05))
      halves[x < 0 ? 0 : 1].push(g)
    }
    // a second, smaller coil laid on top: you'd have to climb through both
    for (let i = 0; i < 6; i++) {
      const g = new THREE.TorusGeometry(0.3, 0.006, 3, 12)
      g.rotateY(Math.PI / 2 + (i % 2 ? 0.3 : -0.3))
      const x = -door.w / 2 + 0.35 + (i / 5) * (door.w - 0.7)
      g.translate(x, 1.18, 0)
      halves[x < 0 ? 0 : 1].push(g)
    }
    const mat = wireMaterial()
    halves.forEach((h, k) => {
      const m = new THREE.Mesh(mergeGeometries(h), mat)
      m.userData.side = k ? 1 : -1
      this.coil.add(m)
    })
    const pk: THREE.BufferGeometry[] = []
    for (const dx of [-1, 1]) {
      const p = new THREE.CylinderGeometry(0.018, 0.018, 1.5, 5)
      p.rotateZ(dx * 0.08)
      p.translate(dx * (door.w / 2 - 0.05), 0.6, 0.2)
      pk.push(p)
    }
    this.coil.add(new THREE.Mesh(mergeGeometries(pk), map.mats.iron))
    this.coil.name = 'ruin-coil'
    scene.add(this.coil)
    this.box = { minX: door.x - door.w / 2 - 0.1, maxX: door.x + door.w / 2 + 0.1, minZ: z1 - 0.45, maxZ: z1 + 0.45, top: this.y + RUIN.wallTop }
    map.walk.boxes.push(this.box)
  }

  /** Buy it with the use key, from either side of the door. */
  register(interact: Interact, spend: (cost: number, why: string) => boolean): void {
    const { door, z1 } = RUIN
    interact.add({
      id: 'gate-ruin', at: new THREE.Vector3(door.x, this.y + 0.9, z1), button: 'BUY',
      inReach: (p) => Math.abs(p.x - door.x) < 2 && Math.abs(p.z - z1) < 2.2,
      enabled: () => !this.gates.openGates.has('ruin'),
      label: () => 'pay a sapper to cut the wire',
      cost: () => RUIN.cost,
      use: () => {
        const r = this.gates.open('ruin', spend)
        if (r === 'poor') { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${RUIN.cost} needed` }
        if (r === 'opened') { this.cut(); return 'A sapper cuts the wire: the farm is open' }
      },
    })
  }

  get open(): boolean { return this.gates.openGates.has('ruin') }

  private cut(): void {
    this.cutT = 0
    const i = this.map.walk.boxes.indexOf(this.box)
    if (i >= 0) this.map.walk.boxes.splice(i, 1)
    const at = this.coil.position.clone().setY(this.y + 0.8)
    this.audio.play('clip', { at, volume: 0.9, rate: 0.62, ref: 5 })
    this.audio.play('wire', { at, volume: 1, ref: 6 })
  }

  update(dt: number, player: THREE.Vector3): void {
    // the cut coil springs apart to each side and sags into the mud
    if (this.cutT >= 0 && this.cutT < 1.5) {
      const prev = this.cutT
      this.cutT += dt
      const u = Math.min(1, this.cutT / 1.1)
      const e = 1 - (1 - u) ** 3
      for (const c of this.coil.children) {
        const side = c.userData.side
        if (!side) continue // the pickets stay put
        c.position.x = side * e * 0.9
        c.scale.y = 1 - e * 0.75
        c.position.y = -e * 0.12
      }
      if (prev < 0.4 && this.cutT >= 0.4) this.audio.play('clip', { at: this.coil.position, volume: 0.7, rate: 0.7, ref: 5 })
    }
    const inside = inRuin(player.x, player.z, 1.5) ? 1 : 0
    this.darkness += (inside - this.darkness) * Math.min(1, dt * 1.5)
  }

  /** Last Stand (Step 59): the farm's wire is already cut. */
  openFree(): void {
    if (this.gates.openGates.has('ruin')) return
    this.gates.open('ruin', () => true)
    this.cut()
  }

  /** A new game: wired shut again. */
  reset(): void {
    this.cutT = -1
    for (const c of this.coil.children) { c.position.set(0, 0, 0); c.scale.y = 1 }
    if (!this.map.walk.boxes.includes(this.box)) this.map.walk.boxes.push(this.box)
  }
}
