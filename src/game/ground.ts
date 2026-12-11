// Dropped guns (plan Step 45). A gun that leaves your hands for good (swapped at a rack or the crate, or the third
// gun when Pack Mule wears off) is laid on the ground at your feet, as it was: its rounds, its upgrade and its mods.
// Use it to pick it up again (what's in your hands is dropped in its place if you already carry all you can).
import * as THREE from 'three'
import { buildGun, GUNS, type GunId } from './guns.ts'
import { afterBuy } from './rules/racks.ts'
import type { GunSnap } from './viewmodel.ts'
import type { Interact } from './interact.ts'
import type { Audio } from '../engine/audio.ts'

/** Tim: how many dropped guns lie about at once (the oldest goes when another is dropped). */
export const GROUND = { max: 4 }

/** What the ground needs of the gun viewmodel. */
export interface GroundArmoury {
  readonly owned: readonly GunId[]
  readonly gun: { id: GunId }
  pickUp(id: GunId, snap: GunSnap, order: GunId[]): void
}

interface Lying { n: number; id: GunId; snap: GunSnap; obj: THREE.Object3D }

export class GroundGuns {
  private lying: Lying[] = []
  private n = 0

  constructor(private scene: THREE.Scene, private interact: Interact, private audio: Audio, private vm: GroundArmoury, private carry: () => number) {}

  /** Lay gun `id` down at `at` (the player's feet), turned to `yaw`. */
  drop(id: GunId, snap: GunSnap, at: THREE.Vector3, yaw: number): void {
    // (a gun of the same kind already lying there is replaced: each gun is one object in the viewmodel)
    for (const l of this.lying.filter((q) => q.id === id)) this.remove(l)
    if (this.lying.length >= GROUND.max) this.remove(this.lying[0])
    const obj = buildGun(id).root
    obj.rotation.set(0, yaw + Math.PI / 2 + (Math.random() - 0.5) * 0.6, Math.PI / 2, 'YXZ') // on its side
    const box = new THREE.Box3().setFromObject(obj)
    obj.position.set(at.x, at.y - box.min.y + 0.01, at.z)
    obj.traverse((o) => { o.castShadow = false })
    obj.name = `ground-${id}`
    this.scene.add(obj)
    const l: Lying = { n: ++this.n, id, snap, obj }
    this.lying.push(l)
    const name = () => (snap.plain.name ?? GUNS[id].name)
    this.interact.add({
      id: `ground${l.n}`, at: obj.position.clone(), button: 'TAKE', radius: 1.2,
      label: () => {
        const full = this.vm.owned.length >= this.carry()
        return full ? `pick up the ${name().toLowerCase()} (drops what you hold)` : `pick up the ${name().toLowerCase()}`
      },
      use: () => {
        this.remove(l)
        this.audio.play('bolt_back', { volume: 0.7, group: 'effects', rate: 0.9 })
        this.vm.pickUp(id, snap, afterBuy(this.vm.owned, this.vm.gun.id, id, this.carry()))
        return `${name()} picked up`
      },
    })
    this.audio.play('thud_wood', { at: obj.position, volume: 0.6, ref: 3, rate: 1.3 })
  }

  private remove(l: Lying): void {
    l.obj.removeFromParent()
    l.obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
    this.interact.remove(`ground${l.n}`)
    this.lying = this.lying.filter((q) => q !== l)
  }

  clear(): void { for (const l of [...this.lying]) this.remove(l) }
}
