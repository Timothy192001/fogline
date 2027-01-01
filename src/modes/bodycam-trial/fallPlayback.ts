import type { Ragdoll } from '../../engine/ragdoll.ts'

const step = 1 / 60 // the shared ragdoll's fixed step
const epsilon = 1e-9

/** Solve through the end of the current frame. Blend joint positions in
 * world space so a twisting shoulder can't swing a planted hand through
 * the floor. Only the displayed skeleton sees the intermediate points. */
export function makeFallPlayback(body: Pick<Ragdoll, 'running' | 'update'>, points: Float32Array,
  collide: () => void, pose: (sample: Float32Array<ArrayBuffer>) => void) {
  const start = new Float32Array(points.length), sample = new Float32Array(points.length)
  let ahead = 0

  function show() {
    const t = ahead / step
    for (let i = 0; i < points.length; i++) sample[i] = points[i] + (start[i] - points[i]) * t
    pose(sample)
  }

  return {
    reset() { ahead = 0 },
    update(dt: number) {
      if (dt <= 0) return
      // Finish the last interval even if the body went to sleep on that tick.
      if (ahead > 0) {
        dt -= ahead
        ahead = dt < -epsilon ? -dt : 0
        if (dt <= epsilon || !body.running) return show()
      }
      while (body.running && dt > epsilon) {
        if (dt < step - epsilon) start.set(points)
        body.update(step)
        collide()
        dt -= step
        if (dt < -epsilon) {
          ahead = -dt
          show()
        }
      }
    },
  }
}
