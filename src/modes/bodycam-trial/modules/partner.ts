import * as THREE from 'three'
import type { SquadSoldier } from '../squad.ts'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { PARTNER_MODEL, dutyTint } from '../partnerUniform.ts'
import { playStride, standGait, strideFor } from '../../../engine/gait.ts'
import { Hands, poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { makePartnerSteps, type PartnerStep } from '../partnerSteps.ts'
import { Partner } from '../partner.ts'
import { makePartnerHaze } from '../partnerHaze.ts'
import type { BodycamAPI } from '../registry.ts'
import { TORCH_GRIP, TorchWrist } from '../partnerTorch.ts'

// The loader shares geometry and texture maps. Only the skeleton and cloned
// materials belong to this instance, including the lower-detail variants.
export function release(c: Character) {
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

// Keep the wide bezel at the lens, with a narrow barrel under the fingers.
// One surface and material for the whole casing.
function torchCasing() {
  const r = TORCH_GRIP.radius
  const profile = [
    [0, -0.073], [0.013, -0.073], [0.013, -0.070], [r, -0.068], [r, 0.042],
    [0.015, 0.045], [0.015, 0.055], [0.026, 0.074], [0.026, 0.095], [0, 0.095],
  ]
  return new THREE.LatheGeometry(profile.map(([radius, z]) => new THREE.Vector2(radius, z)), 16)
}

export function join(api: BodycamAPI, c: Character, soldier?: SquadSoldier) {
  const { scene, state, settings } = api
  const leader = soldier ? undefined : new Partner(state.player, api.field)
  const mind = soldier ?? leader!
  dress(c)
  const body = new Body(c)
  const boots = [c.bones.get('foot_l'), c.bones.get('foot_r')]
  const landed = makePartnerSteps()
  const ankle = new THREE.Vector3()
  const shoulder = c.bones.get('upperarm_r')!, hand = c.bones.get('hand_r')!
  c.root.name = 'Flashlight partner'
  body.play('Idle_Loop', 0)

  const grip = !api.field && !soldier
  if (grip && c.detail.level === 'low') {
    // The simplified uniform collapses the fingers into the handle. These
    // meshes share a skeleton. Keep the Low material, head and equipment.
    const uniform = c.detail.low.find(m => m.name === 'body_lod')
    const detailed = c.detail.high.find(m => m.name === 'body')
    if (uniform && detailed) uniform.geometry = detailed.geometry
  }
  const torch = new THREE.Group()
  const casing = new THREE.Mesh(grip ? torchCasing() : new THREE.CylinderGeometry(0.026, 0.018, 0.19, 12),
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
  if (api.field) beam.intensity = 2
  beam.castShadow = !api.field && (settings.quality === 'high' || settings.quality === 'medium')
  beam.shadow.mapSize.setScalar(256)
  beam.shadow.camera.near = 0.08
  beam.shadow.bias = -0.0001
  beam.position.set(0, 0, 0.1)
  beam.target.position.set(0, 0, 1)
  if (!soldier) torch.add(beam, beam.target)
  const disposeHaze = api.field ? () => {} : makePartnerHaze(beam, settings.quality)
  const up = new THREE.Vector3(0, 1, 0)
  const forward = new THREE.Vector3(), right = new THREE.Vector3()
  const wrist = new THREE.Vector3(), pole = new THREE.Vector3(), aim = new THREE.Vector3()
  let hold: Hands | undefined
  const turn = new TorchWrist()
  let tracked: THREE.Object3D | undefined, chest: THREE.Object3D | undefined
  scene.add(c.root, torch)
  if (!soldier) state.lights.push(beam)

  function wrapHand(dt: number) {
    // Slide the grip back along the same ray so the elbow can bend without
    // steering the beam. Solve the arm once the wrist has a firm seat.
    const g = TORCH_GRIP, q = torch.quaternion
    torch.position.addScaledVector(forward, -g.tuck)
    wrist.fromArray(g.wrist).applyQuaternion(q).add(torch.position)
    reach(body, 'r', wrist, pole.fromArray(g.elbow).applyQuaternion(q))
    turnHand(body, 'r', aim.fromArray(g.fingers).applyQuaternion(q), pole.fromArray(g.palm).applyQuaternion(q))

    // The grip is already closed when the partner appears. Remove random
    // finger variation and curl the longer fingers around the cylinder.
    hold ??= new Hands(body, 0)
    hold.set('loose')
    hold.pose(dt, true)
    body.twist('index_01_r', forward, -0.1)
    body.twist('middle_01_r', forward, 0.15)
    body.twist('ring_01_r', forward, 0.13)
    body.aim('thumb_01_r', 'thumb_02_r', pole.fromArray(g.thumbBase).applyQuaternion(q))
    body.aim('thumb_02_r', 'thumb_03_r', pole.fromArray(g.thumbTip).applyQuaternion(q))
  }

  return {
    torch,
    update(dt: number) {
      let pitch = 0
      if (leader) {
        // The asylum can finish compiling after the character has joined.
        const asylum = scene.children.some(child => child.name === 'Asylum corridor')
        if (api.field && state.dark && Math.hypot(leader.x - state.player.position.x, leader.z - state.player.position.z) > 6) {
          leader.x = state.player.position.x - 1.2
          leader.z = state.player.position.z - 1
        }
        leader.update(dt, state.player, state.zombies, state.time, asylum)
        if (api.field) {
          const ph = api.field.waves.phase
          if (ph === 'defending' || ph === 'clear' || ph === 'victory') {
            const tz = api.field.waves.currentTrenchZ()
            leader.z = THREE.MathUtils.clamp(leader.z, tz - 0.62, tz + 0.62)
          }
        }
        pitch = leader.patrol.pitch
        const { line } = leader.patrol
        if (line) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: line }))
      }
      const { x, z, speed, heading } = mind
      c.root.position.set(x, api.field ? api.field.groundY(x, z) : state.player.position.y, z)
      c.root.rotation.y = heading
      c.root.updateMatrixWorld(true)
      const stride = strideFor(speed)
      if (stride) playStride(body, stride.clip, 0.17, mind.backpedal ? -stride.ts : stride.ts)
      body.update(dt)
      if (!stride) standGait(body, heading, dt)

      for (let foot = 0; leader && foot < boots.length; foot++) {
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
      if (grip) torch.position.copy(wrist)
      else {
        reach(body, 'r', wrist, pole.copy(right).multiplyScalar(0.4).sub(up))
        hand.getWorldPosition(torch.position)
      }
      torch.position.addScaledVector(up, -0.032)

      // Sample the current pose after the zombie update. Unrigged contacts
      // retain the standing aim point, and an empty hall gets a slow sweep.
      const target = soldier ? state.zombies[soldier.targetIndex]?.root : leader?.target?.root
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
      if (grip) return wrapHand(dt)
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
