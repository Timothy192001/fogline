import { GRENADE_BLAST_RADIUS, MELEE_RANGE } from '../trenchActions.ts'
import { soleLift, soleSamples } from '../zombieSoles.ts'
import * as THREE from 'three'
import { StumbleRig } from '../stumbleRig.ts'
import { Body } from '../../../engine/body.ts'
import { Charge } from '../chargeRig.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { RAGDOLL, Ragdoll } from '../../../engine/ragdoll.ts'
import { meterBeam } from '../asylumMaterials.ts'
import {
  ZOMBIE, advance, firstHit, hearShot, makeZombie, place, sighting, spawnPoint, strike, swipeArc,
  type Capsule, type Part, type Vec, type Viewer, type Zombie,
} from '../zombieBrain.ts'
import { ENTRY, type Daybreak } from '../daybreak.ts'
import { hallSolids, settle } from '../hallSolids.ts'
import { beamCoverage } from '../closeBeam.ts'

// Structural subset of the trial registry, so this file builds without it.
interface ZombieState {
  player: { position: THREE.Vector3 }
  zombies: { root: THREE.Object3D; alive: boolean }[]
  lights: THREE.Light[]
}

interface ZombieHost {
  field?: Daybreak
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
  } | { order: number; onBeforeRender(): void }): void
}

const CAST = ['rb_zombie_2', 'rb_zombie', 'rb_zombie_3']
/** Seconds before each first appears. The first is already in the hall. */
const ENTRANCE = [0, 6, 14]

/** Candela, from a shirt filling the beam. */
const BOUNCE = 0.42

const GRIME = new THREE.Color(0.5, 0.48, 0.44)

/** Bones at the ends of each capsule. The head's runs on past its bone. */
export const BODY: [from: string, to: string, radius: number, part: Part][] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.165, 'torso'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, Part][] => [
    ['upperarm', 'lowerarm', 0.06, 'limb'], ['lowerarm', 'hand', 0.055, 'limb'],
    ['thigh', 'calf', 0.095, 'limb'], ['calf', 'foot', 0.07, 'limb'],
  ].map(([a, b, r, p]) => [`${a}_${s}`, `${b}_${s}`, r, p] as [string, string, number, Part])),
]

const SOLIDS = hallSolids()

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()
const side = new THREE.Vector3(), pole = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)

class Actor {
  readonly entry: { root: THREE.Object3D; alive: boolean }
  private readonly body: Body
  private readonly soles: { mesh: THREE.SkinnedMesh; samples: number[] }[]
  private readonly ragdoll: Ragdoll
  private readonly charge: Charge
  private flinch = 0
  private readonly recoil = new THREE.Vector3()
  private spun = 0
  /** How far it is into a grab, 0 to 1. */
  private grab = 0
  private twitch = 0
  private readonly stumble = new StumbleRig()
  private twitchTo = 0
  private twitchIn = 0
  private readonly crook: number
  private lodElapsed = 0
  countedDead = true

  constructor(readonly character: Character, readonly mind: Zombie, private readonly state: ZombieState,
    private readonly lens: THREE.Vector3, private readonly field?: Daybreak, private readonly phone = false) {
    this.body = new Body(character)
    this.crook = 0.26 * mind.random() - 0.13
    this.ragdoll = new Ragdoll(character, () => this.floorY())
    this.charge = new Charge(mind.pace)
    character.root.visible = false
    const { detail } = character
    this.soles = detail[detail.level].map(mesh => ({ mesh, samples: soleSamples(mesh.geometry.attributes.position) }))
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

  private floorY(): number {
    return this.field ? this.field.groundY(this.mind.x, this.mind.z) : this.state.player.position.y
  }

  appear(x: number, z: number, heading: number, mode: 'lurk' | 'shamble') {
    place(this.mind, x, z, heading, mode)
    this.ragdoll.reset()
    this.flinch = this.grab = 0
    this.countedDead = false
    this.stand()
    this.entry.alive = this.character.root.visible = true
  }

  hide() {
    this.mind.mode = 'waiting'
    this.mind.timer = -1
    this.ragdoll.stop()
    this.countedDead = true
    this.entry.alive = this.character.root.visible = false
  }

  private stand() {
    const { mind, character: { root } } = this
    root.position.set(mind.x, this.floorY(), mind.z)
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
    // It rears up out of its hunch. Every zombie clip stoops below a chest camera's
    // sight at this range. The arms are grapple()'s.
    else if (mind.mode === 'claw') body.play('Idle_Loop', 0.22, 1.6)
    else if (mind.mode === 'shamble') body.play('Zombie_Walk_Fwd_Loop', 0.22, Math.max(0.25, mind.speed * 1.05))
    else body.play('Zombie_Idle_Loop', mind.mode === 'stagger' ? 0.08 : 0.25, mind.mode === 'lurk' ? 0.5 : 1.3)
    body.update(dt)

    // Body.update refreshed the skeleton and the inverse bind transform.
    // Mesh-local Y excludes last frame's lift. Keep the floor origin on
    // the root for AI, footsteps and ragdolls, moving only the posed model.
    let low = Infinity
    for (const { mesh, samples } of this.soles) {
      for (const index of samples) low = Math.min(low, mesh.getVertexPosition(index, v).y)
    }
    const { model } = this.character
    const sprint = body.action('Sprint_Loop')
    model.position.y = soleLift(low * model.scale.y, sprint?.isRunning() ? sprint.getEffectiveWeight() : 0)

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
    this.stumble.update(body, mind, this.state.zombies, this.floorY(), dt)

    // Turn the face first. The neck inherits the shoulders' share of the yaw.
    if (Math.abs(mind.turnLead) > 0.001) {
      const up = v.set(0, 1, 0)
      body.twist('spine_02', up, 0.4 * mind.turnLead)
      body.twist('neck_01', up, 0.6 * mind.turnLead)
    }

    this.grapple(dt)

    if (this.flinch > 0) {
      const jolt = this.flinch ** 2
      body.twist('spine_01', this.recoil, 0.3 * jolt)
      body.twist('spine_03', this.recoil, 0.4 * jolt)
      body.twist('spine_02', v.set(0, 1, 0), 0.65 * jolt * this.spun)
      body.twist('neck_01', this.recoil, -0.5 * jolt) // the head is left behind
      this.flinch = Math.max(0, this.flinch - dt * 3.2)
    }
  }

  /** Leans its face into the lens and swipes across it, one arm then the other. */
  private grapple(dt: number) {
    const { body, mind, lens } = this
    const on = mind.mode === 'claw'
    this.grab += ((on ? 1 : 0) - this.grab) * (1 - Math.exp(-(on ? 11 : 7) * dt))
    const near = lens.distanceTo(this.character.root.position)
    poseHands(body, dt, near, on ? 'grab' : 'relaxed')
    if (this.grab < 0.02) return
    const { out, up: height, weight } = swipeArc(mind.swipe)
    side.set(-axis.z, 0, axis.x) // its right
    body.twist('spine_01', side, -this.grab * (0.15 + 0.1 * Math.max(0, weight)))
    body.twist('spine_02', up, this.grab * 0.3 * weight * mind.arm)
    body.twist('neck_01', side, this.grab * 0.12) // eyes stay on the player
    for (const arm of [1, -1] as const) {
      const s = arm > 0 ? 'r' : 'l', swiping = arm === mind.arm
      const shoulder = body.bone(`upperarm_${s}`), elbow = body.bone(`lowerarm_${s}`), hand = body.bone(`hand_${s}`)
      if (!shoulder || !elbow || !hand) continue
      // The idle hand hangs on at the shoulder strap, clear of the lens.
      v.copy(lens).addScaledVector(axis, -0.19)
        .addScaledVector(side, arm * (swiping ? out : 0.2)).addScaledVector(up, swiping ? height : -0.1)
      hand.getWorldPosition(w)
      v.lerpVectors(w, v, this.grab)
      // Bend the arm where it is already bent, then ease the elbow out and down.
      elbow.getWorldPosition(pole).sub(shoulder.getWorldPosition(w)).normalize().multiplyScalar(1 - this.grab)
        .addScaledVector(side, 0.7 * arm * this.grab).addScaledVector(up, -0.6 * this.grab)
      reach(body, s, v, pole)
      if (this.grab > 0.5) turnHand(body, s, v.copy(axis).addScaledVector(up, 0.7).normalize(), pole.copy(up).multiplyScalar(-0.7).add(axis).normalize())
    }
  }

  update(dt: number, viewer: Viewer, others: Zombie[]) {
    const { mind } = this
    if (mind.mode === 'waiting') return
    if (advance(mind, viewer, others, dt, this.field)) {
      window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: mind.x, z: mind.z, across: mind.arm } }))
    }
    if (mind.mode === 'dead') {
      this.fall(dt)
      return
    }
    this.stand()
    const dist = Math.hypot(viewer.x - mind.x, viewer.z - mind.z)
    if (this.field) {
      const highCut = this.phone ? 8 : 14
      const lowCut = this.phone ? 18 : 30
      setDetail(this.character, dist < highCut ? 'high' : dist < lowCut ? 'low' : 'far')
      const farCut = this.phone ? 28 : 48
      if (dist > farCut && mind.mode !== 'claw' && this.flinch <= 0) {
        this.lodElapsed += dt
        if (this.lodElapsed < 0.028) return
        const step = this.lodElapsed
        this.lodElapsed = 0
        this.animate(step)
        this.charge.pose(this.body, mind.mode === 'sprint', mind.heading, dist, step)
        return
      }
      dt += this.lodElapsed
      this.lodElapsed = 0
    }
    this.animate(dt)
    this.charge.pose(this.body, mind.mode === 'sprint', mind.heading, dist, dt)
    this.ragdoll.track(dt)
  }

  /** One ragdoll step at a time, so a slow frame cannot carry it through a wall. */
  private fall(dt: number) {
    const { ragdoll } = this
    for (let left = dt; left > 0 && ragdoll.running; left -= 1 / 60) {
      ragdoll.update(Math.min(left, 1 / 60))
      settle(ragdoll['p'], ragdoll['o'], this.field?.walls ?? SOLIDS)
    }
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
  const { scene, camera, state, field } = api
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

  const beamAxis = new THREE.Vector3()
  const patches = [['spine_01', 0.165], ['spine_03', 0.165], ['Head', 0.13]] as const

  function shine(dt: number, from: Viewer, beam?: THREE.SpotLight) {
    if (beam) beamAxis.subVectors(beam.target.position, beam.position).normalize()
    const spread = beam ? Math.tan(beam.angle) : 0
    let want = 0
    for (const { entry, mind, character } of actors) {
      if (!entry.alive) continue
      const { distance, facing } = sighting(mind, from)
      const strength = THREE.MathUtils.smoothstep(1.7 - distance, 0, 0.8) * THREE.MathUtils.smoothstep(facing, 0.6, 0.95)
      if (strength <= want) continue
      if (!beam) {
        want = strength
        continue
      }
      // Sample only nearby poses. One patch filling the cone is enough,
      // even when several bodies overlap in front of the lens.
      for (const [name, radius] of patches) {
        const bone = character.bones.get(name)
        if (!bone) continue
        const coverage = beamCoverage(beam.position, beamAxis, spread, bone.getWorldPosition(v), radius)
        want = Math.max(want, strength * coverage)
        if (coverage === 1) break
      }
    }
    bounce.intensity += (BOUNCE * want - bounce.intensity) * (1 - Math.exp(-14 * dt))
    bounce.position.set(-0.07, -0.3, -0.27).applyMatrix4(camera.matrixWorld)
  }

  let elapsed = 0
  if (!field) {
    // The scaffold torch is already mounted before optional modules register.
    const fallback = state.lights.find(light => light instanceof THREE.SpotLight)
    api.register({
      order: 45, // after the chest light and close aim, before reflections
      onBeforeRender() {
        if (gone) return
        const lamp = state.lights.find(light => light.name === 'Body flashlight') ?? fallback
        if (!(lamp instanceof THREE.SpotLight) || !lamp.visible || lamp.intensity <= 0) {
          bounce.intensity = 0
          return
        }
        shine(elapsed, viewer(), lamp)
      },
    })
  }

  const phone = api.settings.quality === 'low' ||
    (api.settings.quality === 'auto' && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)

  async function load(id: string, index: number) {
    const low = api.settings.quality === 'low'
    const character = await loadCharacter(`models/${id}.json`, { lod: low || !!field })
    if (low || field) await character.detail.loaded
    if (gone) return
    if (low) setDetail(character, 'low')
    const actor = new Actor(character, makeZombie(101 + 37 * index), state, lens, field, phone)
    actors.push(actor)
    state.zombies.push(actor.entry)
    scene.add(character.root)
    // Back turned, at the far edge of the light.
    if (field) {
      // Wave defense spawns zombies through field.waves once the wave begins.
      actor.hide()
    } else if (index === 0) actor.appear(0.55, -6.3, 2.75, 'lurk')
    else actor.mind.timer = -Math.max(0, ENTRANCE[index] - clock)
  }

  const onSquadHit = (event: Event) => {
    const detail = (event as CustomEvent<{ root: THREE.Object3D; from: THREE.Vector3; part: Part }>).detail
    if (!detail) return
    const actor = actors.find(a => a.entry.root === detail.root && a.entry.alive)
    if (!actor) return
    const to = actor.entry.root.position.clone().add(new THREE.Vector3(0, detail.part === 'head' ? 1.52 : 1.15, 0))
    const dir = to.clone().sub(detail.from).normalize()
    actor.hit(detail.part, to, dir)
    for (const { mind } of actors) hearShot(mind)
  }

  const onTrenchReset = () => {
    for (const actor of actors) actor.hide()
  }

  const onMelee = () => {
    if (!field) return
    camera.updateWorldMatrix(true, false)
    const from = camera.getWorldPosition(new THREE.Vector3())
    const way = camera.getWorldDirection(new THREE.Vector3())
    way.y = 0
    if (way.lengthSq() < 1e-6) way.set(0, 0, -1)
    else way.normalize()
    const to = new THREE.Vector3()
    for (const actor of actors) {
      if (!actor.entry.alive) continue
      to.set(actor.mind.x - from.x, 0, actor.mind.z - from.z)
      const dist = to.length()
      if (dist > MELEE_RANGE || dist < 1e-4) continue
      const dir = to.clone().divideScalar(dist)
      if (dir.dot(way) < 0.35) continue
      // Heavy shove: knocks back and deals a lethal or staggering blow at point-blank range
      actor.mind.x += dir.x * 0.95
      actor.mind.z += dir.z * 0.95
      field.constrain(actor.mind, 0.48)
      const hitAt = actor.entry.root.position.clone().add(new THREE.Vector3(0, 1.3, 0))
      actor.hit(dist < 1.6 ? 'head' : 'torso', hitAt, dir)
    }
  }

  const onGrenadeBlast = (event: Event) => {
    if (!field) return
    const center = (event as CustomEvent<{ x: number; y: number; z: number }>).detail
    if (!center) return
    const dir = new THREE.Vector3()
    for (const actor of actors) {
      if (!actor.entry.alive) continue
      const dx = actor.mind.x - center.x
      const dz = actor.mind.z - center.z
      const dist = Math.hypot(dx, dz)
      if (dist > GRENADE_BLAST_RADIUS) continue
      const inv = dist > 1e-3 ? 1 / dist : 1
      dir.set(dx * inv, 0.35, dz * inv).normalize()
      const hitAt = actor.entry.root.position.clone().add(new THREE.Vector3(0, 1.25, 0))
      // Direct kill within 4.2 m; heavy hit on outer edge
      actor.hit(dist <= 4.2 ? 'head' : 'torso', hitAt, dir)
      if (actor.entry.alive && dist <= 4.8) actor.hit('head', hitAt, dir)
    }
    for (const { mind } of actors) hearShot(mind)
  }

  api.register({
    order: 10, // after the chest camera, before anything that tracks a target
    onInit() {
      RAGDOLL.on = true
      scene.add(bounce)
      state.lights.push(bounce)
      if (field) {
        window.addEventListener('bodycam:squad-hit', onSquadHit)
        window.addEventListener('bodycam:trench-reset', onTrenchReset)
        window.addEventListener('bodycam:melee', onMelee)
        window.addEventListener('bodycam:grenade-blast', onGrenadeBlast)
      }
      const count = field ? Math.min(ENTRY.length, phone ? 18 : 30) : CAST.length
      for (let i = 0; i < count; i++) {
        const id = CAST[i % CAST.length]
        void load(id, i).catch(error => console.warn('Bodycam Trial zombie did not load', id, error))
      }
    },
    onShot() {
      for (const { mind } of actors) hearShot(mind)
      // Where the player saw the lens pointing when they pulled the trigger.
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(new THREE.Vector3()), way = camera.getWorldDirection(new THREE.Vector3())
      let target: Actor | undefined, best = { distance: Infinity, part: 'torso' as Part }
      for (const actor of actors) {
        if (!actor.entry.alive || (field && !field.clear(from, actor.mind))) continue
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
      if (field) {
        // Count newly killed zombies toward the active wave.
        for (const actor of actors) {
          if (!actor.entry.alive && !actor.countedDead) {
            actor.countedDead = true
            const caption = field.waves.onZombieKilled()
            if (caption) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: caption } }))
          }
        }
        // Spawn pending wave zombies across no man's land using idle or settled rigs.
        while (field.waves.pendingSpawns() > 0) {
          const free = actors.find(a => a.mind.mode === 'waiting') ??
            actors.find(a => a.mind.mode === 'dead' && a.mind.timer > 2.2)
          if (!free) break
          const spot = field.waves.consumeSpawn(random)
          if (!spot) break
          free.appear(spot.x, spot.z, Math.atan2(from.x - spot.x, from.z - spot.z), 'shamble')
          hearShot(free.mind)
        }
        for (const actor of actors) actor.update(dt, from, minds)
      } else {
        for (const actor of actors) {
          const { mind } = actor
          if (mind.mode === 'waiting') mind.timer += dt
          const ready = mind.mode === 'waiting' ? mind.timer >= 0 : mind.mode === 'dead' && mind.timer > ZOMBIE.corpse
          // Bodies are only cleared, and new ones only arrive, out of sight.
          const view = sighting(mind, from)
          const seen = view.facing > 0.1
          const spot = ready && !seen ? spawnPoint(from, random) : null
          if (spot) actor.appear(spot.x, spot.z, Math.atan2(from.x - spot.x, from.z - spot.z), 'shamble')
          actor.update(dt, from, minds)
        }
      }
      if (field) shine(dt, from)
      else elapsed = dt
    },
    dispose() {
      gone = true
      if (field) {
        window.removeEventListener('bodycam:squad-hit', onSquadHit)
        window.removeEventListener('bodycam:trench-reset', onTrenchReset)
        window.removeEventListener('bodycam:melee', onMelee)
        window.removeEventListener('bodycam:grenade-blast', onGrenadeBlast)
      }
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
