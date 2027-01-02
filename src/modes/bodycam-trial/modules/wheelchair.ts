import * as THREE from 'three'
import type { Sheet, Vec } from '../asylum.ts'
import type { BodycamAPI } from '../registry.ts'
import { wardAttachment } from '../wardGenerator.ts'
import {
  WHEELCHAIR, aimedAtChair, frameSheets, parkChair, rollChair, shootChair, wheelSheet, type Noise, type Walker,
} from '../wheelchair.ts'

/** Heard by modules/foley.ts. */
export interface ChairNoise extends Noise { at: THREE.Vector3 }

/** Legs, not shoulders: they reach the footplates first. */
const LEGS = 0.24

function geometry(sheet: Sheet) {
  const g = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  g.setIndex(sheet.index)
  return g
}

/** Null if the hall has nothing to make it from. The materials stay the hall's. */
function build(hall: THREE.Object3D) {
  const borrow = (name: string) => (hall.getObjectByName(name) as THREE.Mesh | undefined)?.material
  const iron = borrow('Asylum iron'), matte = borrow('Asylum paper')
  if (!iron || !matte) return null
  const root = new THREE.Group()
  root.name = 'Ward wheelchair'
  // An open frame of thin pipes. Rounds and the green tracker go through it,
  // and a bullet scar pinned to the air would stay behind when it rolls away.
  root.userData.bodycamNoCollide = true
  const sheets = frameSheets()
  const frame = geometry(sheets.iron), leather = geometry(sheets.paper), rim = geometry(wheelSheet())
  const add = (g: THREE.BufferGeometry, material = iron) => {
    const mesh = new THREE.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  add(frame)
  add(leather, matte)
  const [left, right] = [1, -1].map(side => {
    const wheel = add(rim)
    wheel.position.set(side * WHEELCHAIR.track, WHEELCHAIR.wheel, WHEELCHAIR.axle)
    if (side < 0) wheel.rotation.y = Math.PI // the push rim faces out
    wheel.rotation.order = 'YXZ'
    return wheel
  })
  hall.add(root)
  return {
    root, left, right,
    dispose() {
      root.removeFromParent()
      for (const g of [frame, leather, rim]) g.dispose()
    },
  }
}

export function registerBodycamModule({ scene, camera, state, register }: BodycamAPI) {
  let kit: ReturnType<typeof build> = null
  let chair = parkChair()
  const last = new WeakMap<THREE.Object3D, { x: number; z: number }>()

  const attach = wardAttachment((hall: THREE.Object3D) => {
    kit = build(hall)
    chair = parkChair()
    pose()
    return () => {
      kit?.dispose()
      kit = null
    }
  })
  const sync = () => attach(scene.children)

  function pose() {
    if (!kit) return
    kit.root.position.set(chair.x, 0, chair.z)
    kit.root.rotation.y = chair.heading
    kit.left.rotation.x = chair.left
    kit.right.rotation.x = -chair.right
  }

  /** Zombies and the partner only publish where they are. */
  function follow(root: THREE.Object3D, dt: number): Walker {
    const { x, z } = root.position, from = last.get(root)
    const vx = from ? (x - from.x) / dt : 0, vz = from ? (z - from.z) / dt : 0
    last.set(root, { x, z })
    const jumped = Math.hypot(vx, vz) > 8 // stood up somewhere else
    return { x, z, vx: jumped ? 0 : vx, vz: jumped ? 0 : vz, radius: LEGS }
  }

  function sound({ cue, volume }: Noise) {
    const at = new THREE.Vector3(chair.x, state.player.position.y + 0.35, chair.z)
    window.dispatchEvent(new CustomEvent<ChairNoise>('bodycam:wheelchair', { detail: { cue, volume, at } }))
  }

  register({
    order: 15, // after the zombies have moved
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    onShot() {
      if (!kit) return
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(new THREE.Vector3()).toArray() as Vec
      const way = camera.getWorldDirection(new THREE.Vector3()).toArray() as Vec
      const distance = aimedAtChair(chair, from, way)
      if (distance === null) return
      // Whoever stands in front takes the round instead.
      const blocked = state.zombies.some(({ root, alive }) => {
        if (!alive) return false
        const dx = root.position.x - from[0], dz = root.position.z - from[2], along = dx * way[0] + dz * way[2]
        return along > 0 && along < distance && Math.abs(dx * way[2] - dz * way[0]) < 0.25
      })
      if (blocked) return
      shootChair(chair, from, way, distance)
      sound({ cue: 'rattle', volume: 0.7 })
    },
    onUpdate(dt, { player, zombies }) {
      if (!kit || dt <= 0) return
      const walkers: Walker[] = []
      for (const { root, alive } of zombies) if (alive && root.visible) walkers.push(follow(root, dt))
      const partner = scene.children.find(o => o.name === 'Flashlight partner')
      if (partner?.visible) walkers.push(follow(partner, dt))
      const { position, velocity, down } = player
      if (!down) walkers.push({ x: position.x, z: position.z, vx: velocity.x, vz: velocity.z, radius: LEGS })
      rollChair(chair, walkers, dt).forEach(sound)
      pose()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  })
}
