import { soleLift, soleSamples } from '../zombieSoles.ts'
import { SHOT_HIT, type ShotHit } from '../shotHit.ts'
import * as THREE from 'three'
import { StumbleRig } from '../stumbleRig.ts'
import { clearLine, concealed, entrance } from '../zombieDoors.ts'
import { Body } from '../../../engine/body.ts'
import { Charge } from '../chargeRig.ts'
import { expose, wakeRate } from '../lurkerLight.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { RAGDOLL, Ragdoll } from '../../../engine/ragdoll.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { CrawlRig } from '../crawlRig.ts'
import { COVER_SHOT, type CoverShot } from '../coverFire.ts'
import {
  ZOMBIE, advance, armKick, firstHit, hearShot, makeZombie, place, sighting, spawnPoint, strike, swipeArc,
  type Arm, type Capsule, type Hit, type Part, type Vec, type Viewer, type Zombie,
} from '../zombieBrain.ts'
import { hallSolids, settle } from '../hallSolids.ts'
import { strideSample } from '../ragdollStride.ts'
import { zombieStep } from '../zombieSteps.ts'

// Structural subset of the trial registry, so this file builds without it.
interface ZombieState {
  player: { position: THREE.Vector3 }
  zombies: { root: THREE.Object3D; alive: boolean }[]
  /** Every torch in here can wake the lurker. */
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
/** How many come in through a doorway, when one is out of sight, and not from behind. */
const BY_DOOR = 0.75

/** Candela, from a shirt filling the beam. */
const BOUNCE = 0.42

const GRIME = new THREE.Color(0.5, 0.48, 0.44)

/** Bones at the ends of each capsule. The head's runs on past its bone. */
export const BODY: [from: string, to: string, radius: number, part: Part, arm?: Arm][] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.165, 'torso'],
  ...(['l', 'r'] as const).flatMap((side): typeof BODY => [
    [`upperarm_${side}`, `lowerarm_${side}`, 0.06, 'limb', { side, forearm: false }],
    [`lowerarm_${side}`, `hand_${side}`, 0.055, 'limb', { side, forearm: true }],
    [`thigh_${side}`, `calf_${side}`, 0.095, 'limb'],
    [`calf_${side}`, `foot_${side}`, 0.07, 'limb'],
  ]),
]

const SOLIDS = hallSolids()

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()
const side = new THREE.Vector3(), pole = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)

const anchors = ['Head', 'spine_03']
/** modules/bounce.ts's fill light, named there. */
const BOUNCE_LAMP = 'Flashlight bounce'
const sample = new THREE.Color()

// Read the last rendered pose and torch matrices together. The partner's
// beam rides a hand, so its local position and target aren't world points.
function flashlightExposure({ bones }: Character, lights: THREE.Light[]) {
  let strongest = 0
  for (const light of lights) {
    if (!(light instanceof THREE.SpotLight) || !light.visible || light.intensity <= 0) continue
    // Only a torch held on it counts. The bounce off a lit wall is a wide,
    // soft fill at the wall itself, and is not a flashlight finding a face.
    if (light.name === BOUNCE_LAMP) continue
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
  readonly entry: { root: THREE.Object3D; alive: boolean; hidden?: boolean }
  private readonly body: Body
  private readonly soles: { mesh: THREE.SkinnedMesh; samples: number[] }[]
  private readonly ragdoll: Ragdoll
  private readonly charge: Charge
  private flinch = 0
  private legHit = false
  /** How far a round in the leg has folded the knee this frame, 0 to 1. */
  private buckle = 0
  private readonly recoil = new THREE.Vector3()
  private arm?: Arm
  private readonly shoulderTorque = new THREE.Vector3()
  private readonly elbowTorque = new THREE.Vector3()
  private spun = 0
  /** How far it is into a grab, 0 to 1. */
  private grab = 0
  private twitch = 0
  private readonly stumble = new StumbleRig()
  private twitchTo = 0
  private twitchIn = 0
  private posed = false
  private readonly crook: number
  private readonly crawl = new CrawlRig()

  constructor(readonly character: Character, readonly mind: Zombie, private readonly state: ZombieState,
    private readonly lens: THREE.Vector3) {
    this.body = new Body(character)
    this.crook = 0.26 * mind.random() - 0.13
    this.ragdoll = new Ragdoll(character, () => state.player.position.y)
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

  appear(x: number, z: number, heading: number, mode: 'lurk' | 'shamble', route?: Zombie['route']) {
    place(this.mind, x, z, heading, mode, route)
    this.posed = false
    this.ragdoll.reset()
    this.flinch = this.grab = this.buckle = 0
    this.legHit = false
    this.arm = undefined
    this.character.model.position.y = 0
    this.character.root.userData.bodycamZombie = undefined
    this.stand()
    // Behind a wall it can be heard, but nobody can call it out or shoot it yet.
    this.entry.hidden = !!route
    this.entry.alive = !route
    this.character.root.visible = true
  }

  private stand() {
    const { mind, character: { root } } = this
    root.position.set(mind.x, this.state.player.position.y, mind.z)
    root.rotation.y = mind.heading
  }

  capsules(): Capsule[] {
    const { root, bones } = this.character
    root.updateWorldMatrix(true, true)
    return BODY.map(([from, to, radius, part, arm]) => {
      bones.get(from)!.getWorldPosition(v)
      bones.get(to)!.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
      const leg = /^(thigh|calf)/.test(from) ? from.endsWith('l') ? 'l' : 'r' : undefined
      return { a: v.toArray(), b: w.toArray(), radius, part, leg, arm }
    })
  }

  hit({ part, leg, arm }: Hit, at: THREE.Vector3, way: THREE.Vector3) {
    const flat = Math.hypot(way.x, way.z) || 1
    const dx = way.x / flat, dz = way.z / flat
    if (strike(this.mind, part, dx, dz, leg)) {
      this.entry.alive = false
      // Drop from the running pose with its momentum. A head shot folds, a body shot throws.
      const force = part === 'head' ? 1.1 : 1.9
      this.ragdoll.start(v.set(dx * force, 0.25, dz * force))
      return
    }
    // Keep the moment of the shot about each joint in world space. A round
    // down the length of the arm barely turns it, a broadside hit swings it.
    this.arm = arm
    if (arm) {
      const { bones } = this.character
      this.shoulderTorque.subVectors(at, bones.get(`upperarm_${arm.side}`)!.getWorldPosition(v)).cross(way)
      this.elbowTorque.subVectors(at, bones.get(`lowerarm_${arm.side}`)!.getWorldPosition(v)).cross(way)
    }
    this.flinch = 1
    this.legHit = !!leg
    if (this.mind.down) {
      const { bones, root } = this.character
      // The green box and the microphone follow it down.
      root.userData.bodycamZombie ??= { head: bones.get('Head'), chest: bones.get('spine_03'), down: true }
    }
    this.recoil.set(dz, 0, -dx)
    // A hit off the centre line turns the shoulders with it.
    const { x, z } = this.mind
    this.spun = THREE.MathUtils.clamp(((at.x - x) * dz - (at.z - z) * dx) * 9, -1, 1)
  }

  private recoilArm({ side, forearm }: Arm, remaining: number) {
    const { bones } = this.character
    const shoulder = `upperarm_${side}`, elbow = `lowerarm_${side}`
    const joint = bones.get(elbow)!.getWorldPosition(axis)
    const upper = bones.get(shoulder)!.getWorldPosition(v).sub(joint).negate().normalize()
    const lower = bones.get(`hand_${side}`)!.getWorldPosition(w).sub(joint).normalize()
    const bend = upper.angleTo(lower)
    axis.crossVectors(upper, lower).normalize()
    const lever = forearm ? axis.dot(this.elbowTorque) : 0
    const kick = armKick(remaining, this.shoulderTorque.length(), lever, bend)
    // Bend first, then carry the whole chain with the shoulder.
    this.body.twist(elbow, axis, kick.elbow)
    this.body.twist(shoulder, axis.copy(this.shoulderTorque).normalize(), kick.shoulder)
  }

  private animate(dt: number) {
    const { body, mind } = this
    if (mind.mode === 'sprint') body.play('Sprint_Loop', 0.16, 0.35 + mind.speed * 0.19)
    // It rears up out of its hunch. Every zombie clip stoops below a chest camera's
    // sight at this range. The arms are grapple()'s.
    else if (mind.mode === 'claw') body.play('Idle_Loop', 0.22, 1.6)
    else if (mind.mode === 'shamble') body.play('Zombie_Walk_Fwd_Loop', 0.22, Math.max(0.25, mind.speed * 1.05))
    else body.play('Zombie_Idle_Loop', mind.mode === 'stagger' ? 0.08 : 0.25, mind.mode === 'lurk' ? 0.5 : 1.3)
    const action = body.action(body.current)
    const before = action?.time ?? 0
    body.update(dt)
    // Publish a single-frame contact for the optional foley module.
    this.character.root.userData.bodycamStep = action
      ? zombieStep(body.current, before, action.time, action.getClip().duration, action.getEffectiveWeight())
      : undefined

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
    body.twist('spine_02', axis, this.crook + (mind.mode === 'shamble' ? (mind.legs ? 0.2 : 0.09) * Math.sin(mind.limp) : 0))
    body.twist('neck_01', axis, this.twitch - this.crook)
    if (mind.mode === 'sprint') body.twist('spine_01', v.set(axis.z, 0, -axis.x), 0.22) // head down, falling forward
    // Off its legs there is nothing left to trip.
    if (!mind.down) this.stumble.update(body, mind, this.state.zombies, this.state.player.position.y, dt)

    // Turn the face first. The neck inherits the shoulders' share of the yaw.
    if (Math.abs(mind.turnLead) > 0.001) {
      const up = v.set(0, 1, 0)
      body.twist('spine_02', up, 0.4 * mind.turnLead)
      body.twist('neck_01', up, 0.6 * mind.turnLead)
    }

    this.grapple(dt)

    // A round in the leg folds the knee and leaves the shoulders alone. One
    // in the arm swings that arm and barely moves the trunk.
    if (this.flinch > 0 && !this.legHit) {
      const jolt = this.flinch ** 2 * (this.arm ? 0.35 : 1)
      body.twist('spine_01', this.recoil, 0.3 * jolt)
      body.twist('spine_03', this.recoil, 0.4 * jolt)
      body.twist('spine_02', v.set(0, 1, 0), 0.65 * jolt * this.spun)
      body.twist('neck_01', this.recoil, -0.5 * jolt) // the head is left behind
    }
    // The knee goes once update() has laid the charge over the clip.
    this.buckle = this.legHit ? Math.min(1, 6 * (1 - this.flinch)) * this.flinch ** 0.6 : 0
    this.flinch = Math.max(0, this.flinch - dt * (this.legHit ? 2 : 3.2))
    if (this.flinch > 0 && this.arm) this.recoilArm(this.arm, this.flinch)
  }

  /** Leans its face into the lens and swipes across it, one arm then the other. */
  private grapple(dt: number) {
    const { body, mind, lens } = this
    const on = mind.mode === 'claw'
    this.grab += ((on ? 1 : 0) - this.grab) * (1 - Math.exp(-(on ? 11 : 7) * dt))
    // On the floor its hands belong to the crawl.
    if (mind.down) return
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
    if (mind.mode === 'lurk') expose(mind, dt, flashlightExposure(this.character, this.state.lights))
    if (mind.mode === 'waiting') return
    if (advance(mind, viewer, others, dt)) {
      window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: mind.x, z: mind.z, across: mind.arm } }))
    }
    if (mind.mode === 'dead') {
      this.fall(dt)
      return
    }
    if (this.entry.hidden && !(mind.route && concealed(mind, viewer))) {
      this.entry.hidden = false
      this.entry.alive = true
    }
    // A shot arrives between frames. Keep the previous pose so start() can
    // measure each joint's velocity against the pose the player actually saw.
    // The root has not been moved yet, so it is still where that pose stood.
    const sample = strideSample(mind, this.character.root.position, dt, this.posed, this.flinch)
    if (sample === 'hold') return
    if (sample === 'before') this.ragdoll.track(dt)
    this.stand()
    this.animate(dt)
    const distance = Math.hypot(viewer.x - mind.x, viewer.z - mind.z)
    this.charge.pose(this.body, mind.mode === 'sprint', mind.heading, distance, dt)
    // Last, over everything else: a buckled knee, or the drop to the tiles and the crawl.
    this.crawl.pose(this.body, mind, this.buckle, distance, dt)
    // On spawn, flinch or a position correction, seed with zero velocity.
    if (sample === 'after') this.ragdoll.track(dt)
    this.posed = true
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

  /** One round, the player's or the partner's. `cover` rounds only ever
   * count as body hits: they buy time, and the kills are the player's. */
  function bullet(from: THREE.Vector3, way: THREE.Vector3, cover = false) {
    for (const { mind } of actors) hearShot(mind)
    let target: Actor | undefined, best: Hit = { distance: Infinity, part: 'torso' }
    for (const actor of actors) {
      if (!actor.entry.alive) continue
      const hit = firstHit(from.toArray() as unknown as Vec, way.toArray() as unknown as Vec, actor.capsules())
      // Walls stop a round. An arm round the door frame does not hide behind it.
      if (hit && hit.distance < best.distance && clearLine(from, v.copy(from).addScaledVector(way, hit.distance))) {
        best = hit
        target = actor
      }
    }
    if (!target) return
    const point = from.addScaledVector(way, best.distance)
    const hit: Hit = cover && best.part === 'head' ? { distance: best.distance, part: 'torso' } : best
    target.hit(hit, point, way)
    // Tell the hooks after this one, synchronously and for this round only,
    // what it struck. The foley plays the impact at that point.
    const detail: ShotHit<typeof target.entry, THREE.Vector3> = {
      zombie: target.entry, part: hit.part, leg: hit.leg, point, killed: !target.entry.alive, cover,
    }
    window.dispatchEvent(new CustomEvent(SHOT_HIT, { detail }))
  }
  function covered(e: Event) {
    const { from, way } = (e as CustomEvent<CoverShot>).detail
    bullet(new THREE.Vector3(...from), new THREE.Vector3(...way), true)
  }

  api.register({
    order: 10, // after the chest camera, before anything that tracks a target
    onInit() {
      RAGDOLL.on = true
      scene.add(bounce)
      state.lights.push(bounce)
      window.addEventListener(COVER_SHOT, covered)
      CAST.forEach((id, i) => load(id, i).catch(error => console.warn('Bodycam Trial zombie did not load', id, error)))
    },
    onShot() {
      // Where the player saw the lens pointing when they pulled the trigger.
      camera.updateWorldMatrix(true, false)
      bullet(camera.getWorldPosition(new THREE.Vector3()), camera.getWorldDirection(new THREE.Vector3()))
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
        // The plain corridor has no doorways to come through.
        const route = ready && !seen && random() < BY_DOOR && scene.getObjectByName('Asylum corridor')
          ? entrance(from, minds, random) : null
        const spot = ready && !seen && !route ? spawnPoint(from, random) : null
        if (route) actor.appear(route[0].x, route[0].z, Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z), 'shamble', route)
        if (spot) actor.appear(spot.x, spot.z, Math.atan2(from.x - spot.x, from.z - spot.z), 'shamble')
        actor.update(dt, from, minds)
      }
      shine(dt, from)
    },
    dispose() {
      gone = true
      window.removeEventListener(COVER_SHOT, covered)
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
