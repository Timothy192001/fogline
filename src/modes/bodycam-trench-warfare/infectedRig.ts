// Keep each of the trial's three heads, skeletons, animations and hit
// volumes. The trench soldier files supply only the clothes and field kit.
import * as THREE from 'three'
import { loadCharacter, setDetail, type Character } from '../../engine/character.ts'
import { Ragdoll } from '../../engine/ragdoll.ts'
import { coverHelmet, dress } from '../../game/gear.ts'
import { settle, type Solid } from '../bodycam-trial/hallSolids.ts'
import { ZombiePose } from '../bodycam-trial/zombiePose.ts'
import type { Capsule, Part, Zombie } from '../bodycam-trial/zombieBrain.ts'
import { STEPS, TREADS, TRENCH, WALLS, standingHeight } from './layout.ts'
import { release } from './soldier.ts'

const FACES = ['rb_zombie_2', 'rb_zombie', 'rb_zombie_3']
const COATS = ['rb_soldier', 'rb_soldier_3', 'rb_soldier_2']
const cloth = (m: THREE.SkinnedMesh) => (m.material as THREE.Material).name === 'mh_outfit'

/** The Rocketbox exports have identical skin joint order and bind poses.
 * Keep the undead rig and its bound meshes. Copy the uniform material per
 * wearer so the trial's decay shader can stain each one independently. */
function uniform(c: Character, kit: Character, index: number) {
  const joints = c.detail.high[0].skeleton.bones
  const other = kit.detail.high[0].skeleton.bones
  if (joints.length !== other.length || joints.some((b, i) => b.name !== other[i].name)) {
    throw new Error('Incompatible trench uniform')
  }
  for (const level of ['high', 'low', 'far'] as const) {
    const meshes = c.detail[level]
    if (!meshes.length) continue
    const coat = meshes.find(cloth)!
    const panels = (kit.detail[level].length ? kit.detail[level] : kit.detail.high).filter(cloth)
    if (!panels.length) throw new Error('Missing trench uniform')
    const old = coat.material as THREE.Material
    old.dispose()
    for (const [i, panel] of panels.entries()) {
      // One of the uniform sets has a second mesh for its webbing.
      const piece = i === 0 ? coat : coat.clone()
      const src = panel.material as THREE.MeshStandardMaterial
      const mat = src.clone()
      mat.onBeforeCompile = src.onBeforeCompile
      mat.customProgramCacheKey = src.customProgramCacheKey
      mat.color.multiply(new THREE.Color([0xabb6b2, 0xb5afa2, 0x979d95][index % 3]))
      mat.normalScale.multiplyScalar(2.4)
      piece.material = mat
      piece.geometry = panel.geometry
      piece.boundingSphere = panel.boundingSphere?.clone() ?? null
      if (c.material === old) c.material = mat
      if (piece !== coat) {
        coat.parent!.add(piece)
        meshes.push(piece)
      }
    }
  }
}

type Contact = { root: THREE.Object3D; alive: boolean }
const push = new THREE.Vector3()

// Back the trench outline with earth so a body falling against it stays on
// the boards. Keep the gaps through to the next bay and the dugouts open.
const solids: Solid[] = [
  ...WALLS.map(w => ({
    x0: Math.min(w.x0, w.x1) - Math.max(0, w.nx) * 0.4,
    x1: Math.max(w.x0, w.x1) - Math.min(0, w.nx) * 0.4,
    z0: Math.min(w.z0, w.z1) - Math.max(0, w.nz) * 0.4,
    z1: Math.max(w.z0, w.z1) - Math.min(0, w.nz) * 0.4,
    y0: 0, y1: TRENCH.parapet,
  })),
  ...STEPS.map(r => ({ ...r, y0: 0, y1: TRENCH.stepHeight })),
  ...TREADS.map(r => ({ ...r, y0: 0, y1: TRENCH.stepHeight / 3 })),
]

/** A slot lives for the whole assault, including the fall and the next bay. */
export class InfectedRig {
  readonly root: THREE.Group
  private readonly rag: Ragdoll
  private readonly helmet?: THREE.Object3D
  private animation?: ZombiePose
  private mind?: Zombie
  private elapsed = 0
  private falling = 0
  private walls: Solid[] = []

  constructor(private readonly c: Character, index: number, private readonly lite: boolean, ground: typeof standingHeight) {
    this.root = c.root
    this.root.visible = false
    this.rag = new Ragdoll(c, ground)
    if (index % 4 !== 0) {
      const [helmet] = dress(c, { helmet: true })
      this.helmet = helmet
      if (helmet) {
        helmet.rotateZ(index % 2 ? 0.13 : -0.06)
        if (index % 3 !== 0) coverHelmet(helmet, index % 3 === 1 ? 'helm_mud' : 'helm_scrim')
        // These exports call the hair mesh "lashes". Tuck it under the rim.
        for (const m of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
          if ((m.material as THREE.Material).name === 'rb_lashes') m.userData.hidden = true
        }
      }
    }
    setDetail(c, lite ? 'low' : 'high')
  }

  pose(mind: Zombie, dt: number, lens: THREE.Vector3, groundY: number, contacts: readonly Contact[] = []) {
    const distance = Math.hypot(mind.x - lens.x, mind.z - lens.z)
    // Keep root motion at simulation rate and budget only the distant bones.
    const far = distance > (this.lite ? 8 : 14)
    this.elapsed += dt
    const skip = far && this.mind && this.elapsed < (this.lite ? 0.085 : 0.055) && mind.mode !== 'stagger'
    if (this.mind && !skip) this.rag.track(this.elapsed)
    this.root.position.set(mind.x, groundY, mind.z)
    this.root.rotation.y = mind.heading
    if (skip) return
    this.mind = mind
    this.animation ??= new ZombiePose(this.c, mind)
    setDetail(this.c, far ? 'far' : distance < (this.lite ? 2.5 : 6) ? 'high' : 'low')
    if (this.helmet) for (const strap of this.helmet.children) strap.visible = !far
    this.root.updateWorldMatrix(true, false)
    this.animation.update(mind, this.elapsed, lens, distance, contacts, groundY)
    this.elapsed = 0
  }

  capsules(): Capsule[] { return this.animation?.capsules() ?? [] }

  hit(part: Part, at: THREE.Vector3, way: THREE.Vector3, fatal: boolean) {
    if (!this.animation || !this.mind) return
    const flat = Math.hypot(way.x, way.z) || 1
    const dx = way.x / flat, dz = way.z / flat
    if (!fatal) {
      this.animation.flinchFrom(this.mind, at, dx, dz)
      return
    }
    const force = part === 'head' ? 1.1 : 1.9
    if (this.rag.start(push.set(dx * force, 0.25, dz * force))) {
      const { z } = this.root.position
      this.walls = solids.filter(w => w.z0 < z + 6 && w.z1 > z - 6)
    } else {
      // A burst can kill more enemies than there are physics slots.
      this.animation.body.playOnce('Death01', 0.08)
    }
  }

  fall(dt: number) {
    if (this.rag.used) {
      for (let t = dt; this.rag.running && t > 0; t -= 1 / 60) {
        this.rag.update(Math.min(t, 1 / 60))
        settle(this.rag['p'], this.rag['o'], this.walls)
      }
    } else if (this.falling < 3) {
      this.animation?.body.update(dt)
      this.falling += dt
    }
  }

  reset() {
    this.rag.reset()
    this.animation?.reset()
    if (this.animation?.body.current === 'Death01') {
      this.animation.body.mixer.stopAllAction()
      this.animation.body.current = ''
    }
    this.mind = undefined
    this.elapsed = this.falling = this.c.model.position.y = 0
  }

  dispose() {
    this.rag.stop()
    const mixer = this.animation?.body.mixer
    mixer?.stopAllAction()
    mixer?.uncacheRoot(this.c.model)
    this.helmet?.children.forEach(o => {
      const strap = o as THREE.Mesh
      strap.geometry.dispose()
      ;(strap.material as THREE.Material).dispose()
    })
    release(this.c)
  }
}

export async function loadInfected(index: number, lite: boolean, ground = standingHeight): Promise<InfectedRig> {
  const load = async (id: string) => {
    const character = await loadCharacter('models/' + id + '.json', { lod: true })
    await character.detail.loaded
    return character
  }
  const c = await load(FACES[index % FACES.length])
  try {
    const kit = await load(COATS[lite ? 0 : (index + Math.floor(index / 3)) % COATS.length])
    try { uniform(c, kit, index) } finally { release(kit) }
    return new InfectedRig(c, index, lite, ground)
  } catch (error) {
    release(c)
    throw error
  }
}
