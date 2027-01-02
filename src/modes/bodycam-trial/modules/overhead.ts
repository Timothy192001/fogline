import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { OVERHEAD, Upstairs, overheadBudget, shed, sift, speckLook, type Footfall, type Speck } from '../overhead.ts'
import type { BodycamAPI } from '../registry.ts'
import { dustTexture } from './impacts.ts'

const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)

/** White specks, lit by whatever beam or flash finds them. One draw call,
 * and none of its instances while nobody is walking. */
function build(count: number) {
  const map = dustTexture()
  const material = new THREE.MeshLambertMaterial({ map, color: 0xcfc6b4, transparent: true, depthWrite: false })
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fade;\nvarying float vFade;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFade = fade;')
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;')
  }
  const geometry = new THREE.PlaneGeometry()
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(count), 1)
  geometry.setAttribute('fade', fade)
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = 'Overhead dust'
  mesh.receiveShadow = true
  mesh.frustumCulled = false // it falls all along the hall
  mesh.userData.bodycamNoCollide = true // the HUD's sight line looks past it
  mesh.count = 0 // drawn empty from the first frame, so no step waits for a shader
  return {
    mesh, fade,
    dispose() {
      mesh.removeFromParent()
      mesh.dispose()
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}

/** Somebody walks the floor above, toward the wearer, and stops. The sound
 * (modules/foley.ts) and the hanging lamps (modules/ceilingLamps.ts) follow
 * the same `bodycam:overhead` event as the dust. */
export function registerBodycamModule({ scene, camera, settings, state, register }: BodycamAPI): void {
  const budget = overheadBudget(settings.quality)
  const random = generator(6607), upstairs = new Upstairs(random)
  const specks: (Speck | undefined)[] = []
  const at = new THREE.Vector3(), lens = new THREE.Vector3(), way = new THREE.Vector3(), scale = new THREE.Vector3()
  const facing = new THREE.Quaternion(), turn = new THREE.Quaternion(), matrix = new THREE.Matrix4()
  const AXIS = new THREE.Vector3(0, 0, 1)
  let dust: ReturnType<typeof build> | undefined
  let next = 0, landed = 0

  function clear() {
    const { position, down } = state.player
    return !down && state.zombies.every(({ alive, root }) => !alive || !root.visible
      || Math.hypot(root.position.x - position.x, root.position.z - position.z) > OVERHEAD.clear)
  }

  register({
    order: 6, // before the foley, so a boot is heard on the frame it lands
    onInit() {
      dust = build(budget.specks)
      scene.add(dust.mesh)
    },
    onUpdate(dt) {
      if (!dust) return
      const { mesh, fade } = dust
      const floor = state.player.position.y
      camera.getWorldDirection(way)
      const step = upstairs.advance(dt, { z: state.player.position.z, fz: way.z, clear: clear() })
      if (step) {
        window.dispatchEvent(new CustomEvent<Footfall>('bodycam:overhead', { detail: step }))
        for (const speck of shed(step, floor, budget, random)) specks[next++ % budget.specks] = speck
        // Said once. After that the wearer knows what it is.
        if (++landed === 4) {
          window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: 'Footsteps. Right above us.', live: true } }))
        }
      }
      if (!specks.length) return

      camera.getWorldQuaternion(facing)
      camera.getWorldPosition(lens)
      let falling = false
      specks.forEach((p, i) => {
        if (!p) return
        if (!sift(p, dt, floor)) {
          specks[i] = undefined
          mesh.setMatrixAt(i, NOTHING)
          return
        }
        falling = true
        const { size, tall, alpha, lean } = speckLook(p)
        at.set(p.x, p.y, p.z)
        // Thin it out against the lens instead of filling the frame.
        fade.setX(i, alpha * THREE.MathUtils.smoothstep(at.distanceTo(lens), 0.25, 0.9))
        turn.setFromAxisAngle(AXIS, lean).premultiply(facing)
        mesh.setMatrixAt(i, matrix.compose(at, turn, scale.set(size, tall, size)))
      })
      if (!falling) specks.length = next = 0
      mesh.count = specks.length
      mesh.instanceMatrix.needsUpdate = fade.needsUpdate = true
    },
    dispose() {
      specks.length = 0
      dust?.dispose()
      dust = undefined
    },
  })
}
