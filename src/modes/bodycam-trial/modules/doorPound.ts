import * as THREE from 'three'
import { HALL, type Leaves } from '../asylum.ts'
import { SHUT, doorHit, hinge, knock, makePounder, rattle, type DoorBlow, type Leaf, type Shut } from '../doorPound.ts'
import { seeded, type Vec } from '../foley.ts'
import type { BodycamAPI } from '../registry.ts'

const UP = new THREE.Vector3(0, 1, 0)
/** Nothing new starts with a zombie this close. The hall is loud enough. */
const BUSY = 3.2

/** One surface's share of a leaf, within the hall's merged geometry. */
interface Part { geometry: THREE.BufferGeometry; from: number; position: Float32Array; normal: Float32Array }
interface Hung { shut: Shut; leaf: Leaf; parts: Part[]; drawn: number }

function hang(hall: THREE.Object3D): Hung[] {
  return SHUT.map(shut => {
    const parts: Part[] = []
    for (const child of hall.children) {
      const { geometry } = child as THREE.Mesh
      for (const { door, from, to } of (geometry?.userData.leaves ?? []) as Leaves[]) {
        if (door !== shut.door) continue
        const rest = (name: string) => (geometry.attributes[name].array as Float32Array).slice(from * 3, to * 3)
        parts.push({ geometry, from, position: rest('position'), normal: rest('normal') })
      }
    }
    return { shut, leaf: { angle: 0, speed: 0 }, parts, drawn: 0 }
  })
}

const v = new THREE.Vector3(), w = new THREE.Vector3()

/** Move the vertices themselves, so light, shadow and bullets all agree on
 * where the leaf is without another draw call. */
function swing({ shut, parts }: Hung, angle: number) {
  const { x, z } = hinge(shut)
  for (const { geometry, from, position, normal } of parts) {
    const { position: p, normal: n } = geometry.attributes as Record<string, THREE.BufferAttribute>
    for (let i = 0; i < position.length; i += 3) {
      v.set(position[i] - x, position[i + 1], position[i + 2] - z).applyAxisAngle(UP, shut.side * angle)
      p.setXYZ(from + i / 3, v.x + x, v.y, v.z + z)
      v.fromArray(normal, i).applyAxisAngle(UP, shut.side * angle)
      n.setXYZ(from + i / 3, v.x, v.y, v.z)
    }
    for (const attribute of [p, n]) {
      attribute.addUpdateRange(from * 3, position.length)
      attribute.needsUpdate = true
    }
  }
}

export function registerBodycamModule({ scene, camera, state, register }: BodycamAPI): void {
  const random = seeded(1911)
  let pounder = makePounder(random)
  let hall: THREE.Object3D | undefined
  let doors: Hung[] = []
  let warned = false

  function rest() {
    for (const door of doors) if (door.drawn) swing(door, 0)
    doors = []
  }

  /** Someone standing in the way takes the round instead. */
  function blocked(from: Vec, way: Vec, distance: number) {
    const flat = Math.hypot(way[0], way[2])
    return state.zombies.some(({ root, alive }) => {
      if (!alive) return false
      const dx = root.position.x - from[0], dz = root.position.z - from[2]
      const along = (dx * way[0] + dz * way[2]) / flat
      return along > 0 && along < distance * flat && Math.abs(dx * way[2] - dz * way[0]) / flat < 0.25
    })
  }

  register({
    order: 12, // after the zombies have moved
    onShot() {
      const from = camera.getWorldPosition(v).toArray(), way = camera.getWorldDirection(w).toArray()
      const hit = doorHit(from, way)
      const door = hit && doors.find(d => d.shut === hit.shut)
      if (!door?.parts.length || blocked(from, way, hit!.distance)) return
      knock(door.leaf, door.shut.slack, 0.3)
      pounder.hush(door.shut)
    },
    onUpdate(dt, { player, zombies }) {
      // The plain scaffold hall has no side doors, so nothing starts until the ward is up.
      const now = scene.children.find(o => o.name === 'Asylum corridor')
      if (now !== hall) {
        rest()
        hall = now
        doors = now ? hang(now) : []
      }
      if (!hall) return

      const { x, z } = player.position
      const busy = player.down || zombies.some(({ root, alive }) =>
        alive && Math.hypot(root.position.x - x, root.position.z - z) < BUSY)
      const blow = pounder.step(dt, player.position, busy)
      const struck = blow && doors.find(d => d.shut === blow.shut)
      if (blow && struck?.parts.length) {
        const { side, at, width, height, slack } = blow.shut
        knock(struck.leaf, slack, blow.force)
        const face = side * HALL.wall
        const detail: DoorBlow = {
          at: [face, 1.25, at], head: [face - side * 0.1, height, at], inward: [-side, 0, 0], width,
          force: blow.force, voice: blow.count === 1 || blow.last,
        }
        window.dispatchEvent(new CustomEvent('bodycam:door-blow', { detail }))
        if (!warned && blow.count === 2 && !busy) {
          warned = true
          window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: 'Something’s behind that door.' } }))
        }
      }
      for (const door of doors) {
        const { leaf, shut } = door
        if (leaf.angle || leaf.speed) rattle(leaf, shut.slack, dt)
        if (leaf.angle === door.drawn) continue
        swing(door, leaf.angle)
        door.drawn = leaf.angle
      }
    },
    dispose() {
      rest()
      hall = undefined
      pounder = makePounder(random)
    },
  })
}
