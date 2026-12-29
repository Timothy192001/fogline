import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { playStride, standGait, strideFor } from '../../../engine/gait.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { COVER, COVER_SHOT, CoverFire, type CoverShot, type Vec3 } from '../coverFire.ts'
import { FLASHLIGHT, MuzzlePulse } from '../lighting.ts'
import { Partner } from '../partner.ts'
import type { BodycamAPI } from '../registry.ts'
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

function join(api: BodycamAPI, c: Character) {
  const { scene, state, settings } = api
  const mind = new Partner(state.player)
  const body = new Body(c)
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
      if (mind.update(dt, state.player, state.zombies, state.time)) {
        window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: 'Behind you!' }))
      }
      const { x, z, speed, heading } = mind
      c.root.position.set(x, state.player.position.y, z)
      c.root.rotation.y = heading
      c.root.updateMatrixWorld(true)
      const stride = strideFor(speed)
      if (stride) playStride(body, stride.clip, 0.17, stride.ts)
      body.update(dt)
      if (!stride) standGait(body, heading, dt)

      // The torso leads the reaching arm. The wrist carries the lamp through
      // each stride, even when the target moves across the partner's path.
      const twist = Math.atan2(Math.sin(mind.aim - heading), Math.cos(mind.aim - heading))
      body.twist('spine_02', up, 0.42 * twist)
      body.twist('neck_01', up, 0.43 * twist)
      forward.set(Math.sin(mind.aim), 0, Math.cos(mind.aim))
      right.crossVectors(forward, up)
      // Both hands on the pistol, in front of the breastbone.
      shoulder.getWorldPosition(wrist).addScaledVector(right, -0.15)
        .addScaledVector(forward, 0.4 - 0.035 * kick).addScaledVector(up, -0.07 + 0.015 * kick)
      reach(body, 'r', wrist, pole.copy(right).multiplyScalar(0.55).sub(up))
      turnHand(body, 'r', forward, palm.copy(right).negate())
      hand.getWorldPosition(torch.position).addScaledVector(forward, 0.082).addScaledVector(up, 0.052)
        .addScaledVector(right, -0.028)
      wrist.copy(torch.position).addScaledVector(right, -0.044).addScaledVector(forward, -0.05).addScaledVector(up, -0.052)
      reach(body, 'l', wrist, pole.copy(right).multiplyScalar(-0.55).sub(up))
      turnHand(body, 'l', palm.copy(forward).addScaledVector(right, 0.35).normalize(), right)
      poseHands(body, dt, c.root.position.distanceTo(state.player.position), 'grip', 'trigger')

      const target = mind.target?.root.position
      if (target) aim.copy(target).addScaledVector(up, 1.16).sub(torch.position)
      else aim.copy(forward).multiplyScalar(5).addScaledVector(up, -0.52 + 0.35 * Math.sin(state.time * 1.2))
      // Account for the off-centre hand without snapping the beam behind the elbow.
      const yaw = Math.atan2(aim.dot(right), aim.dot(forward))
      const pitch = THREE.MathUtils.clamp(Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), -0.45, 0.22)
      torch.rotation.set(-pitch - 0.13 * kick, mind.aim - THREE.MathUtils.clamp(yaw, -0.22, 0.22), 0, 'YXZ')

      kick = Math.max(0, kick - dt / 0.2)
      way.set(0, 0, 1).applyQuaternion(torch.quaternion)
      muzzle.copy(torch.position).addScaledVector(way, MUZZLE)
      if (cover.update(dt, muzzle, way.angleTo(aim), mind.target, state.player.position, state.weapon.shots)) fire()
      const heat = pulse.advance(dt)
      if (flash) flash.intensity = FLASH * heat
      gun.pose(kick, heat / FLASHLIGHT.muzzleIntensity)
    },
    dispose() {
      body.mixer.stopAllAction()
      release(c)
      gun.dispose()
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
    const c = await loadCharacter(import.meta.env.BASE_URL + 'eras/modern/models/mod_rb_surv_man.json', { lod: low })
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
