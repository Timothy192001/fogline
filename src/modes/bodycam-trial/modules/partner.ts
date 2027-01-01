import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { PARTNER_MODEL, dutyTint } from '../partnerUniform.ts'
import { playStride, standGait, strideFor } from '../../../engine/gait.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { makePartnerSteps, type PartnerStep } from '../partnerSteps.ts'
import { COVER, COVER_SHOT, CoverFire, type CoverShot, type Vec3 } from '../coverFire.ts'
import { FLASHLIGHT, MuzzlePulse } from '../lighting.ts'
import { Partner } from '../partner.ts'
import { makePartnerHaze } from '../partnerHaze.ts'
import type { BodycamAPI } from '../registry.ts'
import { TorchWrist } from '../partnerTorch.ts'
import { LAMP, MUZZLE, makeSidearm } from '../sidearm.ts'

/** Against the player's own muzzle flash. Falls off slowly, or the shooter goes
 * solid white before the walls light up. */
const FLASH = 0.12

// The loader shares geometry and texture maps. Only the skeleton and cloned
// materials belong to this instance, including the lower-detail variants.
function release(c: Character) {
  c.root.removeFromParent()
  const skeletons = new Set<THREE.Skeleton>()
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    skeletons.add(mesh.skeleton)
    ;(mesh.material as THREE.Material).dispose()
  }
  for (const skeleton of skeletons) skeleton.dispose()
}

/** The materials are this copy's own, so nobody else's soldiers change. */
function dress(c: Character) {
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    const material = mesh.material as THREE.MeshStandardMaterial
    const tint = dutyTint(mesh.name, material.name)
    if (tint) material.color.setRGB(...tint)
  }
}

function join(api: BodycamAPI, c: Character) {
  const { scene, state, settings } = api
  const mind = new Partner(state.player)
  const body = new Body(c)
  const boots = [c.bones.get('foot_l'), c.bones.get('foot_r')]
  const landed = makePartnerSteps()
  const ankle = new THREE.Vector3()
  const shoulder = c.bones.get('upperarm_r')!, hand = c.bones.get('hand_r')!
  const cover = new CoverFire(), pulse = new MuzzlePulse()
  let kick = 0
  c.root.name = 'Flashlight partner'
  body.play('Idle_Loop', 0)

  const gun = makeSidearm()
  const torch = gun.root
  // Narrower and slightly warmer than the player's blue-white chest light.
  // Avoid another full-scene shadow pass on auto and low quality.
  const beam = new THREE.SpotLight(0xfff0d4, 42, 11, 0.31, 0.84, 1.5)
  beam.name = 'Partner flashlight'
  beam.castShadow = settings.quality === 'high' || settings.quality === 'medium'
  beam.shadow.mapSize.setScalar(256)
  beam.shadow.camera.near = 0.08
  beam.shadow.bias = -0.0001
  beam.position.set(0, LAMP.y, LAMP.z)
  beam.target.position.set(0, LAMP.y, 1)
  torch.add(beam, beam.target)
  const disposeHaze = makePartnerHaze(beam, settings.quality)
  // Always in the scene, dark between shots: adding a light recompiles every
  // material. Low quality makes do with the flash itself.
  const flash = settings.quality === 'low' ? undefined : new THREE.PointLight(0xffbd76, 0, 10, 1.1)
  if (flash) {
    flash.name = 'Partner muzzle flash'
    flash.position.set(0, 0.03, MUZZLE + 0.12)
    torch.add(flash)
    state.lights.push(flash)
  }
  const up = new THREE.Vector3(0, 1, 0)
  const forward = new THREE.Vector3(), right = new THREE.Vector3()
  const wrist = new THREE.Vector3(), pole = new THREE.Vector3(), aim = new THREE.Vector3()
  const palm = new THREE.Vector3(), muzzle = new THREE.Vector3(), way = new THREE.Vector3()
  const turn = new TorchWrist()
  let tracked: THREE.Object3D | undefined, chest: THREE.Object3D | undefined

  function fire() {
    kick = 1
    pulse.fire()
    const slip = () => COVER.spread * (Math.random() + Math.random() - 1) * 2
    const shot = way.clone().addScaledVector(right, slip()).addScaledVector(up, slip()).normalize()
    window.dispatchEvent(new CustomEvent<CoverShot>(COVER_SHOT, {
      detail: { from: muzzle.toArray() as Vec3, way: shot.toArray() as Vec3 },
    }))
  }
  scene.add(c.root, torch)
  state.lights.push(beam)

  return {
    update(dt: number) {
      // The asylum can finish compiling after the character has joined.
      const asylum = scene.children.some(child => child.name === 'Asylum corridor')
      mind.update(dt, state.player, state.zombies, state.time, asylum)
      const { line, pitch } = mind.patrol
      if (line) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: line }))
      const { x, z, speed, heading } = mind
      c.root.position.set(x, state.player.position.y, z)
      c.root.rotation.y = heading
      c.root.updateMatrixWorld(true)
      const stride = strideFor(speed)
      if (stride) playStride(body, stride.clip, 0.17, mind.backpedal ? -stride.ts : stride.ts)
      body.update(dt)
      if (!stride) standGait(body, heading, dt)

      for (let foot = 0; foot < boots.length; foot++) {
        const bone = boots[foot]
        if (!bone) continue
        bone.getWorldPosition(ankle)
        if (landed(foot, ankle.y - c.root.position.y, !!stride, state.time)) {
          const at = new THREE.Vector3(ankle.x, c.root.position.y, ankle.z)
          window.dispatchEvent(new CustomEvent<PartnerStep>('bodycam:partner-step', { detail: { at, speed } }))
        }
      }

      // The torso leads the reaching arm. The wrist carries the lamp through
      // each stride, even when the target moves across the partner's path.
      const twist = Math.atan2(Math.sin(mind.aim - heading), Math.cos(mind.aim - heading))
      body.twist('spine_02', up, 0.42 * twist)
      body.twist('neck_01', up, 0.43 * twist)
      forward.set(Math.sin(mind.aim), 0, Math.cos(mind.aim))
      right.crossVectors(forward, up)
      // Both hands on the pistol, in front of the breastbone. Each round
      // drives them back and up a little.
      shoulder.getWorldPosition(wrist).addScaledVector(right, -0.15)
        .addScaledVector(forward, 0.4 - 0.035 * kick).addScaledVector(up, -0.07 + 0.015 * kick)
      reach(body, 'r', wrist, pole.copy(right).multiplyScalar(0.55).sub(up))
      hand.getWorldPosition(torch.position).addScaledVector(up, 0.052).addScaledVector(right, -0.028)

      // Sample the current pose after the zombie update. Unrigged contacts
      // retain the standing aim point, and an empty hall gets a slow sweep.
      const target = mind.target?.root
      if (target !== tracked) {
        tracked = target instanceof THREE.Object3D ? target : undefined
        chest = tracked?.getObjectByName('spine_03')
      }
      if (target) {
        if (chest) chest.getWorldPosition(aim)
        else aim.copy(target.position).addScaledVector(up, 1.16)
        aim.sub(torch.position)
      } else {
        aim.copy(forward).addScaledVector(up, Math.tan(pitch))
      }
      // The wrists follow the chest smoothly. The kick throws the muzzle up.
      turn.update(dt, aim.dot(right), aim.y, aim.dot(forward))
      torch.rotation.set(-turn.pitch - 0.13 * kick, mind.aim - turn.yaw, 0, 'YXZ')
      way.set(0, 0, 1).applyQuaternion(torch.quaternion)
      torch.position.addScaledVector(way, 0.082)
      turnHand(body, 'r', way, palm.copy(right).negate())
      // The support hand cups the grip from below and to the left.
      wrist.copy(torch.position).addScaledVector(right, -0.044).addScaledVector(forward, -0.05).addScaledVector(up, -0.052)
      reach(body, 'l', wrist, pole.copy(right).multiplyScalar(-0.55).sub(up))
      turnHand(body, 'l', palm.copy(forward).addScaledVector(right, 0.35).normalize(), right)
      poseHands(body, dt, c.root.position.distanceTo(state.player.position), 'grip', 'trigger')

      kick = Math.max(0, kick - dt / 0.2)
      muzzle.copy(torch.position).addScaledVector(way, MUZZLE)
      if (cover.update(dt, muzzle, way.angleTo(aim), mind.target, state.player.position, state.weapon.shots)) fire()
      const heat = pulse.advance(dt)
      if (flash) flash.intensity = FLASH * heat
      gun.pose(kick, heat / FLASHLIGHT.muzzleIntensity)
    },
    dispose() {
      body.mixer.stopAllAction()
      release(c)
      disposeHaze()
      gun.dispose() // and the beam and flash it carries off with it
      for (const light of [beam, flash]) {
        const i = light ? state.lights.indexOf(light) : -1
        if (i >= 0) state.lights.splice(i, 1)
        light?.dispose()
      }
    },
  }
}

export function registerBodycamModule(api: BodycamAPI) {
  let gone = false
  let partner: ReturnType<typeof join> | undefined
  async function load() {
    const low = api.settings.quality === 'low'
    const c = await loadCharacter(import.meta.env.BASE_URL + PARTNER_MODEL, { lod: low })
    await c.detail.loaded
    if (gone || !c.bones.has('hand_r') || !c.bones.has('upperarm_r')) return release(c)
    dress(c)
    if (low) setDetail(c, 'low')
    partner = join(api, c)
  }
  api.register({
    order: 15, // after the zombies publish this frame's poses
    onInit() { void load().catch(error => { if (!gone) console.warn('Partner unavailable', error) }) },
    onUpdate(dt) { partner?.update(dt) },
    dispose() {
      gone = true
      partner?.dispose()
      partner = undefined
    },
  })
}
