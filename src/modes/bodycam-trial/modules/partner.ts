import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { PARTNER_MODEL, dutyTint } from '../partnerUniform.ts'
import { plantFeet, playStride, standGait, strideFor } from '../../../engine/gait.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { makePartnerSteps, type PartnerStep } from '../partnerSteps.ts'
import { Partner } from '../partner.ts'
import { DUCK, PartnerDuck } from '../partnerDuck.ts'
import { makePartnerHaze } from '../partnerHaze.ts'
import type { BodycamAPI } from '../registry.ts'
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
  const { scene, state, settings } = api
  const mind = new Partner(state.player)
  const body = new Body(c)
  const boots = [c.bones.get('foot_l'), c.bones.get('foot_r')]
  const landed = makePartnerSteps()
  const ankle = new THREE.Vector3()
  const shoulder = c.bones.get('upperarm_r')!, hand = c.bones.get('hand_r')!
  c.root.name = 'Flashlight partner'
  body.play('Idle_Loop', 0)
  const duck = new PartnerDuck(), eye = new THREE.Vector3(), sight = new THREE.Vector3()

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
  let tracked: THREE.Object3D | undefined, chest: THREE.Object3D | undefined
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

      // The chest camera has settled by now, and a round follows its line.
      api.camera.getWorldPosition(eye)
      api.camera.getWorldDirection(sight)
      const { position: { y: floor }, down } = state.player
      const dodge = duck.update(dt, eye, sight, mind, floor, state.zombies, down)
      const warning = dodge && !line && mind.patrol.radio.say(dodge, state.time)
      if (warning) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: warning }))
      if (duck.amount || c.model.position.y) {
        // Bend the knees under the clip, so the boots stay where they were.
        plantFeet(body, () => floor, floor, -DUCK.hips * duck.amount, 1, dt)
        // A jog already leans, and folding it as far would put their nose on the tiles.
        const fold = DUCK.fold * (1 - 0.6 * Math.min(1, speed / 3.4))
        right.set(-Math.cos(mind.aim), 0, Math.sin(mind.aim))
        body.twist('spine_01', right, -fold * duck.amount)
        body.twist('neck_01', right, 0.3 * duck.amount) // eyes stay up on the threat
      }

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
      shoulder.getWorldPosition(wrist).addScaledVector(forward, 0.38).addScaledVector(up, -0.1)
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
      torch.rotation.set(-turn.pitch, mind.aim - turn.yaw, 0, 'YXZ')
      forward.set(0, 0, 1).applyQuaternion(torch.quaternion)
      torch.position.addScaledVector(forward, 0.082)
      turnHand(body, 'r', forward, pole.copy(up).negate())
      poseHands(body, dt, c.root.position.distanceTo(state.player.position), 'loose', 'grip')
    },
    dispose() {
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
