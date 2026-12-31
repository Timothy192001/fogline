import * as THREE from 'three'
import { FEND, bulge, easeFend, palmDepth, palmSpot, pickThreat, type Threat } from './fend.ts'
import type { Hand } from './weaponModel.ts'

export interface FendState {
  time?: number
  player: { down?: boolean; position?: THREE.Vector3 }
  zombies?: readonly { root: THREE.Object3D; alive: boolean }[]
}

/** The palm's middle in the glove's own space (weaponModel.ts buildHand). */
const PALM = new THREE.Vector3(0, -0.018, -0.052)
const UP = new THREE.Vector3(0, 1, 0)
const ONE = new THREE.Vector3(1, 1, 1)
/** Skin that moves with these is what the hand can rest on. The near arm often
 * reaches past the collarbone, and then the glove has to go on top of it. */
const CHEST = new Set(['neck_01', 'clavicle_r', 'spine_03', 'upperarm_r', 'lowerarm_r'])
const SAMPLES = 160

interface Patch { mesh: THREE.SkinnedMesh; indices: number[] }

/** Some of the skin over the chest and near arm, spread evenly through the mesh. */
export function chestPatch(root: THREE.Object3D): Patch[] {
  const meshes: THREE.SkinnedMesh[] = []
  root.traverseVisible(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh) })
  return meshes.map(mesh => {
    const { skinIndex, skinWeight } = mesh.geometry.attributes
    const chest = mesh.skeleton.bones.map(bone => CHEST.has(bone.name))
    const all: number[] = []
    for (let i = 0; i < skinIndex.count; i++) {
      let weight = 0
      for (let j = 0; j < 4; j++) if (chest[skinIndex.getComponent(i, j)]) weight += skinWeight.getComponent(i, j)
      if (weight > 0.6) all.push(i)
    }
    const step = Math.max(1, all.length / SAMPLES)
    return { mesh, indices: Array.from({ length: Math.floor(all.length / step) }, (_, i) => all[Math.floor(i * step)]) }
  })
}

/** Poses the support hand of the viewmodel against a zombie's collarbone. */
export class FendRig {
  amount = 0
  /** Wrist of the braced glove in camera space. Holds its last place while the
   * hand comes back, so a kill does not leave it chasing the body down. */
  readonly position = new THREE.Vector3()
  readonly quaternion = new THREE.Quaternion()
  private held: THREE.Object3D | undefined
  private patch: Patch[] = []
  private skin: number = FEND.skin
  private readonly points: number[] = []
  private readonly bones = new WeakMap<THREE.Object3D, [neck: THREE.Object3D, shoulder: THREE.Object3D] | null>()
  private readonly a = new THREE.Vector3()
  private readonly b = new THREE.Vector3()
  private readonly there = new THREE.Matrix4()
  private readonly into = new THREE.Matrix4()
  private readonly spin = new THREE.Quaternion()
  private readonly turn = new THREE.Euler(0, 0, 0, 'ZXY')

  update(dt: number, camera: THREE.Camera, state: FendState, reloading: boolean, reducedMotion = false): number {
    const target = reloading || state.player.down ? undefined : this.threat(camera, state)
    if (target && target !== this.held) {
      this.patch = chestPatch(target)
      this.skin = NaN
    }
    this.held = target
    if (target) this.brace(dt, camera, target, reducedMotion ? 0 : state.time ?? 0)
    this.amount = easeFend(this.amount, !!target, reloading, dt)
    return this.amount
  }

  /** Take a posed glove, held in the pistol's space, some or all of the way over. */
  lay(glove: Pick<Hand, 'root' | 'pose'>, pistol: THREE.Object3D, curl: number, thumb: number) {
    const { amount } = this
    if (!amount) return
    this.there.compose(this.position, this.quaternion, ONE)
    this.into.copy(pistol.matrix).invert().multiply(this.there).decompose(this.a, this.spin, this.b)
    glove.root.position.lerp(this.a, amount)
    glove.root.quaternion.slerp(this.spin, amount)
    glove.pose(curl + (FEND.curl - curl) * amount, thumb + (FEND.thumb - thumb) * amount)
  }

  /** The elbow swings out with the arm. */
  elbow(rest: readonly number[]): number[] {
    return rest.map((v, i) => v + (FEND.elbow[i] - v) * this.amount)
  }

  private threat(camera: THREE.Camera, { player, zombies = [] }: FendState) {
    const from = player.position
    if (!from) return
    camera.getWorldDirection(this.a)
    const flat = Math.hypot(this.a.x, this.a.z) || 1
    const fx = this.a.x / flat, fz = this.a.z / flat
    const live = zombies.filter(({ alive, root }) => alive && root.visible && this.collar(root))
    const threats: Threat[] = live.map(({ root: { position: p } }) => {
      const dx = p.x - from.x, dz = p.z - from.z, distance = Math.hypot(dx, dz)
      return { distance, facing: distance < 1e-4 ? 1 : (dx * fx + dz * fz) / distance }
    })
    return live[pickThreat(threats, live.findIndex(z => z.root === this.held))]?.root
  }

  private collar(root: THREE.Object3D) {
    let bones = this.bones.get(root)
    if (bones === undefined) {
      // Face to face, its right shoulder is on the wearer's left.
      const neck = root.getObjectByName('neck_01'), shoulder = root.getObjectByName('upperarm_r')
      bones = neck && shoulder ? [neck, shoulder] : null
      this.bones.set(root, bones)
    }
    return bones
  }

  private brace(dt: number, camera: THREE.Camera, root: THREE.Object3D, time: number) {
    const [neck, shoulder] = this.collar(root)!
    root.updateWorldMatrix(true, true)
    this.a.setFromMatrixPosition(neck.matrixWorld).lerp(this.b.setFromMatrixPosition(shoulder.matrixWorld), 0.3)
    camera.worldToLocal(this.a.addScaledVector(UP, -0.015))
    const [x, y] = palmSpot(this.a.x, this.a.y)
    this.points.length = 0
    for (const { mesh, indices } of this.patch) {
      for (const index of indices) {
        camera.worldToLocal(mesh.getVertexPosition(index, this.b).applyMatrix4(mesh.matrixWorld)).toArray(this.points, this.points.length)
      }
    }
    // Follow the body itself exactly, and only its shape smoothly.
    const skin = bulge(this.points, x, y, this.a.z)
    this.skin = Number.isNaN(this.skin) ? skin : skin + (this.skin - skin) * Math.exp(-FEND.settle * dt)
    this.position.set(x, y, palmDepth(x, y, this.a.z + this.skin))
    this.position.x += FEND.strain * Math.sin(61 * time)
    this.position.y += FEND.strain * Math.sin(47 * time + 1)
    // Fingers up, palm to the zombie.
    this.quaternion.setFromEuler(this.turn.set(Math.PI / 2 - FEND.tip, 0, FEND.lean))
    this.position.sub(this.b.copy(PALM).applyQuaternion(this.quaternion))
  }
}
