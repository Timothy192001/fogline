import type { Object3D, Vector3 } from 'three'

export interface ZombieVoice<T> {
  readonly output: T | undefined
  update(): void
  dispose(): void
}

/** Give the voice its own position. The body's panner is shared by other
 * sounds, including boots and impacts, that shouldn't follow a turning head.
 * Allocate at most one additional output per actor, on its first cry. */
export function zombieVoice<T extends { panner: PannerNode; release(): void }>(
  root: Object3D,
  place: (at: Vector3) => T,
  move: (panner: PannerNode, at: Vector3) => void,
): ZombieVoice<T> {
  const head = root.getObjectByName('Head')
  if (!head) return { output: undefined, update() {}, dispose() {} }
  const point = root.position.clone()
  let out: T | undefined

  // Centre of the closed lips in the three Rocketbox zombies' Head space,
  // measured from the lip seam and inverse bind matrices, in metres.
  const lips = () => head.localToWorld(point.set(0, 0.047, 0.116))

  return {
    get output() {
      return out ??= place(lips())
    },
    update() {
      // The root stops on death. The head keeps moving with the ragdoll.
      if (out && root.visible) move(out.panner, lips())
    },
    dispose() {
      if (!out) return
      out.release()
      out = undefined
    },
  }
}
