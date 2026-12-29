import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DROP, fall, release, takeDrop, type Quat, type Spent, type Vec } from '../magazineDrop.ts'
import { findRigs } from './singlePistol.ts'

// Structural subset of the trial registry, so this file builds without it.
interface DropState {
  player: { position: THREE.Vector3; velocity: THREE.Vector3 }
  weapon: { ammo: number; reloadTime: number; reloadRemaining: number }
}

interface DropHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  register(hooks: {
    order: number
    onInit(): void
    onReload(state: DropState): void
    onUpdate(dt: number, state: DropState): void
    dispose(): void
  }): void
}

/** The magazine's own drawing, in millimetres about its middle. */
const MIDDLE = -67
const MILLIMETRE = 0.001

/** The round left on top when the pistol was not shot dry. */
function topRound() {
  const paint = (g: THREE.BufferGeometry, color: number) => {
    const rgb = new THREE.Color(color), data = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < data.length; i += 3) rgb.toArray(data, i)
    return g.setAttribute('color', new THREE.BufferAttribute(data, 3))
  }
  const parts = [
    paint(new THREE.CylinderGeometry(4.8, 4.8, 19, 10), 0xb08a45),
    paint(new THREE.CylinderGeometry(1.6, 4.4, 10, 10).translate(0, 14.5, 0), 0x8a5136),
  ]
  const round = mergeGeometries(parts).rotateX(-Math.PI / 2).translate(0, 52, 5)
  parts.forEach(g => g.dispose())
  return round
}

export function registerBodycamModule(api: DropHost): void {
  const { scene, camera } = api
  const spent: { body: Spent; loaded: boolean }[] = []
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 })
  // The pistol's own shading lifts its blacks. Under the hall's lamps, worn
  // steel has to be this much paler to read against the dark tiles.
  material.color.setScalar(2.2)
  let held: THREE.Mesh | undefined
  let loose: THREE.Object3D | undefined
  let bodies: THREE.InstancedMesh | undefined, rounds: THREE.InstancedMesh | undefined
  let due = false, loaded = false, next = 0

  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion()
  const at = new THREE.Vector3(), size = new THREE.Vector3(), ahead = new THREE.Vector3()
  const none = new THREE.Matrix4().makeScale(0, 0, 0)

  /** One draw call for all of them. Empty slots are drawn from the start at
   * no size, so the first reload never waits for a shader. */
  function pool(geometry: THREE.BufferGeometry, name: string) {
    const mesh = new THREE.InstancedMesh(geometry, material, DROP.kept)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    for (let i = 0; i < DROP.kept; i++) mesh.setMatrixAt(i, none)
    scene.add(mesh)
    return mesh
  }

  function draw(index: number) {
    const { body, loaded } = spent[index]
    matrix.compose(at.fromArray(body.at), turn.fromArray(body.turn), size.setScalar(MILLIMETRE))
    bodies!.setMatrixAt(index, matrix)
    rounds!.setMatrixAt(index, loaded ? matrix : none)
    bodies!.instanceMatrix.needsUpdate = rounds!.instanceMatrix.needsUpdate = true
  }

  function letGo({ player }: DropState, source: THREE.Object3D) {
    source.updateWorldMatrix(true, false)
    source.matrixWorld.decompose(at, turn, size)
    // The viewmodel is already life-size, in metres. Both magazine origins
    // are at the well, while the simulated body rotates about its middle.
    source.localToWorld(at.set(0, source === held ? MIDDLE : MIDDLE * MILLIMETRE, 0))
    if (source === held) {
      // The solo pistol is drawn small and close to stay clear of walls.
      // Push its magazine out along the sight line to preserve apparent size.
      camera.getWorldPosition(ahead)
      at.sub(ahead).multiplyScalar(MILLIMETRE / size.x).add(ahead)
    }
    camera.getWorldDirection(ahead)
    const flat = Math.hypot(ahead.x, ahead.z) || 1
    const body = release(at.toArray() as Vec, turn.toArray() as Quat, player.velocity,
      { x: ahead.x / flat, z: ahead.z / flat }, player.position.y, Math.random)
    spent[next] = { body, loaded }
    draw(next)
    next = (next + 1) % DROP.kept
  }

  api.register({
    order: 31, // after the pistol (20) and viewmodel (30) have posed
    onInit() {
      held = camera.getObjectByName('Pistol magazine') as THREE.Mesh | undefined
      if (!held) return // another weapon, or none
      bodies = pool(held.geometry.clone().translate(0, -MIDDLE, 0), 'Spent magazines')
      rounds = pool(topRound(), 'Spent magazine rounds')
    },
    onReload({ weapon }) {
      const viewmodel = findRigs(camera).viewmodel as THREE.Object3D | undefined
      loose = viewmodel?.getObjectByName('Released magazine')
      due = true
      loaded = weapon.ammo > 0
    },
    onUpdate(dt, state) {
      if (!held) return
      const { reloadRemaining, reloadTime } = state.weapon
      const done = reloadRemaining > 0 ? 1 - reloadRemaining / reloadTime : 1
      spent.forEach(({ body }, i) => {
        if (body.resting) return
        fall(body, dt)
        draw(i)
      })
      const source = takeDrop<THREE.Object3D>(due, done, held, loose)
      if (source) {
        due = false
        letGo(state, source)
      }
      // From here to the next magazine coming up, the well is empty.
      held.visible = done < DROP.release || done >= DROP.fresh
    },
    dispose() {
      if (held) held.visible = true
      for (const mesh of [bodies, rounds]) {
        if (!mesh) continue
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.dispose()
      }
      material.dispose()
      spent.length = 0
      loose = undefined
      held = bodies = rounds = undefined
    },
  })
}
