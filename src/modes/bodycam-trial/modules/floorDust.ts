import * as THREE from 'three'
import { decayNoise, generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import {
  FALLING, FLOOR_DUST, driftDust, dustBudget, dustLook, land, makeFoot, makeLander, plant, scuffDust, slapDust,
  slapStrength, type Dust, type Foot, type Lander,
} from '../floorDust.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)

/** Lumpy, soft-edged and white. The light gives it its colour. */
function puffTexture(side = 64) {
  const pixels = decayNoise(side)
  for (let i = 0; i < side * side; i++) {
    const r = Math.hypot(2 * (i % side + 0.5) / side - 1, 2 * (Math.floor(i / side) + 0.5) / side - 1)
    const lumps = 0.12 + 0.88 * (pixels[i * 4] / 255) ** 1.5
    pixels.fill(255, i * 4, i * 4 + 3)
    pixels[i * 4 + 3] = 255 * lumps * Math.max(0, 1 - r) ** 1.2
  }
  const texture = new THREE.DataTexture(pixels, side, side)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function makeCloud(count: number, floor: { value: number }) {
  const map = puffTexture()
  // Lit by the scene, so it only shows where a beam, a lamp or the muzzle
  // flash finds it, and sits in the same shadows as the floor.
  const material = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false })
  material.color.setRGB(...FLOOR_DUST.colour)
  material.onBeforeCompile = shader => {
    shader.uniforms.floorY = floor
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fade;\nuniform float floorY;\nvarying vec2 vDust;')
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vDust = vec2(fade, (modelMatrix * instanceMatrix * vec4(position, 1.0)).y - floorY);
      `)
    // Fade into the tiles, or each puff would end in a hard line on them.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying vec2 vDust;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vDust.x * smoothstep(0.0, 0.14, vDust.y);')
  }
  material.customProgramCacheKey = () => 'bodycam-floor-dust'
  const geometry = new THREE.PlaneGeometry(2, 2)
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('fade', fade)
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = 'Floor dust'
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.receiveShadow = true
  mesh.frustumCulled = false // the puffs are scattered down the hall
  mesh.renderOrder = 1
  mesh.raycast = () => {}
  mesh.userData.bodycamNoCollide = true // sight lines look through it
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, NOTHING)
  return {
    mesh, fade,
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      map.dispose()
      mesh.dispose()
    },
  }
}

interface Rig {
  alive: boolean
  x: number
  z: number
  parts: { bone: THREE.Object3D; contact: number; share: number; lander: Lander }[]
  feet: { bone: THREE.Object3D; foot: Foot }[]
}

export function registerBodycamModule({ scene, camera, settings, state, register }: BodycamAPI): void {
  const budget = dustBudget(settings.quality)
  const random = generator(6417)
  const floor = { value: 0 }
  const puffs: (Dust | undefined)[] = []
  const rigs = new Map<BodycamState['zombies'][number], Rig>()
  const v = new THREE.Vector3(), eye = new THREE.Vector3(), scale = new THREE.Vector3(), out = new THREE.Vector3(0, 0, 1)
  const facing = new THREE.Quaternion(), roll = new THREE.Quaternion(), matrix = new THREE.Matrix4()
  let cloud: ReturnType<typeof makeCloud> | undefined
  let next = 0, moving = false

  function add(dust: Dust[]) {
    for (const p of dust) puffs[next++ % budget.puffs] = p
    if (dust.length) moving = true
  }

  function bind({ root, alive }: BodycamState['zombies'][number]): Rig {
    const height = (bone: THREE.Object3D) => bone.getWorldPosition(v).y - floor.value
    return {
      alive, x: root.position.x, z: root.position.z,
      parts: FALLING.flatMap(([name, contact, share]) => {
        const bone = root.getObjectByName(name)
        return bone ? [{ bone, contact, share, lander: makeLander(height(bone), contact) }] : []
      }),
      feet: ['foot_l', 'foot_r'].flatMap(name => {
        const bone = root.getObjectByName(name)
        return bone ? [{ bone, foot: makeFoot(height(bone)) }] : []
      }),
    }
  }

  function watch(entry: BodycamState['zombies'][number], dt: number) {
    const { root, alive } = entry
    let rig = rigs.get(entry)
    // A body that is reused stands up somewhere else. Start afresh there.
    if (!rig || (alive && !rig.alive) || Math.hypot(root.position.x - rig.x, root.position.z - rig.z) > 1) {
      rigs.set(entry, bind(entry))
      return
    }
    const vx = (root.position.x - rig.x) / dt, vz = (root.position.z - rig.z) / dt
    rig.x = root.position.x
    rig.z = root.position.z
    rig.alive = alive
    if (alive) {
      for (const { bone, foot } of rig.feet) {
        bone.getWorldPosition(v)
        if (plant(foot, v.y - floor.value)) add(scuffDust(v.x, floor.value, v.z, vx, vz, budget.share, random))
      }
    }
    for (const { bone, contact, share, lander } of rig.parts) {
      bone.getWorldPosition(v)
      const speed = land(lander, v.y - floor.value, contact, dt)
      if (!alive && speed) add(slapDust(v.x, floor.value, v.z, slapStrength(speed), budget.share * share, random))
    }
  }

  /** The wearer goes down too, and the lens ends up in the middle of it. */
  function grounded() {
    camera.getWorldDirection(v)
    const flat = Math.hypot(v.x, v.z) || 1
    const { x, z } = state.player.position
    add(slapDust(x + 0.9 * v.x / flat, floor.value, z + 0.9 * v.z / flat, 1, budget.share, random))
  }

  register({
    order: 26, // after the zombies have been posed
    onInit() {
      floor.value = state.player.position.y
      cloud = makeCloud(budget.puffs, floor)
      scene.add(cloud.mesh)
      window.addEventListener('bodycam:grounded', grounded)
    },
    onUpdate(dt, { player, zombies }) {
      if (!cloud || dt <= 0) return
      floor.value = player.position.y
      for (const entry of zombies) if (entry.root.visible) watch(entry, dt)
      if (!moving) return
      moving = false
      camera.getWorldQuaternion(facing)
      camera.getWorldPosition(eye)
      puffs.forEach((p, i) => {
        if (!p) return
        if (!driftDust(p, floor.value, dt)) {
          puffs[i] = undefined
          cloud!.mesh.setMatrixAt(i, NOTHING)
          return
        }
        moving = true
        const { radius, opacity } = dustLook(p)
        v.set(p.x, p.y, p.z)
        // Thin it out against the lens instead of filling the frame.
        cloud!.fade.setX(i, opacity * THREE.MathUtils.smoothstep(v.distanceTo(eye), 0.3, 1))
        roll.setFromAxisAngle(out, p.spin).premultiply(facing)
        cloud!.mesh.setMatrixAt(i, matrix.compose(v, roll, scale.setScalar(radius)))
      })
      cloud.mesh.instanceMatrix.needsUpdate = cloud.fade.needsUpdate = true
    },
    dispose() {
      window.removeEventListener('bodycam:grounded', grounded)
      rigs.clear()
      puffs.length = 0
      cloud?.dispose()
      cloud = undefined
    },
  })
}
