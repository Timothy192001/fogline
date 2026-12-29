import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { expose, wakeRate } from '../lurkerLight.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { RAGDOLL, Ragdoll } from '../../../engine/ragdoll.ts'
import {
  ZOMBIE, advance, firstHit, hearShot, makeZombie, place, sighting, spawnPoint, strike,
  type Capsule, type Part, type Vec, type Viewer, type Zombie,
} from '../zombieBrain.ts'

// Structural subset of the trial registry, so this file builds without it.
interface ZombieState {
  lights: THREE.Light[]
  player: { position: THREE.Vector3 }
  zombies: { root: THREE.Object3D; alive: boolean }[]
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

const GRIME = new THREE.Color(0.5, 0.48, 0.44)

/** Bones at the ends of each capsule. The head's runs on past its bone. */
const BODY: [from: string, to: string, radius: number, part: Part][] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.165, 'torso'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, Part][] => [
    ['upperarm', 'lowerarm', 0.06, 'limb'], ['lowerarm', 'hand', 0.055, 'limb'],
    ['thigh', 'calf', 0.095, 'limb'], ['calf', 'foot', 0.07, 'limb'],
  ].map(([a, b, r, p]) => [`${a}_${s}`, `${b}_${s}`, r, p] as [string, string, number, Part])),
]

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()

const anchors = ['Head', 'spine_03']
const sample = new THREE.Color()

// Read the last rendered pose and torch matrices together. The partner's
// beam rides a hand, so its local position and target aren't world points.
function flashlightExposure({ bones }: Character, lights: THREE.Light[]) {
  let strongest = 0
  for (const light of lights) {
    if (!(light instanceof THREE.SpotLight) || !light.visible || light.intensity <= 0) continue
    v.setFromMatrixPosition(light.matrixWorld)
    axis.setFromMatrixPosition(light.target.matrixWorld).sub(v).normalize()
    for (const name of anchors) {
      const bone = bones.get(name)
      if (!bone) continue
      w.setFromMatrixPosition(bone.matrixWorld).sub(v)
      const metres = w.length()
      const alignment = axis.dot(w.normalize())
      if (alignment <= 0) continue
      let reflector = 1
      // The chest lamp projects a patterned disc. Its RGB bytes are already
      // in memory. The alpha channel carries haze noise, not brightness.
      if (light.map instanceof THREE.DataTexture) {
        const { data, width, height } = light.map.image
        w.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(light.shadow.matrix)
        const x = Math.floor(w.x * width), y = Math.floor(w.y * height)
        if (!(x >= 0 && x < width && y >= 0 && y < height)) continue
        reflector = data[4 * (y * width + x)] / 255
        if (light.map.colorSpace === THREE.SRGBColorSpace) reflector = sample.setScalar(reflector).convertSRGBToLinear().r
      }
      strongest = Math.max(strongest, wakeRate(light, alignment, metres, reflector))
      if (strongest === 1) return 1
    }
  }
  return strongest
}

class Actor {
  readonly entry: { root: THREE.Object3D; alive: boolean }
  private readonly body: Body
  private readonly ragdoll: Ragdoll
  private flinch = 0
  private readonly recoil = new THREE.Vector3()
  private spun = 0
  private twitch = 0
  private twitchTo = 0
  private twitchIn = 0
  private readonly crook: number

  constructor(readonly character: Character, readonly mind: Zombie, private readonly state: ZombieState) {
    this.body = new Body(character)
    this.crook = 0.26 * mind.random() - 0.13
    this.ragdoll = new Ragdoll(character, () => state.player.position.y)
    character.root.visible = false
    // Grimy enough to keep its detail when the chest lamp is an arm's length away.
    character.root.traverse(o => {
      const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      material?.color?.multiply(GRIME)
    })
    this.entry = { root: character.root, alive: false }
  }

  appear(x: number, z: number, heading: number, mode: 'lurk' | 'shamble') {
    place(this.mind, x, z, heading, mode)
    this.ragdoll.reset()
    this.flinch = 0
    this.stand()
    this.entry.alive = this.character.root.visible = true
  }

  private stand() {
    const { mind, character: { root } } = this
    root.position.set(mind.x, this.state.player.position.y, mind.z)
    root.rotation.y = mind.heading
  }

  capsules(): Capsule[] {
    const { root, bones } = this.character
    root.updateWorldMatrix(true, true)
    return BODY.map(([from, to, radius, part]) => {
      bones.get(from)!.getWorldPosition(v)
      bones.get(to)!.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
      return { a: v.toArray(), b: w.toArray(), radius, part }
    })
  }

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
    this.flinch = 1
    this.recoil.set(dz, 0, -dx)
    // A hit off the centre line turns the shoulders with it.
    const { x, z } = this.mind
    this.spun = THREE.MathUtils.clamp(((at.x - x) * dz - (at.z - z) * dx) * 9, -1, 1)
  }

  private animate(dt: number) {
    const { body, mind } = this
    if (mind.mode === 'sprint') body.play('Sprint_Loop', 0.16, 0.35 + mind.speed * 0.19)
    else if (mind.mode === 'claw') body.play('Zombie_Scratch', 0.14, 1.7)
    else if (mind.mode === 'shamble') body.play('Zombie_Walk_Fwd_Loop', 0.22, Math.max(0.25, mind.speed * 1.05))
    else body.play('Zombie_Idle_Loop', mind.mode === 'stagger' ? 0.08 : 0.25, mind.mode === 'lurk' ? 0.5 : 1.3)
    body.update(dt)

    const calm = mind.mode === 'lurk'
    // The neck jerks to a new angle and holds it.
    this.twitchIn -= dt
    if (this.twitchIn <= 0) {
      this.twitchIn = (calm ? 1.6 : 0.22) + 1.1 * mind.random()
      this.twitchTo = (mind.random() * 2 - 1) * (calm ? 0.25 : 0.55)
    }
    this.twitch += (this.twitchTo - this.twitch) * (1 - Math.exp(-30 * dt))
    axis.set(Math.sin(mind.heading), 0, Math.cos(mind.heading))
    // Each one carries itself crooked, and sways over the bad leg.
    body.twist('spine_02', axis, this.crook + (mind.mode === 'shamble' ? 0.09 * Math.sin(mind.limp) : 0))
    body.twist('neck_01', axis, this.twitch - this.crook)
    if (mind.mode === 'sprint') body.twist('spine_01', v.set(axis.z, 0, -axis.x), 0.22) // head down, falling forward

    if (this.flinch > 0) {
      const jolt = this.flinch ** 2
      body.twist('spine_01', this.recoil, 0.3 * jolt)
      body.twist('spine_03', this.recoil, 0.4 * jolt)
      body.twist('spine_02', v.set(0, 1, 0), 0.65 * jolt * this.spun)
      body.twist('neck_01', this.recoil, -0.5 * jolt) // the head is left behind
      this.flinch = Math.max(0, this.flinch - dt * 3.2)
    }
  }

  update(dt: number, viewer: Viewer, others: Zombie[]) {
    const { mind } = this
    if (mind.mode === 'lurk') expose(mind, dt, flashlightExposure(this.character, this.state.lights))
    if (mind.mode === 'waiting') return
    advance(mind, viewer, others, dt)
    if (mind.mode === 'dead') {
      this.ragdoll.update(dt)
      return
    }
    this.stand()
    this.animate(dt)
    this.ragdoll.track(dt)
  }

  dispose() {
    this.ragdoll.stop()
    this.body.mixer.stopAllAction()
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
  let gone = false, clock = 0

  function viewer(): Viewer {
    camera.getWorldDirection(v)
    const flat = Math.hypot(v.x, v.z) || 1
    return { x: state.player.position.x, z: state.player.position.z, fx: v.x / flat, fz: v.z / flat }
  }

  async function load(id: string, index: number) {
    const low = api.settings.quality === 'low'
    const character = await loadCharacter(`models/${id}.json`, { lod: low })
    if (low) await character.detail.loaded
    if (gone) return
    if (low) setDetail(character, 'low')
    const actor = new Actor(character, makeZombie(101 + 37 * index), state)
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
    },
    dispose() {
      gone = true
      RAGDOLL.on = wasLimp
      for (const actor of actors) {
        actor.dispose()
        const at = state.zombies.indexOf(actor.entry)
        if (at >= 0) state.zombies.splice(at, 1)
      }
      actors.length = 0
    },
  })
}
