import * as THREE from 'three'
import { HALL, LAMPS, generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { Chip, Vec } from '../impacts.ts'
import { LAMP, brokenShade, burst, dropShard, dying } from '../lampBreak.ts'
import type { BodycamAPI } from '../registry.ts'
import { rayCapsule } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

type Shade = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
interface Lamp { shade: Shade; light: THREE.PointLight; dead?: THREE.Mesh; age: number }

/** A head or trunk stops the round. It goes on through an arm or a leg. */
const TRUNK = BODY.filter(([, , , part]) => part !== 'limb')
const MISS = () => {}

const v = new THREE.Vector3(), w = new THREE.Vector3(), scale = new THREE.Vector3()
const turn = new THREE.Quaternion(), matrix = new THREE.Matrix4()

/** Shoot out a wall lamp and that stretch of the hall stays dark. */
export function registerBodycamModule({ scene, camera, state, reducedMotion, register }: BodycamAPI): void {
  const random = generator(6151)
  const ray = new THREE.Raycaster()
  const shards: { chip: Chip; floor: number }[] = []
  let lamps: Lamp[] = []
  let hall: THREE.Object3D | undefined
  let cloth: THREE.Material | undefined
  let glass: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined

  /** The asylum arrives when it has loaded, and may be taken away again. */
  function find() {
    if (hall?.parent === scene) return
    release()
    const next = scene.children.find(o => o.name === 'Asylum corridor')
    const paper = next?.children.find(o => o.name === 'Asylum paper') as THREE.Mesh | undefined
    if (!next || !paper) return
    hall = next
    cloth = paper.material as THREE.Material // lit like everything else, and already compiled
    for (const light of next.children) {
      if (!(light instanceof THREE.PointLight)) continue
      const shade = next.children.find((o): o is Shade => o instanceof THREE.Mesh &&
        o.material instanceof THREE.MeshBasicMaterial && o.position.distanceToSquared(light.position) < 1e-6)
      if (shade) lamps.push({ shade, light, age: 0 })
    }
  }

  function release() {
    for (const { shade, dead } of lamps) {
      shade.visible = true
      shade.raycast = THREE.Mesh.prototype.raycast
      dead?.removeFromParent()
      dead?.geometry.dispose()
    }
    lamps = []
    shards.length = 0
    if (glass) glass.count = 0
    hall = cloth = undefined
  }

  /** Is anything solid, or anyone, in front of the lamp? */
  function blocked(from: THREE.Vector3, way: THREE.Vector3, distance: number, shade: Shade) {
    for (const { root, alive } of state.zombies) {
      if (!alive || !root.visible) continue
      root.updateWorldMatrix(true, true)
      for (const [a, b, radius, part] of TRUNK) {
        const start = root.getObjectByName(a), end = root.getObjectByName(b)
        if (!start || !end) continue
        const at = rayCapsule(from.toArray(), way.toArray(),
          { a: start.getWorldPosition(v).toArray(), b: end.getWorldPosition(w).toArray(), radius, part })
        if (at !== null && at < distance) return true
      }
    }
    const solids: THREE.Mesh[] = []
    const people = new Set(state.zombies.map(z => z.root))
    const collect = (node: THREE.Object3D) => {
      if (!node.visible || node === camera || node === shade || node.userData.bodycamNoCollide || people.has(node)) return
      if (node instanceof THREE.Mesh && !(node instanceof THREE.SkinnedMesh)) {
        const { transparent, depthWrite } = [node.material].flat()[0]
        if (!transparent && depthWrite) solids.push(node)
      }
      node.children.forEach(collect)
    }
    collect(scene)
    ray.set(from, way)
    ray.far = distance
    return ray.intersectObjects(solids, false).length > 0
  }

  function smash(lamp: Lamp, way: THREE.Vector3) {
    const { shade } = lamp, going = way.toArray() as Vec
    const sheet = brokenShade(going, Math.floor(1e6 * random()))
    const geometry = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
    }
    geometry.setIndex(sheet.index)
    const dead = lamp.dead = new THREE.Mesh(geometry, cloth!)
    dead.name = 'Broken lamp'
    dead.castShadow = dead.receiveShadow = true
    dead.visible = false // until the filament has burned out
    dead.position.copy(shade.position)
    // Knocked askew, away from the shot.
    dead.quaternion.setFromAxisAngle(v.set(way.z, 0, -way.x).normalize(), 0.16 + 0.1 * random())
    // Cloth and thin glass stop nothing. This round and the rest reach the wall.
    dead.userData.bodycamNoCollide = true
    shade.raycast = dead.raycast = MISS
    hall!.add(dead)

    const at = shade.getWorldPosition(new THREE.Vector3())
    for (const chip of burst(at.toArray(), going, LAMP.shards, random)) {
      shards.push({ chip, floor: state.player.position.y })
    }
    glass!.count = shards.length
    window.dispatchEvent(new CustomEvent('bodycam:lamp-broken', { detail: { at } }))
    if (lamps.every(l => l.dead)) {
      window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: 'That was the last lamp. Stay close.' } }))
    }
  }

  register({
    order: -190, // straight after the asylum sets its lamps, and before a bullet marks anything
    onInit() {
      const material = new THREE.MeshStandardMaterial({ color: 0xb9b4a4, roughness: 0.16, flatShading: true })
      material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
      glass = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.6), material, LAMP.shards * LAMPS.length)
      glass.name = 'Lamp glass'
      glass.userData.bodycamNoCollide = true
      glass.receiveShadow = true
      glass.frustumCulled = false // the pieces are scattered down the hall
      glass.count = 0 // drawn empty from the first frame, so no shot waits for a shader
      scene.add(glass)
    },
    onShot() {
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(new THREE.Vector3()), way = camera.getWorldDirection(new THREE.Vector3())
      let best: { lamp: Lamp; distance: number } | undefined
      for (const lamp of lamps) {
        if (lamp.dead) continue
        const { x, y, z } = lamp.shade.getWorldPosition(v)
        const distance = rayCapsule(from.toArray(), way.toArray(),
          { a: [x, y - LAMP.reach, z], b: [x, y + LAMP.reach, z], radius: LAMP.radius, part: 'limb' })
        if (distance !== null && (!best || distance < best.distance)) best = { lamp, distance }
      }
      if (best && !blocked(from, way, best.distance, best.lamp.shade)) smash(best.lamp, way)
    },
    onUpdate(dt) {
      find()
      for (const lamp of lamps) {
        const { dead, light, shade } = lamp
        if (!dead) continue
        const glow = dying(lamp.age, reducedMotion)
        light.intensity *= glow // never hidden: a change in their number recompiles every material
        shade.material.color.multiplyScalar(glow)
        shade.visible = reducedMotion ? glow > 0 : lamp.age < LAMP.flare
        dead.visible = !shade.visible
        lamp.age += dt // after use, so even a slow frame shows the flare
      }
      let moved = false
      shards.forEach(({ chip, floor }, i) => {
        if (chip.resting) return
        dropShard(chip, dt, floor, HALL.wall - 0.03)
        turn.setFromAxisAngle(v.set(Math.sin(i), Math.cos(i), 0.5).normalize(), chip.angle)
        glass!.setMatrixAt(i, matrix.compose(v.set(chip.x, chip.y, chip.z), turn,
          scale.set(chip.size, chip.size * 0.18, chip.size * 0.7)))
        moved = true
      })
      if (moved) glass!.instanceMatrix.needsUpdate = true
    },
    dispose() {
      release()
      glass?.removeFromParent()
      glass?.geometry.dispose()
      glass?.material.dispose()
      glass?.dispose()
      glass = undefined
    },
  })
}
