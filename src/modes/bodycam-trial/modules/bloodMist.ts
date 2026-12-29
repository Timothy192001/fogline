import * as THREE from 'three'
import { decayNoise, generator, type Vec } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { MIST, burst, fly, mistBudget, mistLook, streak, type Drop } from '../bloodMist.ts'
import { driftPuff, type Puff } from '../impacts.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { goreAmount } from '../spatter.ts'
import { firstHit, type Capsule } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

const v = new THREE.Vector3(), w = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
const turn = new THREE.Quaternion(), roll = new THREE.Quaternion(), scale = new THREE.Vector3(), matrix = new THREE.Matrix4()
const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)

/** White, with a soft round edge. Mist is lumpy too. The material tints it. */
function texture(side: number, lumpy: boolean) {
  const pixels = decayNoise(side)
  for (let i = 0; i < side * side; i++) {
    const r = Math.hypot(2 * (i % side + 0.5) / side - 1, 2 * (Math.floor(i / side) + 0.5) / side - 1)
    const lumps = lumpy ? Math.min(1, 0.15 + 1.1 * pixels[i * 4] / 255) : 1
    pixels.fill(255, i * 4, i * 4 + 3)
    pixels[i * 4 + 3] = 255 * lumps * Math.max(0, 1 - r * r) ** (lumpy ? 1.5 : 0.8)
  }
  const t = new THREE.DataTexture(pixels, side, side)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** Lit by the scene, so it shows in a beam or the muzzle flash and nowhere else. */
function pool(name: string, count: number, map: THREE.Texture, color: THREE.Color) {
  const material = new THREE.MeshLambertMaterial({ map, color, transparent: true, depthWrite: false })
  material.customProgramCacheKey = () => 'bodycam-blood-mist'
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fade;\nvarying float vFade;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFade = fade;')
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;')
  }
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, count)
  mesh.geometry.setAttribute('fade', new THREE.InstancedBufferAttribute(new Float32Array(count), 1))
  mesh.name = name
  mesh.receiveShadow = true
  mesh.frustumCulled = false // placed by instance, wherever the last hit was
  mesh.renderOrder = 1 // over the flashlight's haze
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  // Drawn empty from the first frame, so no shot waits for a shader.
  mesh.count = 0
  return mesh
}

export function registerBodycamModule({ scene, camera, renderer, settings, state, register }: BodycamAPI): void {
  const random = generator(7351)
  const budget = mistBudget(settings.quality)
  const skeletons = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D>>()
  let kit: { mist: THREE.InstancedMesh; spray: THREE.InstancedMesh; maps: THREE.Texture[] } | undefined
  let puffs: Puff[] = [], drops: Drop[] = []

  function capsules({ root }: BodycamState['zombies'][number]): Capsule[] {
    let bones = skeletons.get(root)
    if (!bones) {
      const found = bones = new Map<string, THREE.Object3D>()
      root.traverse(o => { if ((o as THREE.Bone).isBone) found.set(o.name, o) })
      skeletons.set(root, bones)
    }
    root.updateWorldMatrix(true, true)
    return BODY.flatMap(([from, to, radius, part]) => {
      const a = bones.get(from), b = bones.get(to)
      if (!a || !b) return []
      a.getWorldPosition(v)
      b.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(x.subVectors(w, v).normalize(), 0.09)
      return [{ a: v.toArray(), b: w.toArray(), radius, part }]
    })
  }

  register({
    order: 5, // before the zombies answer the shot, while its target still stands
    onInit() {
      const maps = [texture(64, true), texture(16, false)]
      kit = {
        maps,
        // Fine mist scatters light and looks redder and paler than a thick drop.
        mist: pool('Blood mist', budget.puffs, maps[0], new THREE.Color().setRGB(0.2, 0.013, 0.009)),
        spray: pool('Blood drops', budget.drops, maps[1], new THREE.Color().setRGB(0.15, 0.007, 0.005)),
      }
      scene.add(kit.mist, kit.spray)
    },
    onShot() {
      const gore = goreAmount(settings.gore)
      if (!kit || !gore) return
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray() as unknown as Vec
      const way = camera.getWorldDirection(v).toArray() as unknown as Vec
      let best: ReturnType<typeof firstHit> = null
      for (const zombie of state.zombies) {
        const hit = zombie.alive ? firstHit(from, way, capsules(zombie)) : null
        if (hit && (!best || hit.distance < best.distance)) best = hit
      }
      if (!best) return
      const { part, distance } = best
      const along = (d: number) => from.map((k, i) => k + way[i] * d) as unknown as Vec
      const made = burst(along(distance - 0.02), along(distance + (part === 'limb' ? 0.12 : 0.28)), way, part, random, budget.share, gore)
      // The newest win when there is no room for all.
      puffs = [...puffs, ...made.puffs].slice(-budget.puffs)
      drops = [...drops, ...made.drops].slice(-budget.drops)
    },
    onUpdate(dt, { player }) {
      if (!kit) return
      const { mist, spray } = kit
      if (!puffs.length && !drops.length && !mist.count && !spray.count) return
      puffs = puffs.filter(p => driftPuff(p, dt))
      drops = drops.filter(d => fly(d, dt, player.position.y))
      camera.getWorldQuaternion(turn)
      camera.getWorldPosition(w)

      const thin = mist.geometry.attributes.fade, faint = spray.geometry.attributes.fade
      puffs.forEach((p, i) => {
        const { size, alpha } = mistLook(p)
        v.set(p.x, p.y, p.z)
        const far = v.distanceTo(w)
        // Thin it out against the lens instead of filling the frame.
        thin.setX(i, alpha * THREE.MathUtils.smoothstep(far, 0.25, 0.9))
        // Nearer, and smaller to match, so it covers the same part of the picture.
        const nearer = 1 - Math.min(0.5, MIST.clear * size / Math.max(far, 0.01))
        v.lerpVectors(w, v, nearer)
        roll.setFromAxisAngle(z.set(0, 0, 1), p.spin).premultiply(turn)
        mist.setMatrixAt(i, matrix.compose(v, roll, scale.setScalar(size * nearer)))
      })
      // Metres across one pixel, a metre away.
      const pixel = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, renderer.domElement.height)
      drops.forEach((d, i) => {
        v.set(d.x, d.y, d.z)
        z.subVectors(w, v)
        const far = z.length()
        x.set(d.vx, d.vy, d.vz).normalize()
        y.crossVectors(z, x)
        if (far < 0.2 || y.lengthSq() < 1e-8) {
          spray.setMatrixAt(i, NOTHING)
          return
        }
        y.normalize()
        z.crossVectors(x, y)
        // Under a pixel or so, dim instead of flickering in and out.
        const wide = Math.max(d.size, 1.6 * pixel * far)
        faint.setX(i, d.size / wide)
        matrix.makeBasis(x, y, z).scale(scale.set(Math.max(wide, streak(d)), wide, 1)).setPosition(v)
        spray.setMatrixAt(i, matrix)
      })
      mist.count = puffs.length
      spray.count = drops.length
      mist.instanceMatrix.needsUpdate = spray.instanceMatrix.needsUpdate = thin.needsUpdate = faint.needsUpdate = true
    },
    dispose() {
      puffs = []
      drops = []
      if (!kit) return
      for (const mesh of [kit.mist, kit.spray]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
        mesh.dispose()
      }
      kit.maps.forEach(map => map.dispose())
      kit = undefined
    },
  })
}
