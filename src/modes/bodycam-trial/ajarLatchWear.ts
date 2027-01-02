import { DOORS, HALL } from './asylum.ts'

const door = DOORS.find(d => d.side === -1 && d.at === -3.9)!
const hinge = { x: -HALL.wall - 0.05, y: 0.01, z: door.at - door.width / 2 }

// asylum.leaf takes the clear opening less the fitting gaps. Its -Z face
// points down the hall towards the player when swung into the room.
const knob = { x: door.width - 0.01 - 0.055, y: (door.height - 0.02) * 0.46, z: -0.045 / 2 }
export const WEAR = { halfWidth: 0.045, halfHeight: 0.07, inside: 0.0265 } as const

/** Origin on the timber under the spindle. A hung leaf supplies this
 * rotation and translation itself, including any motion between frames. */
export function latchPose(angle?: number) {
  if (angle === undefined) return { ...knob, yaw: 0 }
  const yaw = -Math.PI / 2 - angle, c = Math.cos(yaw), s = Math.sin(yaw)
  return {
    x: hinge.x + c * knob.x + s * knob.z,
    y: hinge.y + knob.y,
    z: hinge.z - s * knob.x + c * knob.z,
    yaw,
  }
}

interface Part {
  name: string
  userData: { bodycamSwings?: boolean }
  matrix: { elements: ArrayLike<number> }
}

function swingsHere(part: Part) {
  // Hanging a leaf sets its matrix directly, leaving .position at zero.
  const m = part.matrix.elements
  return part.name === 'Asylum wood' && part.userData.bodycamSwings &&
    Math.abs(m[12] - hinge.x) < 0.001 && Math.abs(m[14] - hinge.z) < 0.001
}

/** Also handle a cut made after the baked hall has already rendered. */
export function followLatch<T extends Part>(mount: (wood: T, pose: ReturnType<typeof latchPose>) => () => void) {
  let current: T | undefined
  let remove: (() => void) | undefined
  return (scene: readonly { name: string; children: readonly T[] }[]) => {
    const parts = scene.find(o => o.name === 'Asylum corridor')?.children
    const moving = parts?.find(swingsHere)
    const wood = moving ?? parts?.find(p => p.name === 'Asylum wood' && !p.userData.bodycamSwings)
    if (wood === current) return
    remove?.()
    remove = undefined
    current = wood
    if (wood) remove = mount(wood, latchPose(moving ? undefined : door.ajar))
  }
}

/** The builder gives each plank a random UV offset and tint. Recover both
 * at the bottom corner inside the 6 mm bevel, in the receiver's own space. */
export function stileCorner(position: ArrayLike<number>, pose: ReturnType<typeof latchPose>) {
  const dx = -0.055 + 0.006, dy = 0.006 - knob.y
  const x = pose.x + dx * Math.cos(pose.yaw), y = pose.y + dy, z = pose.z - dx * Math.sin(pose.yaw)
  for (let i = 0; i < position.length; i += 3) {
    if (Math.abs(position[i] - x) < 0.0001 && Math.abs(position[i + 1] - y) < 0.0001 &&
      Math.abs(position[i + 2] - z) < 0.0001) return { index: i / 3, dx, dy }
  }
}

/** Two separate strips. The 20 cm plate is taller than the whole print,
 * so even the innermost fragments stay 1.5 mm clear of the iron. */
export function wearStrips() {
  const { halfWidth: w, halfHeight: h, inside } = WEAR
  const position: number[] = [], index: number[] = []
  for (const [a, b] of [[-w, -inside], [inside, w]]) {
    const i = position.length / 3
    position.push(a, -h, 0, a, h, 0, b, -h, 0, b, h, 0)
    index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
  }
  return { position, index }
}

export function wearFade(distance: number) {
  const t = Math.max(0, Math.min(1, (distance - 2.1) / 3.5))
  return 1 - t * t * (3 - 2 * t)
}
