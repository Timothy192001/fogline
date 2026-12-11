// Weapon mods (plan Step 44): the parts each mod puts on a gun, and the mod shelf by the Armourer's Bench. Rules,
// prices and what each changes: rules/mods.ts. Made in code in the guns' materials.
import * as THREE from 'three'
import { gunMats, type GunId, type GunModel } from './guns.ts'
import { buildBayonet } from './meleemodels.ts'
import { MODS, MOD_ORDER, SHELF, canFit, type ModId } from './rules/mods.ts'
import { dugoutFloor } from './rules/dugout.ts'
import { bake } from './pickups.ts'
import type { GunDef } from './rules/guns.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const o = new THREE.Mesh(g, m)
  o.frustumCulled = false
  return o
}
function along(r: number, len: number, seg = 10, r1 = r): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r1, r, len, seg).rotateX(Math.PI / 2)
}

/** The part `mod` adds to gun `id` (model space), or null where the mod changes an existing part (the magazine). */
export function buildModPart(mod: ModId, id: GunId, model: GunModel): THREE.Object3D | null {
  const M = gunMats()
  const mz = model.muzzle
  const g = new THREE.Group()
  g.name = `mod-${mod}`
  if (mod === 'lug') {
    // a lug block under the muzzle, and the bayonet that fixes to it (shown when you carry one)
    const b = mesh(new THREE.BoxGeometry(0.014, 0.014, 0.04), M.steel)
    b.position.set(0, mz.y - 0.02, mz.z + 0.04)
    const bay = buildBayonet()
    bay.position.copy(mz).add(new THREE.Vector3(0, -0.004, 0.05))
    bay.userData.bayonet = true
    g.add(b, bay)
  } else if (mod === 'scope') {
    // a short telescope on a side mount over the left, clear of the irons
    const x = -0.032, y = model.sightY + 0.006
    const t = mesh(along(0.011, 0.17, 12, 0.011), M.dark); t.position.set(x, y, -0.06)
    const bell = mesh(along(0.015, 0.04, 12, 0.011), M.dark); bell.position.set(x, y, -0.16)
    const cup = mesh(along(0.013, 0.03, 12, 0.011), M.grip); cup.position.set(x, y, 0.035)
    const mount = mesh(new THREE.BoxGeometry(0.024, 0.016, 0.06), M.steel); mount.position.set(x + 0.01, y - 0.016, -0.05)
    g.add(t, bell, cup, mount)
  } else if (mod === 'sling') {
    // a leather strap from under the front to under the back, hanging slack
    const z0 = Math.max(mz.z * 0.55, -0.35), z1 = Math.min(0.2, model.gripR.z + 0.1)
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.03, z0), new THREE.Vector3(0, -0.11, (z0 + z1) / 2 - 0.04), new THREE.Vector3(0, -0.12, (z0 + z1) / 2 + 0.06), new THREE.Vector3(0, -0.05, z1)])
    const s = mesh(new THREE.TubeGeometry(curve, 16, 0.006, 4, false), M.sling)
    s.scale.x = 2.4
    g.add(s)
  } else if (mod === 'cap') {
    // a cap over the muzzle with a narrow bore
    const r = id === 'pistol' ? 0.012 : id === 'shotgun' ? 0.02 : 0.015
    const c = mesh(along(r, 0.065, 12), M.dark); c.position.set(mz.x, mz.y, mz.z - 0.03)
    const bore = mesh(new THREE.CircleGeometry(r * 0.45, 8), M.bore); bore.position.set(mz.x, mz.y, mz.z - 0.0626); bore.rotation.y = Math.PI
    g.add(c, bore)
  } else return null
  g.visible = false
  return g
}

/** A small model of each mod for the shelf. */
function shelfItem(mod: ModId): THREE.Object3D {
  const M = gunMats()
  const g = new THREE.Group()
  if (mod === 'lug') { g.add(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.07), M.steel)); const b = buildBayonet(); b.rotation.y = Math.PI / 2; b.position.set(0.1, 0.03, 0); b.scale.setScalar(0.7); g.add(b) }
  else if (mod === 'scope') { const t = mesh(along(0.014, 0.2, 12), M.dark); t.rotation.y = Math.PI / 2; t.position.y = 0.03; g.add(t) }
  else if (mod === 'mag') { const m = mesh(new THREE.BoxGeometry(0.03, 0.2, 0.06), M.steel); m.position.y = 0.1; m.rotation.z = 0.2; g.add(m) }
  else if (mod === 'sling') { const s = mesh(new THREE.TorusGeometry(0.06, 0.008, 4, 16), M.sling); s.rotation.x = Math.PI / 2; s.scale.z = 2; s.position.y = 0.01; g.add(s) }
  else { const c = mesh(along(0.018, 0.07, 12), M.dark); c.rotation.x = 0; c.position.y = 0.02; g.add(c) }
  return g
}

/** What the shelf needs of the gun viewmodel. */
export interface ModArmoury {
  readonly gun: GunDef
  fitMod(mod: ModId): void
}

/** The mod shelf: a plank on the HQ dugout's back wall right of the bench, each mod laid on it with a chalked price. */
export class ModShelf {
  readonly at: THREE.Vector3[] = []
  /** Drawn only with the dugout room (game.ts adds it to the 'hq' area). */
  readonly root = new THREE.Group()

  constructor(scene: THREE.Scene, private audio: Audio) {
    const root = this.root
    const x0 = SHELF.xs[0] - 0.2, x1 = SHELF.xs[SHELF.xs.length - 1] + 0.2
    const floor = dugoutFloor((x0 + x1) / 2, SHELF.z) ?? -3.3
    const plank = mesh(new THREE.BoxGeometry(x1 - x0, 0.03, 0.2), new THREE.MeshStandardMaterial({ color: 0x5b4530, roughness: 0.9 }))
    plank.position.set((x0 + x1) / 2, floor + SHELF.y, SHELF.z - 0.02)
    root.add(plank)
    for (const bx of [x0 + 0.08, x1 - 0.08]) {
      const b = mesh(new THREE.BoxGeometry(0.03, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.85 }))
      b.position.set(bx, floor + SHELF.y - 0.085, SHELF.z + 0.01)
      root.add(b)
    }
    MOD_ORDER.forEach((m, i) => {
      const it = shelfItem(m)
      it.position.set(SHELF.xs[i], floor + SHELF.y + 0.015, SHELF.z - 0.03)
      root.add(it)
      this.at.push(new THREE.Vector3(SHELF.xs[i], floor + SHELF.y, SHELF.z - 0.1))
    })
    bake(root, false)
    root.name = 'mod-shelf'
    scene.add(root)
  }

  /** Buy and fit a mod to the gun in your hands with the use key. */
  register(interact: Interact, vm: ModArmoury, spend: (cost: number, why: string) => boolean, open: () => boolean): void {
    MOD_ORDER.forEach((m, i) => {
      const d = MODS[m], p = this.at[i]
      const gunName = () => vm.gun.name.toLowerCase()
      interact.add({
        id: `mod-${m}`, at: p, button: 'FIT',
        inReach: (q) => Math.abs(q.x - p.x) < 0.9 && q.z > p.z - 1.6 && q.z < p.z + 0.2 && q.y > p.y - 2.2 && q.y < p.y,
        enabled: open,
        label: () => {
          if ((vm.gun.mods ?? []).includes(m)) return `${d.name}: fitted to the ${gunName()}`
          return canFit(vm.gun, m) ? `fit a ${d.name.toLowerCase()} to the ${gunName()}` : `${d.name}: doesn't fit the ${gunName()}`
        },
        cost: () => (canFit(vm.gun, m) ? d.price : 0),
        use: () => {
          if (!canFit(vm.gun, m)) return (vm.gun.mods ?? []).includes(m) ? `${d.name} already fitted` : `A ${d.name.toLowerCase()} doesn't fit the ${gunName()}`
          if (!spend(d.price, `mod ${m}`)) { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${d.price} needed` }
          vm.fitMod(m)
          this.audio.play('clip', { volume: 0.9, group: 'effects', rate: 0.8 })
          this.audio.play('bolt_back', { volume: 0.6, group: 'effects', rate: 1.2 })
          return `${d.name} fitted to the ${gunName()}`
        },
      })
    })
  }
}
