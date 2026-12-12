// Blighthold first-person arms (Step 34): the most-seen close-up. The player's own forged body (the hero hand
// texture on Ultra, nail plates, the skin shader), cut down to the arms, held in front of the camera; each
// weapon sits in a view-space hold and the hands reach for its grips and close on them (hold.ts / grip.ts).
// Swings ease between three holds (ready, raised, cut through). Sleeves come with the Layered Kit (Phase D),
// forearm hair cards with Step 38. Lives in the world scene (the camera's near plane is 5 cm; the weapon sits
// past 25 cm), so the arms can touch a wall: Phase F may move them to an overlay pass.
import * as THREE from 'three'
import { Body } from '../engine/body.ts'
import type { Character } from '../engine/character.ts'
import { loadCast } from './castload.ts'
import { applySkin } from './skin.ts'
import { addArmHair, applyLashesBrows } from './finehair.ts'
import { Holding, poseMatrix, type HoldPose } from './hold.ts'
import { HandLife, FINGER_NAMES, type LifeFrame } from './alive.ts'
import type { Loadout, WeaponId } from './weapons.ts'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'

// ---- tuning (view space: camera at 0, looking down -z, x right, y up) ----
export const FP = {
  /** Where the middle of the shoulders sits. */
  shoulders: new THREE.Vector3(0, -0.28, 0.1),
  /** Share of the arm's length a hand may reach to before the shoulders move toward its grip. */
  reach: 0.93,
  /** Eye height standing / crouched (m above the feet). */
  eye: 1.62, eyeCrouch: 1.17,
  fov: 70,
  /** The anchor hand's hold per weapon (`at` = the grip's middle), and the left hand's item. */
  holds: {
    sword: { at: [0.17, -0.19, -0.4], up: [-0.3, 0.85, -0.45], side: [-1, 0, 0.2], sideAxis: 'x' },
    axe: { at: [0.18, -0.2, -0.4], up: [-0.25, 0.9, -0.35], side: [-1, 0, 0.2], sideAxis: 'x' },
    spear: { at: [0.15, -0.2, -0.3], up: [-0.08, 0.05, -1], side: [-1, 0, 0], sideAxis: 'x' },
    bow: { at: [-0.1, -0.06, -0.44], up: [0.18, 1, 0.05], side: [0.12, 0, -1], sideAxis: 'z' },
    crossbow: { at: [0.06, -0.2, -0.2], up: [-0.02, 0.06, -1], side: [0, 1, 0], sideAxis: 'z' },
    shield: { at: [-0.3, -0.3, -0.42], up: [0.05, 1, 0], side: [0.25, 0, -1], sideAxis: 'z' },
    torch: { at: [-0.22, -0.2, -0.42], up: [0.1, 1, -0.25], side: [1, 0, 0], sideAxis: 'x' },
  } as Record<WeaponId, HoldPose>,
  /** A cut: the hold eases from ready to raised (wind-up), to through (the blow), and back. Shares of the swing. */
  raised: { at: [0.3, -0.08, -0.32], up: [0.35, 0.8, 0.45], side: [-1, 0, 0], sideAxis: 'x' } as HoldPose,
  through: { at: [-0.12, -0.42, -0.5], up: [-1, -0.15, -0.55], side: [0, -1, 0], sideAxis: 'x' } as HoldPose,
  swingKeys: [0.0, 0.28, 0.55, 1.0],
}
// ----------------

const ARM_BONE = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/
const FORE_BONE = /^(lowerarm|hand|thumb|index|middle|ring|pinky)_/

/** Only the arm's triangles (skin: forearm and hand; clothes: from the upper arm), both sides. */
function armsOnly(m: THREE.SkinnedMesh): THREE.BufferGeometry | null {
  const g = m.geometry.clone()
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
  if (!si || !sw) return null
  const mats = Array.isArray(m.material) ? m.material : [m.material]
  const skin = mats.some((x) => /skin|nails/.test(x.name))
  const re = skin ? FORE_BONE : ARM_BONE, need = skin ? 0.5 : 0.25
  const arm = m.skeleton.bones.map((b) => re.test(b.name))
  const n = si.count, w = new Float32Array(n)
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) if (arm[si.getComponent(v, k)]) w[v] += sw.getComponent(v, k)
  const src = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i)
  const keep: number[] = []
  for (let t = 0; t < src.length; t += 3) if (w[src[t]] > need && w[src[t + 1]] > need && w[src[t + 2]] > need) keep.push(src[t], src[t + 1], src[t + 2])
  if (!keep.length) return null
  g.setIndex(keep)
  g.clearGroups()
  return g
}

/** A hold pose as a matrix (group space). */
const poseLocal = (p: HoldPose, anchorAt: THREE.Vector3) => poseMatrix(p, anchorAt)

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const lerpPose = (a: HoldPose, b: HoldPose, k: number): HoldPose => ({
  at: a.at.map((v, i) => v + (b.at[i] - v) * k), up: a.up.map((v, i) => v + (b.up[i] - v) * k),
  side: a.side.map((v, i) => v + (b.side[i] - v) * k), sideAxis: a.sideAxis,
})

export class FpArms {
  readonly group = new THREE.Group()
  c!: Character
  body!: Body
  holding!: Holding
  private mid0 = new THREE.Vector3()
  private cuts = false
  /** Step 35: breath, squeezes, the thumb and the shakes. */
  readonly life = new HandLife()
  lastLife: LifeFrame | null = null
  constructor(private readonly t: Tracker, private readonly scene: THREE.Object3D, private readonly loadout: Loadout) {
    this.group.name = 'fp-arms'
    this.group.matrixAutoUpdate = false
  }

  async load(tier: TierName): Promise<void> {
    this.c = await loadCast('player_man', tier, { lod: false })
    const c = this.c
    const meshes: THREE.SkinnedMesh[] = []
    c.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh) })
    for (const m of meshes) { const g = armsOnly(m); if (g) { m.geometry = g; this.t.track(g) } else m.visible = false }
    applySkin(c.root, tier, { grime: true })
    // Step 37: Ultra puts fine hair on the forearms and backs of the hands
    for (const m of meshes) if (m.visible && /mh_skin/.test((m.material as THREE.Material).name)) addArmHair(m, tier, this.t)
    applyLashesBrows(c.root)
    c.root.traverse((o) => { o.frustumCulled = false; o.castShadow = false })
    c.root.rotation.y = Math.PI // the body faces +z; the view looks down -z
    this.group.add(c.root)
    this.t.add(this.scene, this.group)
    this.body = new Body(c)
    this.body.play('Sword_Idle', 0)
    this.body.update(0)
    c.root.updateMatrixWorld(true)
    const sh = (s: string) => c.bones.get(`upperarm_${s}`)!.getWorldPosition(new THREE.Vector3())
    this.mid0.copy(sh('l')).add(sh('r')).multiplyScalar(0.5).sub(c.root.position)
    c.root.position.copy(FP.shoulders).sub(this.mid0)
    this.holding = new Holding(this.body, this.loadout)
    this.holding.poses = { main: FP.holds[this.loadout.right], left: this.loadout.left ? FP.holds[this.loadout.left] : undefined }
    this.holding.attach(this.group)
    for (const w of [this.holding.main, this.holding.left]) if (w) { this.t.track(w.object); w.object.traverse((o) => { o.castShadow = false; o.frustumCulled = false }) }
    this.cuts = !!this.holding.main.edge
  }

  /** Follow the camera, ease the hold through a swing (k: 0..1 of the swing, or < 0), reach and close the hands. */
  update(dt: number, cam: THREE.Camera, swingK: number, stamina = 1, health = 1): void {
    if (!this.c) return
    cam.updateMatrixWorld()
    this.group.matrix.copy(cam.matrixWorld)
    this.group.updateMatrixWorld(true)
    this.body.update(dt)
    const ready = FP.holds[this.loadout.right]
    let hold = ready
    if (this.cuts && swingK >= 0) {
      const [k0, k1, k2, k3] = FP.swingKeys
      hold = swingK < k1 ? lerpPose(ready, FP.raised, ease((swingK - k0) / (k1 - k0)))
        : swingK < k2 ? lerpPose(FP.raised, FP.through, ease((swingK - k1) / (k2 - k1)))
          : lerpPose(FP.through, ready, ease((swingK - k2) / (k3 - k2)))
    }
    // alive: the breath and any shake move the whole hold (the off-hand item too)
    const life = (this.lastLife = this.life.update(dt, stamina, health))
    const live = (p: HoldPose): HoldPose => ({
      ...p, at: p.at.map((v, i) => v + life.move[i]),
      up: [p.up[0] + life.turn[1], p.up[1], p.up[2] + life.turn[0]],
    })
    hold = live(hold)
    this.holding.poses.main = hold
    if (this.loadout.left) this.holding.poses.left = live(FP.holds[this.loadout.left])
    // the shoulders where they belong this frame (the clip moves them), then toward the anchor grip if it's too far
    const c = this.c, inv = this.group.matrixWorld.clone().invert()
    const sh = (s: string) => c.bones.get(`upperarm_${s}`)!.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)
    c.root.updateMatrixWorld(true)
    c.root.position.add(FP.shoulders.clone().sub(sh('l').add(sh('r')).multiplyScalar(0.5)))
    c.root.updateMatrixWorld(true)
    // every grip of a two-handed weapon; a one-handed weapon's off hand holds its own thing and isn't pulled toward
    const w = this.holding.main, a = this.holding.anchor, m = poseLocal(hold, w.grips[a]!.at)
    const pull = new THREE.Vector3()
    for (const s of ['r', 'l'] as const) {
      const g = w.grips[s]
      if (!g) continue
      const gripAt = g.at.clone().applyMatrix4(m), sa = sh(s)
      const arm = sa.distanceTo(c.bones.get(`lowerarm_${s}`)!.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)) * 2
      const far = sa.distanceTo(gripAt) - arm * FP.reach
      if (far > 0) pull.addScaledVector(gripAt.sub(sa).normalize(), far)
    }
    if (pull.lengthSq() > 0) { c.root.position.add(pull); c.root.updateMatrixWorld(true) }
    this.holding.update()
    // then each hand's fingers tighten and loosen a little on what they hold
    for (const s of ['l', 'r'] as const) {
      if (!this.holds(s)) continue
      for (const f of FINGER_NAMES) this.holding.rig.nudge(s, f, life.curl[s][f])
      this.holding.rig.nudge(s, 'thumb', life.curl[s].thumb)
    }
  }

  /** Whether hand `s` holds something (a hand with nothing in it keeps its clip pose). */
  private holds(s: 'l' | 'r'): boolean {
    return !!this.holding.main.grips[s] || (s === 'l' && !!this.holding.left)
  }

  /** Blade base and tip in world space. */
  edge(base: THREE.Vector3, tip: THREE.Vector3): boolean { return this.holding ? this.holding.edge(base, tip) : false }

  dispose(): void {
    this.holding?.dispose()
    this.group.removeFromParent()
  }
}
