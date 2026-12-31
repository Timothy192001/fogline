import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import { FLIES, Swarm, drawnLength, fright, streak } from '../flies.ts'
import { FLIES_NAME, type Heard } from '../flySound.ts'
import { BODYCAM_POSTFX } from '../postfx.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

/** A body tapering to both ends along Z, one unit long, and two wings held
 * back over it. Seen for a few pixels at a time, so sixteen triangles do. */
function flyGeometry() {
  const position: number[] = [], color: number[] = []
  const add = (shade: readonly number[], ...points: number[][]) => {
    for (const p of points) { position.push(...p); color.push(...shade) }
  }
  const body = [0.1, 0.115, 0.1], wing = [0.95, 0.95, 0.88]
  const nose = [0, 0, 0.5], tail = [0, -0.04, -0.5]
  const waist = [0, 1, 2, 3, 4, 5].map(i => {
    const a = i * Math.PI / 3
    return [0.19 * Math.cos(a), 0.17 * Math.sin(a), 0.1]
  })
  waist.forEach((p, i) => {
    const q = waist[(i + 1) % 6]
    add(body, p, q, nose)
    add(body, q, p, tail)
  })
  for (const s of [-1, 1]) {
    const root = [0.05 * s, 0.15, 0.2], out = [0.5 * s, 0.24, -0.12], tip = [0.34 * s, 0.2, -0.55], back = [0.06 * s, 0.17, -0.3]
    add(wing, root, out, tip)
    add(wing, root, tip, back)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function registerBodycamModule({ scene, camera, renderer, state, settings, reducedMotion, register }: BodycamAPI): void {
  const each = settings.quality === 'low' ? FLIES.low : FLIES.count
  const geometry = flyGeometry()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.42, metalness: 0.15,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  // One draw for every swarm. There from the first frame, so its shader is
  // built with the others and not when a zombie walks in.
  const capacity = 3 * each
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = FLIES_NAME
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  // Nothing should aim at them, land on them or lose sight behind them.
  mesh.raycast = () => {}
  mesh.userData.bodycamNoCollide = true

  type Entry = BodycamState['zombies'][number]
  interface Follower extends Heard { swarm: Swarm; chest?: THREE.Object3D; alive: boolean }
  const swarms = new Map<Entry, Follower>()
  const heard: Heard[] = mesh.userData.swarms = []
  const at = new THREE.Vector3(), lens = new THREE.Vector3(), way = new THREE.Vector3(), size = new THREE.Vector3()
  const ahead = new THREE.Vector3(0, 0, 1), turn = new THREE.Quaternion(), matrix = new THREE.Matrix4()

  function follow(entry: Entry) {
    let found = swarms.get(entry)
    if (!found) {
      const swarm = new Swarm(401 + 53 * swarms.size, each, reducedMotion)
      found = { swarm, chest: entry.root.getObjectByName('spine_03'), alive: entry.alive, at: swarm.flies[0], fright: 0, near: false }
      swarms.set(entry, found)
      heard.push(found)
    }
    return found
  }

  function draw(swarm: Swarm, pixel: number) {
    for (const fly of swarm.flies) {
      if (mesh.count >= capacity) return
      const speed = Math.hypot(fly.vx, fly.vy, fly.vz)
      const scale = drawnLength(lens.distanceTo(at.set(fly.x, fly.y, fly.z)), pixel)
      if (!scale) continue
      if (speed > 0.01) turn.setFromUnitVectors(ahead, way.set(fly.vx, fly.vy, fly.vz).divideScalar(speed))
      const { long, thin } = streak(speed, BODYCAM_POSTFX.smear.shutter)
      mesh.setMatrixAt(mesh.count++, matrix.compose(at, turn, size.set(scale * thin, scale * thin, scale * long)))
    }
  }

  const buffer = new THREE.Vector2()

  register({
    order: 13, // the zombies have moved, and any shot has done its work on them
    onInit() { scene.add(mesh) },
    onShot() {
      camera.getWorldPosition(lens)
      for (const { swarm, at: fly, near } of swarms.values()) {
        if (near) swarm.startle(fright(lens.distanceTo(at.set(fly.x, fly.y, fly.z))))
      }
    },
    onUpdate(dt, { player, zombies }) {
      camera.getWorldPosition(lens)
      mesh.count = 0
      const pixel = 2 * Math.tan(camera.fov * Math.PI / 360) / renderer.getDrawingBufferSize(buffer).y
      for (const entry of zombies) {
        const f = follow(entry)
        // Off duty between one death and the next, and not to be heard either.
        f.near = entry.root.visible
        if (!f.near) continue
        if (f.chest) f.chest.getWorldPosition(at)
        else at.copy(entry.root.position).setY(entry.root.position.y + (entry.alive ? 1.25 : 0.2))
        f.swarm.advance(dt, at, player.position.y)
        if (f.alive && !entry.alive) f.swarm.startle(1)
        f.alive = entry.alive
        f.fright = f.swarm.fright
        draw(f.swarm, pixel)
      }
      for (const [entry, f] of swarms) {
        if (zombies.includes(entry)) continue
        swarms.delete(entry)
        heard.splice(heard.indexOf(f), 1)
      }
      mesh.visible = !state.dark
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      heard.length = 0
      swarms.clear()
      mesh.removeFromParent()
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  })
}
