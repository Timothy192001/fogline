import { firstLanding, type Case, type Vec } from './discharge.ts'

// Each trial has one camera and one shell mix (recorded or synthesized).
// The weapon and world discharge modules can also run without either mix.
type Ring = (at: Vec, delay: number) => void
const listeners = new WeakMap<object, Ring>()

export function listenForBrass(camera: object, signal: AbortSignal, ring: Ring) {
  listeners.set(camera, ring)
  signal.addEventListener('abort', () => {
    if (listeners.get(camera) === ring) listeners.delete(camera)
  }, { once: true })
}

export function launchBrass(camera: object, launch: Pick<Case, 'at' | 'velocity'>, floor: number) {
  const ring = listeners.get(camera)
  if (!ring) return
  const hit = firstLanding(launch, floor)
  if (hit) ring(hit.at, hit.delay)
}
