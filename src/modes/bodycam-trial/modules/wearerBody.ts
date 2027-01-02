import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { twoBone } from '../../../engine/gait.ts'
import { reach } from '../../../engine/hands.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { PARTNER_MODEL, dutyTint } from '../partnerUniform.ts'
import type { BodycamAPI } from '../registry.ts'
import { advanceGait, startGait, wrap } from '../wearerStep.ts'

/** From the lens back to the middle of the body, in metres: a chest and its vest. */
const STANDOFF = 0.23
/** Nearer than this to a lamp the body casts nothing. The flashlight is worn
 * on this chest, and would otherwise light the inside of it. */
const LAMP_GAP = 0.72
/** Leaning over to look down: radians at the steepest, and how far back the hips go. */
const LEAN = 0.34, SIT = 0.14
/** The partner's navy dye, turned to the olive of the wearer's sleeves and as light. */
const OLIVE = [2.5, 2.6, 1.55] as const
/** The pistol module draws the arms, and the lens is where the chin would be. */
const UNSEEN = /^(neck_01|Head|clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)/

function parts(c: Character) {
  return [...c.detail.high, ...c.detail.low, ...c.detail.far]
}

/** Geometry and textures are shared with the partner through the loader. */
function release(c: Character) {
  c.root.removeFromParent()
  const skeletons = new Set<THREE.Skeleton>()
  for (const mesh of parts(c)) {
    skeletons.add(mesh.skeleton)
    ;(mesh.material as THREE.Material).dispose()
    mesh.customDepthMaterial?.dispose()
  }
  for (const skeleton of skeletons) skeleton.dispose()
}

/** Shadows are cast by the whole body, but the lens only sees below the shoulders. */
function dress(c: Character) {
  const { bones } = c.detail.high[0].skeleton
  const unseen = { value: Float32Array.from(bones, b => UNSEEN.test(b.name) ? 1 : 0) }

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vAway;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAway = -mvPosition.z;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAway;')
      .replace('#include <clipping_planes_fragment>', `if (vAway < ${LAMP_GAP}) discard;`)
  }
  depth.customProgramCacheKey = () => 'bodycam-wearer-shadow'

  for (const mesh of parts(c)) {
    const material = mesh.material as THREE.MeshStandardMaterial
    const tint = dutyTint(mesh.name, material.name)
    if (tint) material.color.setRGB(tint[0] * OLIVE[0], tint[1] * OLIVE[1], tint[2] * OLIVE[2])
    const before = material.onBeforeCompile, key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer)
      shader.uniforms.unseen = unseen
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float unseen[${bones.length}];\nvarying float vUnseen;`)
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          vUnseen = dot(skinWeight, vec4(unseen[int(skinIndex.x)], unseen[int(skinIndex.y)], unseen[int(skinIndex.z)], unseen[int(skinIndex.w)]));`)
      shader.fragmentShader = meterBeam(shader.fragmentShader)
        .replace('#include <common>', '#include <common>\nvarying float vUnseen;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vUnseen > 0.5) discard;')
    }
    material.customProgramCacheKey = () => `${key}|bodycam-wearer-${bones.length}`
    mesh.customDepthMaterial = depth
    mesh.raycast = () => {} // no shot or sight line starts by hitting its owner
    mesh.frustumCulled = false // always underfoot
  }
}

function wear({ scene, camera, state }: BodycamAPI, c: Character) {
  const { player } = state
  const body = new Body(c)
  const walker = () => ({
    x: player.position.x, z: player.position.z, yaw: camera.rotation.y,
    vx: player.velocity.x, vz: player.velocity.z, stride: player.stride,
  })
  const gait = startGait(walker())
  const feet = (['r', 'l'] as const).map(s => ({
    s, foot: c.bones.get(`foot_${s}`)!, flat: new THREE.Quaternion(), rest: 0,
  }))
  const up = new THREE.Vector3(0, 1, 0)
  const ahead = new THREE.Vector3(), right = new THREE.Vector3(), knee = new THREE.Vector3(), at = new THREE.Vector3()
  const turn = new THREE.Quaternion(), parent = new THREE.Quaternion()
  c.root.name = 'Wearer body'
  c.root.userData.bodycamNoCollide = true
  body.play('Idle_Loop', 0)
  scene.add(c.root)

  return {
    update(dt: number) {
      // On the floor the lens has left the chest behind, so there is no pose to match.
      c.root.visible = !player.down
      const now = walker(), floor = player.position.y
      advanceGait(gait, now, dt)
      if (player.down) return

      const down = THREE.MathUtils.clamp(-camera.rotation.x / 1.3, 0, 1)
      ahead.set(-Math.sin(now.yaw), 0, -Math.cos(now.yaw))
      right.set(-ahead.z, 0, ahead.x)
      // Recoil and blows push the lens back. The chest behind it has to give way.
      const pushed = Math.min(0, at.subVectors(camera.position, player.position).dot(ahead))
      const lean = LEAN * down
      const sink = THREE.MathUtils.clamp(camera.position.y - floor - player.height, -0.2, 0.02)
      const stretch = 0.07 * Math.min(1, player.speed / 1.85) + 0.05 * down
      c.root.position.copy(player.position).addScaledVector(ahead, pushed - STANDOFF - SIT * down)
      c.root.rotation.y = gait.hips + Math.PI // the model faces +Z
      c.model.position.y = sink - stretch
      c.root.updateMatrixWorld(true)
      body.update(dt)
      for (const f of feet) {
        f.foot.getWorldQuaternion(f.flat)
        f.rest = f.foot.getWorldPosition(at).y - floor - c.model.position.y
      }

      // The chest faces where the lens does, over hips that catch up later.
      const wind = wrap(now.yaw - gait.hips)
      body.twist('spine_01', up, 0.45 * wind)
      body.twist('spine_03', up, 0.55 * wind)
      body.twist('spine_01', right, -0.6 * lean)
      body.twist('spine_02', right, -0.4 * lean)

      gait.boots.forEach((boot, i) => {
        const { s, foot, flat, rest } = feet[i]
        knee.set(-Math.sin(boot.yaw), 0.15, -Math.cos(boot.yaw))
        at.set(boot.x, floor + rest + boot.lift, boot.z)
        twoBone(body, `thigh_${s}`, `calf_${s}`, `foot_${s}`, at, knee)
        right.set(Math.cos(boot.yaw), 0, -Math.sin(boot.yaw))
        turn.setFromAxisAngle(up, wrap(boot.yaw - gait.hips))
          .premultiply(parent.setFromAxisAngle(right, -boot.pitch)).multiply(flat)
        foot.parent!.getWorldQuaternion(parent)
        body.setLocal(foot, turn.premultiply(parent.invert()))
        foot.updateMatrixWorld(true)
        // The toes stay on the tile as the heel comes up.
        if (boot.down && boot.pitch > 0) body.twist(`ball_${s}`, right, boot.pitch)
      })

      // Both hands together at the chest, for the shadow.
      right.set(-ahead.z, 0, ahead.x)
      for (const side of [1, -1] as const) {
        at.copy(camera.position).addScaledVector(ahead, 0.18).addScaledVector(up, -0.34).addScaledVector(right, 0.05 * side)
        reach(body, side > 0 ? 'r' : 'l', at, knee.copy(right).multiplyScalar(0.8 * side).sub(up))
      }
    },
    dispose() {
      body.mixer.stopAllAction()
      release(c)
    },
  }
}

/** The chest camera is worn by somebody: boots and legs under the lens, and a
 * whole body's shadow for whichever lamp is behind it. */
export function registerBodycamModule(api: BodycamAPI): void {
  let gone = false
  let wearer: ReturnType<typeof wear> | undefined

  async function load() {
    // Low quality and phones get the simple model, which casts no shadow.
    const simple = api.settings.quality === 'low' || matchMedia('(pointer: coarse)').matches
    const c = await loadCharacter(import.meta.env.BASE_URL + PARTNER_MODEL, { lod: simple })
    await c.detail.loaded
    if (gone || !['r', 'l'].every(s => c.bones.has(`foot_${s}`))) return release(c)
    dress(c)
    if (simple) setDetail(c, 'low')
    wearer = wear(api, c)
  }

  api.register({
    order: 12, // after everything that moves the chest camera
    onInit() { void load().catch(error => { if (!gone) console.warn('Bodycam Trial wearer unavailable', error) }) },
    onUpdate(dt) { wearer?.update(dt) },
    dispose() {
      gone = true
      wearer?.dispose()
      wearer = undefined
    },
  })
}
