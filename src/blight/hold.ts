// Blighthold: a body holding its loadout (Step 34). The anchor weapon is fixed to its hand (the right, or the left
// for a bow); the other hand reaches to the weapon's second grip (spear, crossbow, bowstring) or holds its own item
// (shield, torch); every hand on a grip closes its fingers onto it (grip.ts). Call update() each frame after the
// body's clips; the same code runs on the third-person body, the bench and the first-person arms.
import * as THREE from 'three'
import type { Body } from '../engine/body.ts'
import { HandRig, attachToHand } from './grip.ts'
import { buildWeapon, disposeWeapon, type Loadout, type Weapon, type Grip } from './weapons.ts'

// ---- tuning ----
export const HOLD = {
  /** Which way each elbow bends when a hand reaches for a grip (body space: x left, y up, z forward). */
  pole: { l: new THREE.Vector3(0.6, -1, -0.4), r: new THREE.Vector3(-0.6, -1, -0.4) },
  /** Third person: where two-handed weapons sit, in the body's own space (x the figure's left, y up, z forward):
   *  the anchor grip's middle, the way the weapon's +y points, the way its +x (or +z) points. */
  third: {
    spear: { at: [-0.16, 1.02, 0.28], up: [0.05, 0.32, 1], side: [1, 0, 0], sideAxis: 'x' },
    bow: { at: [0.1, 1.36, 0.4], up: [0.12, 1, 0.05], side: [-0.15, 0, 1], sideAxis: 'z' },
    crossbow: { at: [-0.14, 1.22, 0.24], up: [0, 0.05, 1], side: [0, 1, 0], sideAxis: 'z' },
  } as Record<string, HoldPose>,
}
export interface HoldPose { at: number[]; up: number[]; side: number[]; sideAxis: 'x' | 'z' }

/** A weapon's transform from a hold pose: the anchor grip at `at`, +y along `up`, +x / +z toward `side`. */
export function poseMatrix(p: HoldPose, anchorAt: THREE.Vector3): THREE.Matrix4 {
  const Y = new THREE.Vector3(...p.up).normalize()
  const S = new THREE.Vector3(...p.side).addScaledVector(Y, -new THREE.Vector3(...p.side).dot(Y)).normalize()
  const X = p.sideAxis === 'x' ? S : new THREE.Vector3().crossVectors(Y, S)
  const Z = new THREE.Vector3().crossVectors(X, Y)
  const m = new THREE.Matrix4().makeBasis(X, Y, Z)
  const pos = new THREE.Vector3(...p.at).sub(anchorAt.clone().applyMatrix4(new THREE.Matrix4().extractRotation(m)))
  return m.setPosition(pos)
}
// ----------------

export class Holding {
  readonly rig: HandRig
  readonly main: Weapon
  readonly left?: Weapon
  /** The hand the main weapon is fixed to. */
  readonly anchor: 'l' | 'r'
  readonly loadout: Loadout
  private body: Body
  /** Weapons placed by a pose (in `frame`'s space) instead of riding a hand: two-handed weapons, and all in first person. */
  poses: { main?: HoldPose; left?: HoldPose } = {}
  constructor(body: Body, loadout: Loadout, rig?: HandRig) {
    this.body = body
    this.loadout = loadout
    this.rig = rig ?? new HandRig(body)
    this.main = buildWeapon(loadout.right)
    this.anchor = this.main.grips.r && this.main.grips.r.style !== 'hook' ? 'r' : 'l'
    if (loadout.left) this.left = buildWeapon(loadout.left)
    const tp = HOLD.third[loadout.right]
    if (tp) this.poses.main = tp
  }

  /** Fix the weapons to their hands (in the body's current pose: call once it stands in its holding clip). */
  attach(parent?: THREE.Object3D): void {
    if (!this.poses.main) attachToHand(this.rig, this.anchor, this.main.object, this.main.grips[this.anchor]!)
    else (parent ?? this.body.c.root).add(this.main.object)
    if (this.left && !this.poses.left) attachToHand(this.rig, 'l', this.left.object, this.left.grips.l!)
    else if (this.left) (parent ?? this.body.c.root).add(this.left.object)
  }

  /** The hand that reaches for the main weapon's second grip, if it has one (and isn't holding something else). */
  get second(): { side: 'l' | 'r'; grip: Grip } | null {
    const other = this.anchor === 'r' ? 'l' : 'r'
    const g = this.main.grips[other]
    return g && !(other === 'l' && this.left) ? { side: other, grip: g } : null
  }

  /** After the clips: the second hand onto its grip, then every hand closes on what it holds. */
  update(): void {
    const root = this.body.c.root
    root.updateMatrixWorld(true)
    const poleW = (s: 'l' | 'r') => HOLD.pole[s].clone().transformDirection(root.matrixWorld)
    // posed weapons: set them (in their parent's space), then the anchor hand reaches its grip
    const posed = (w: Weapon, p: HoldPose, side: 'l' | 'r') => {
      const m = poseMatrix(p, w.grips[side]!.at)
      m.decompose(w.object.position, w.object.quaternion, w.object.scale)
      w.object.updateMatrixWorld(true)
      this.rig.placeHand(side, HandRig.world(w.grips[side]!, w.object), poleW(side))
    }
    if (this.poses.main) posed(this.main, this.poses.main, this.anchor)
    if (this.left && this.poses.left) posed(this.left, this.poses.left, 'l')
    const sec = this.second
    if (sec) {
      const g = HandRig.world(sec.grip, this.main.object)
      this.rig.placeHand(sec.side, g, poleW(sec.side))
      this.rig.closeHand(sec.side, g)
    }
    this.rig.closeHand(this.anchor, HandRig.world(this.main.grips[this.anchor]!, this.main.object))
    if (this.left) this.rig.closeHand('l', HandRig.world(this.left.grips.l!, this.left.object))
  }

  /** Fingertip gaps to each held grip (m), for the bench note and checks. */
  gaps(): Record<string, number> {
    const out: Record<string, number> = {}
    const add = (s: 'l' | 'r', g: Grip, o: THREE.Object3D) => { for (const [k, v] of Object.entries(this.rig.gaps(s, HandRig.world(g, o)))) out[`${s}.${k}`] = v }
    add(this.anchor, this.main.grips[this.anchor]!, this.main.object)
    if (this.poses.main) {
      const t = this.rig.handTarget(this.anchor, HandRig.world(this.main.grips[this.anchor]!, this.main.object))
      if (t) out[`${this.anchor}.reachMiss`] = this.rig.sides[this.anchor]!.hand.getWorldPosition(new THREE.Vector3()).distanceTo(t.pos)
    }
    const sec = this.second
    if (sec) {
      add(sec.side, sec.grip, this.main.object)
      const t = this.rig.handTarget(sec.side, HandRig.world(sec.grip, this.main.object))
      if (t) out[`${sec.side}.reachMiss`] = this.rig.sides[sec.side]!.hand.getWorldPosition(new THREE.Vector3()).distanceTo(t.pos)
    }
    if (this.left) add('l', this.left.grips.l!, this.left.object)
    return out
  }

  /** Blade base and tip in world space (for hits), if the main weapon cuts. */
  edge(base: THREE.Vector3, tip: THREE.Vector3): boolean {
    const e = this.main.edge
    if (!e) return false
    this.main.object.updateMatrixWorld(true)
    base.copy(e[0]).applyMatrix4(this.main.object.matrixWorld)
    tip.copy(e[1]).applyMatrix4(this.main.object.matrixWorld)
    return true
  }

  dispose(): void {
    disposeWeapon(this.main)
    if (this.left) disposeWeapon(this.left)
  }
}
