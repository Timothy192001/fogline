import * as THREE from 'three'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { ZombiePose } from '../zombiePose.ts'
import { RAGDOLL, Ragdoll } from '../../../engine/ragdoll.ts'
import { meterBeam } from '../asylumMaterials.ts'
import {
  ZOMBIE, advance, firstHit, hearShot, makeZombie, place, sighting, spawnPoint, strike,
  type Part, type Vec, type Viewer, type Zombie,
} from '../zombieBrain.ts'
import { hallSolids, settle } from '../hallSolids.ts'
export { BODY } from '../zombiePose.ts'

// Structural subset of the trial registry, so this file builds without it.
interface ZombieState {
  player: { position: THREE.Vector3 }
  zombies: { root: THREE.Object3D; alive: boolean }[]
  lights: THREE.Light[]
}

interface ZombieHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  settings: { quality: string }
  state: ZombieState
  register(hooks: {
    order: number
    onInit(): void
    onUpdate(dt: number, state: ZombieState): void
    onShot(): void
    dispose(): void
  }): void
}

const CAST = ['rb_zombie_2', 'rb_zombie', 'rb_zombie_3']
/** Seconds before each first appears. The first is already in the hall. */
const ENTRANCE = [0, 6, 14]

/** Candela, from a shirt filling the beam. */
const BOUNCE = 0.42

const GRIME = new THREE.Color(0.5, 0.48, 0.44)

const SOLIDS = hallSolids()
const v = new THREE.Vector3()

class Actor {
  readonly entry: { root: THREE.Object3D; alive: boolean }
  private readonly pose: ZombiePose
  private readonly ragdoll: Ragdoll

  constructor(readonly character: Character, readonly mind: Zombie, private readonly state: ZombieState,
    private readonly lens: THREE.Vector3) {
    this.pose = new ZombiePose(character, mind)
    this.ragdoll = new Ragdoll(character, () => state.player.position.y)
    character.root.visible = false
    // Grimy enough to keep its detail when the chest lamp is an arm's length away.
    character.root.traverse(o => {
      const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (!material?.isMeshStandardMaterial) return
      material.color.multiply(GRIME)
      // Then meter it like the walls, or a face at arm's length burns out.
      const before = material.onBeforeCompile, key = material.customProgramCacheKey()
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer)
        shader.fragmentShader = meterBeam(shader.fragmentShader)
      }
      material.customProgramCacheKey = () => key + '|bodycam-metered'
    })
    this.entry = { root: character.root, alive: false }
  }

  appear(x: number, z: number, heading: number, mode: 'lurk' | 'shamble') {
    place(this.mind, x, z, heading, mode)
    this.ragdoll.reset()
    this.pose.reset()
    this.stand()
    this.entry.alive = this.character.root.visible = true
  }

  private stand() {
    const { mind, character: { root } } = this
    root.position.set(mind.x, this.state.player.position.y, mind.z)
    root.rotation.y = mind.heading
  }

  capsules() { return this.pose.capsules() }

  hit(part: Part, at: THREE.Vector3, way: THREE.Vector3) {
    const flat = Math.hypot(way.x, way.z) || 1
    const dx = way.x / flat, dz = way.z / flat
    if (strike(this.mind, part, dx, dz)) {
      this.entry.alive = false
      // Drop from the running pose with its momentum. A head shot folds, a body shot throws.
      const force = part === 'head' ? 1.1 : 1.9
      this.ragdoll.start(v.set(dx * force, 0.25, dz * force))
      return
    }
    this.pose.flinchFrom(this.mind, at, dx, dz)
  }

  update(dt: number, viewer: Viewer, others: Zombie[]) {
    const { mind } = this
    if (mind.mode === 'waiting') return
    if (advance(mind, viewer, others, dt)) {
      window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: mind.x, z: mind.z, across: mind.arm } }))
    }
    if (mind.mode === 'dead') {
      this.fall(dt)
      return
    }
    this.stand()
    this.pose.update(mind, dt, this.lens, Math.hypot(viewer.x - mind.x, viewer.z - mind.z),
      this.state.zombies, this.state.player.position.y)
    this.ragdoll.track(dt)
  }

  /** One ragdoll step at a time, so a slow frame cannot carry it through a wall. */
  private fall(dt: number) {
    const { ragdoll } = this
    for (let left = dt; left > 0 && ragdoll.running; left -= 1 / 60) {
      ragdoll.update(Math.min(left, 1 / 60))
      settle(ragdoll['p'], ragdoll['o'], SOLIDS)
    }
  }

  dispose() {
    this.ragdoll.stop()
    this.pose.body.mixer.stopAllAction()
    this.character.root.removeFromParent()
    // Geometry and textures belong to the loader's cache.
    this.character.root.traverse(o => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      ;(mesh.material as THREE.Material).dispose()
      mesh.skeleton.dispose()
    })
  }
}

export function registerBodycamModule(api: ZombieHost): void {
  const { scene, camera, state } = api
  const actors: Actor[] = []
  const random = makeZombie(77).random
  const wasLimp = RAGDOLL.on
  const lens = new THREE.Vector3()
  // At arm's length the chest lamp only reaches a zombie's shirt. The shirt
  // throws it back up under the chin. Always in the scene, usually at zero:
  // a change in the number of lights would recompile every material.
  const bounce = new THREE.PointLight(0xf3e6d2, 0, 2, 2)
  bounce.name = 'Bounce off a close body'
  let gone = false, clock = 0

  function viewer(): Viewer {
    camera.getWorldDirection(v)
    const flat = Math.hypot(v.x, v.z) || 1
    return { x: state.player.position.x, z: state.player.position.z, fx: v.x / flat, fz: v.z / flat }
  }

  function shine(dt: number, from: Viewer) {
    let want = 0
    for (const { entry, mind } of actors) {
      if (!entry.alive) continue
      const { distance, facing } = sighting(mind, from)
      want = Math.max(want, THREE.MathUtils.smoothstep(1.7 - distance, 0, 0.8) * THREE.MathUtils.smoothstep(facing, 0.6, 0.95))
    }
    bounce.intensity += (BOUNCE * want - bounce.intensity) * (1 - Math.exp(-14 * dt))
    bounce.position.set(-0.07, -0.3, -0.27).applyMatrix4(camera.matrixWorld)
  }

  async function load(id: string, index: number) {
    const low = api.settings.quality === 'low'
    const character = await loadCharacter(`models/${id}.json`, { lod: low })
    if (low) await character.detail.loaded
    if (gone) return
    if (low) setDetail(character, 'low')
    const actor = new Actor(character, makeZombie(101 + 37 * index), state, lens)
    actors.push(actor)
    state.zombies.push(actor.entry)
    scene.add(character.root)
    // Back turned, at the far edge of the light.
    if (index === 0) actor.appear(0.55, -6.3, 2.75, 'lurk')
    else actor.mind.timer = -Math.max(0, ENTRANCE[index] - clock)
  }

  api.register({
    order: 10, // after the chest camera, before anything that tracks a target
    onInit() {
      RAGDOLL.on = true
      scene.add(bounce)
      state.lights.push(bounce)
      CAST.forEach((id, i) => load(id, i).catch(error => console.warn('Bodycam Trial zombie did not load', id, error)))
    },
    onShot() {
      for (const { mind } of actors) hearShot(mind)
      // Where the player saw the lens pointing when they pulled the trigger.
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(new THREE.Vector3()), way = camera.getWorldDirection(new THREE.Vector3())
      let target: Actor | undefined, best = { distance: Infinity, part: 'torso' as Part }
      for (const actor of actors) {
        if (!actor.entry.alive) continue
        const hit = firstHit(from.toArray() as unknown as Vec, way.toArray() as unknown as Vec, actor.capsules())
        if (hit && hit.distance < best.distance) {
          best = hit
          target = actor
        }
      }
      target?.hit(best.part, from.addScaledVector(way, best.distance), way)
    },
    onUpdate(dt) {
      clock += dt
      camera.getWorldPosition(lens)
      const from = viewer(), minds = actors.map(a => a.mind)
      for (const actor of actors) {
        const { mind } = actor
        if (mind.mode === 'waiting') mind.timer += dt
        const ready = mind.mode === 'waiting' ? mind.timer >= 0 : mind.mode === 'dead' && mind.timer > ZOMBIE.corpse
        // Bodies are only cleared, and new ones only arrive, out of sight.
        const seen = mind.mode === 'dead' && sighting(mind, from).facing > 0.1
        const spot = ready && !seen ? spawnPoint(from, random) : null
        if (spot) actor.appear(spot.x, spot.z, Math.atan2(from.x - spot.x, from.z - spot.z), 'shamble')
        actor.update(dt, from, minds)
      }
      shine(dt, from)
    },
    dispose() {
      gone = true
      RAGDOLL.on = wasLimp
      bounce.removeFromParent()
      bounce.dispose()
      const lit = state.lights.indexOf(bounce)
      if (lit >= 0) state.lights.splice(lit, 1)
      for (const actor of actors) {
        actor.dispose()
        const at = state.zombies.indexOf(actor.entry)
        if (at >= 0) state.zombies.splice(at, 1)
      }
      actors.length = 0
    },
  })
}
