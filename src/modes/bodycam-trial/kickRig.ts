import * as THREE from 'three'
import { wearerFoot, type Boot } from './kick.ts'

export interface Walkers {
  player: { position: THREE.Vector3; velocity: THREE.Vector3; speed: number; stride: number; down: boolean }
  zombies: readonly { root: THREE.Object3D; alive: boolean }[]
}

interface Foot { ball: THREE.Object3D; ankle: THREE.Object3D; boot: Boot; seen: number }

/** From the ball of the foot to the end of the shoe. */
const TOE = 0.07

const v = new THREE.Vector3(), w = new THREE.Vector3()
const point = () => ({ x: 0, z: 0 })

/** Every boot in the hall: the wearer's, the partner's and the zombies'. */
export class BootRig {
  private readonly feet = new WeakMap<THREE.Object3D, Foot[]>()
  private readonly own: { boot: Boot; seen: number }[] =
    [0, 1].map(() => ({ boot: { from: point(), to: point(), height: 0 }, seen: -1 }))
  private frame = 0

  constructor(private readonly scene: THREE.Scene) {}

  private bind(root: THREE.Object3D) {
    let feet = this.feet.get(root)
    if (!feet) {
      feet = ['l', 'r'].flatMap(s => {
        const ball = root.getObjectByName(`ball_${s}`), ankle = root.getObjectByName(`foot_${s}`)
        return ball && ankle ? [{ ball, ankle, boot: { from: point(), to: point(), height: 0 }, seen: -1 }] : []
      })
      this.feet.set(root, feet)
    }
    return feet
  }

  /** Call once a frame, after everyone has moved. A boot counts from the second
   * frame running that it is seen, so nothing is kicked by someone arriving. */
  update({ player, zombies }: Walkers): Boot[] {
    const boots: Boot[] = [], frame = ++this.frame
    const move = (foot: { boot: Boot; seen: number }, x: number, z: number, height: number) => {
      const { boot } = foot
      Object.assign(boot.from, boot.to)
      boot.to.x = x
      boot.to.z = z
      boot.height = height
      if (foot.seen === frame - 1) boots.push(boot)
      foot.seen = frame
    }

    const partner = this.scene.children.find(o => o.name === 'Flashlight partner')
    const walking = zombies.filter(z => z.alive).map(z => z.root)
    if (partner) walking.push(partner)
    for (const root of walking) {
      if (!root.visible) continue
      for (const foot of this.bind(root)) {
        foot.ball.getWorldPosition(v)
        w.subVectors(v, foot.ankle.getWorldPosition(w)).setY(0).normalize()
        move(foot, v.x + TOE * w.x, v.z + TOE * w.z, v.y - root.position.y)
      }
    }

    // The way they are walking, not looking: the feet follow the hips.
    const { position, velocity, speed, stride, down } = player
    if (!down && speed > 0.3) {
      const x = velocity.x / speed, z = velocity.z / speed
      this.own.forEach((foot, i) => {
        const { ahead, right } = wearerFoot(stride, i as 0 | 1)
        move(foot, position.x + x * ahead - z * right, position.z + z * ahead + x * right, 0)
      })
    }
    return boots
  }
}

export interface Kicked { at: THREE.Vector3; item: 'magazine' | 'case'; speed: number }

/** The foley plays it from where it happened. */
export function kicked(at: readonly [number, number, number], item: Kicked['item'], speed: number) {
  window.dispatchEvent(new CustomEvent<Kicked>('bodycam:kicked', { detail: { at: new THREE.Vector3(...at), item, speed } }))
}
