// Things dropped from the inventory (plan Step 58): a small sack at your feet; use it to take everything back.
// One shared low-poly mesh (a squashed 8-sided lump, 2 draw calls at most a handful of times).
import * as THREE from 'three'
import type { Interact } from './interact.ts'
import type { Audio } from '../engine/audio.ts'
import { ITEMS, type Stack } from './inventory.ts'

/** Tim: how many dropped sacks lie about at once (the oldest goes). */
export const SACKS = { max: 8, reach: 1.3 }

const GEO = (() => { const g = new THREE.SphereGeometry(0.17, 8, 5); g.scale(1, 0.62, 0.85); g.translate(0, 0.09, 0); return g })()
const MAT = new THREE.MeshStandardMaterial({ color: 0x5b5440, roughness: 0.95 })

interface Sack { id: string; items: Stack[]; mesh: THREE.Mesh }

export class Sacks {
  private list: Sack[] = []
  private n = 0
  /** Taking one: the items go back into the inventory (game.ts). */
  onTake: ((items: Stack[]) => void) | null = null

  constructor(private scene: THREE.Scene, private interact: Interact, private audio: Audio) {}

  drop(items: Stack[], at: THREE.Vector3): void {
    if (!items.length) return
    // a sack lying close by takes it too
    const near = this.list.find((s) => s.mesh.position.distanceTo(at) < 0.8)
    if (near) { near.items.push(...items); return }
    if (this.list.length >= SACKS.max) this.take(this.list[0], false)
    const mesh = new THREE.Mesh(GEO, MAT)
    mesh.position.copy(at); mesh.rotation.y = Math.random() * Math.PI * 2
    mesh.castShadow = false
    this.scene.add(mesh)
    const s: Sack = { id: `sack${this.n++}`, items, mesh }
    this.list.push(s)
    this.interact.add({
      id: s.id, at: mesh.position, radius: SACKS.reach, button: 'TAKE',
      label: () => `take ${s.items.length === 1 ? ITEMS[s.items[0].id].name.toLowerCase() + (s.items[0].n > 1 ? ` (${s.items[0].n})` : '') : 'the dropped kit'}`,
      use: () => { this.take(s, true); return '' },
    })
    this.audio.play('thud', { at: at.clone(), volume: 0.35, ref: 3, rate: 1.4 })
  }

  private take(s: Sack, give: boolean): void {
    this.scene.remove(s.mesh)
    this.interact.remove(s.id)
    this.list.splice(this.list.indexOf(s), 1)
    if (give) { this.onTake?.(s.items); this.audio.play('paper', { volume: 0.5, group: 'effects' }) }
  }

  clear(): void { for (const s of [...this.list]) this.take(s, false) }
}
