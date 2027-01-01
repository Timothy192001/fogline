import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { PARTNER_MODEL, dutyTint } from '../partnerUniform.ts'
import { playStride, standGait, strideFor } from '../../../engine/gait.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { makePartnerSteps, type PartnerStep } from '../partnerSteps.ts'
import { Partner } from '../partner.ts'
import { makePartnerHaze } from '../partnerHaze.ts'
import type { BodycamAPI } from '../registry.ts'
import { Struggle } from '../partnerGrab.ts'
import { TorchWrist } from '../partnerTorch.ts'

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
  const { scene, state, settings, reducedMotion } = api
  const mind = new Partner(state.player)
  const body = new Body(c)
  const boots = [c.bones.get('foot_l'), c.bones.get('foot_r')]
  const landed = makePartnerSteps()
  const ankle = new THREE.Vector3()
  const shoulder = c.bones.get('upperarm_r')!, hand = c.bones.get('hand_r')!
  c.root.name = 'Flashlight partner'
  body.play('Idle_Loop', 0)

  const torch = new THREE.Group()
  const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.018, 0.19, 12),
    new THREE.MeshStandardMaterial({ color: 0x22252a, metalness: 0.5, roughness: 0.39 }))
  casing.rotation.x = Math.PI / 2
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.023, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff5d7 }))
  lens.position.z = 0.096
  torch.add(casing, lens)
  // Narrower and slightly warmer than the player's blue-white chest light.
  // Avoid another full-scene shadow pass on auto and low quality.
  const beam = new THREE.SpotLight(0xfff0d4, 42, 11, 0.31, 0.84, 1.5)
  beam.name = 'Partner flashlight'
  beam.castShadow = settings.quality === 'high' || settings.quality === 'medium'
  beam.shadow.mapSize.setScalar(256)
  beam.shadow.camera.near = 0.08
  beam.shadow.bias = -0.0001
  beam.position.set(0, 0, 0.1)
  beam.target.position.set(0, 0, 1)
  torch.add(beam, beam.target)
  const disposeHaze = makePartnerHaze(beam, settings.quality)
  const up = new THREE.Vector3(0, 1, 0)
  const forward = new THREE.Vector3(), right = new THREE.Vector3()
  const wrist = new THREE.Vector3(), pole = new THREE.Vector3(), aim = new THREE.Vector3()
  const turn = new TorchWrist()
  const struggle = new Struggle()
  let tracked: THREE.Object3D | undefined, chest: THREE.Object3D | undefined
  scene.add(c.root, torch)
  state.lights.push(beam)
  state.partner = mind

  return {
    update(dt: number) {
      // The asylum can finish compiling after the character has joined.
      const asylum = scene.children.some(child => child.name === 'Asylum corridor')
      mind.update(dt, state.player, state.zombies, state.time, asylum)
      const { line, pitch } = mind.patrol
      struggle.update(dt, mind)
      mind.struck = 0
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
      // Bent back off a zombie that has hold of them, and thrown by each blow.
      const fight = struggle.pose()
      if (struggle.weight) {
        body.twist('spine_01', right, 0.5 * fight.lean)
        body.twist('spine_03', right, 0.5 * fight.lean)
        body.twist('spine_01', forward, fight.roll)
        body.twist('spine_02', up, fight.turn)
        body.twist('neck_01', right, 0.35 * fight.lean) // face turned up and away
      }
      // At close quarters the lamp is held in and wide, or it would go through the zombie.
      shoulder.getWorldPosition(wrist).addScaledVector(forward, 0.38 - 0.26 * struggle.weight).addScaledVector(up, -0.1)
        .addScaledVector(right, 0.24 * struggle.weight)
      reach(body, 'r', wrist, pole.copy(right).multiplyScalar(0.4).sub(up))
      hand.getWorldPosition(torch.position).addScaledVector(up, -0.032)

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
      turn.update(dt, aim.dot(right), aim.y, aim.dot(forward))
      const wild = reducedMotion ? 0.3 : 1
      torch.rotation.set(-turn.pitch - wild * fight.lampPitch, mind.aim - turn.yaw + wild * fight.lampYaw, 0, 'YXZ')
      forward.set(0, 0, 1).applyQuaternion(torch.quaternion)
      torch.position.addScaledVector(forward, 0.082)
      turnHand(body, 'r', forward, pole.copy(up).negate())
      if (struggle.weight && target) {
        // The free arm is all that keeps its teeth off them.
        const shoulderL = c.bones.get('upperarm_l'), handL = c.bones.get('hand_l')
        if (shoulderL && handL) {
          if (chest) chest.getWorldPosition(aim)
          else aim.copy(target.position).addScaledVector(up, 1.25)
          wrist.copy(shoulderL.getWorldPosition(wrist)).sub(aim).setY(0).normalize().multiplyScalar(0.15)
          aim.add(wrist)
          handL.getWorldPosition(wrist).lerp(aim, struggle.weight)
          right.crossVectors(pole.set(Math.sin(mind.aim), 0, Math.cos(mind.aim)), up)
          reach(body, 'l', wrist, pole.copy(right).multiplyScalar(-0.7).sub(up))
          if (struggle.weight > 0.5) turnHand(body, 'l', aim.copy(up), pole.set(Math.sin(mind.aim), 0, Math.cos(mind.aim)))
        }
      }
      poseHands(body, dt, c.root.position.distanceTo(state.player.position), struggle.weight > 0.3 ? 'claw' : 'loose', 'grip')
    },
    dispose() {
      if (state.partner === mind) delete state.partner
      body.mixer.stopAllAction()
      release(c)
      torch.removeFromParent()
      const i = state.lights.indexOf(beam)
      if (i >= 0) state.lights.splice(i, 1)
      disposeHaze()
      beam.dispose()
      casing.geometry.dispose()
      casing.material.dispose()
      lens.geometry.dispose()
      lens.material.dispose()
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
