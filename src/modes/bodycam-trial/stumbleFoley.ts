import type { Object3D, Vector3 } from 'three'
import { band, level, seeded } from './foley.ts'
import { STUMBLE, type Stumble, type Walker } from './stumble.ts'

/** The toe catches clothing, then the sole scrapes past it. */
export function toeScuff(sr: number, seed: number) {
  const random = seeded(seed)
  const cloth = band(random, sr, 310, 2900), knock = band(random, sr, 75, 390)
  const data = new Float32Array(Math.ceil(sr * 0.16))
  const folds = 3 + random() * 2
  for (let i = 0; i < data.length; i++) {
    const t = i / sr, u = i / data.length
    const snag = Math.min(1, t / 0.003) * Math.exp(-t / 0.021)
    const scrape = Math.sin(Math.PI * u) * (0.7 + 0.3 * Math.sin(2 * Math.PI * folds * u))
    data[i] = knock() * 3 * snag + cloth() * (0.35 * snag + 0.65 * scrape)
  }
  return level(data, 0.8)
}

interface Trip {
  motion: Stumble
  foot?: Object3D
  ball?: Object3D
  at: Vector3
  scuffed: boolean
  lifted: boolean
}

// The pose runs before either mixer. Keep only the current catch on each
// rig, so killing the runner never leaves a delayed footfall in the hall.
const trips = new WeakMap<Object3D, Trip>()

export function catchToe(root: Object3D, walker: Walker, motion: Stumble, floor: number,
  foot?: Object3D, ball?: Object3D) {
  const at = root.position.clone().set(walker.x + STUMBLE.toe * Math.sin(walker.heading),
    floor + STUMBLE.thick, walker.z + STUMBLE.toe * Math.cos(walker.heading))
  trips.set(root, { motion, foot, ball, at, scuffed: false, lifted: false })
}

/** Returns true while these contacts replace distance-counted footsteps.
 * Use the posed boot, since a runner can trip on either half of a stride. */
export function hearStumble({ root, alive }: { root: Object3D; alive: boolean },
  playAt: (at: Vector3, name: string, mix: { volume: number; rate: number; echo: number }) => void) {
  const trip = trips.get(root)
  if (!trip) return false
  const { motion: { age, force, tread }, foot, ball, at } = trip
  if (!alive || !root.visible || age > 0.75) {
    trips.delete(root)
    return false
  }
  if (!trip.scuffed) {
    trip.scuffed = true
    if (age === 0) playAt(at, 'toeScuff', { volume: 0.21 + 0.6 * force, rate: 0.84 + 0.34 * force, echo: 0.32 })
  }
  // A dragged toe does not warrant a second, heavy step.
  if (force < 0.4 || !foot || !ball) {
    if (age >= 0.16) trips.delete(root)
    return true
  }

  // The hips rise with the body underfoot. Measure clearance above that
  // surface using the same heel and toe radii as the floor shadows.
  const surface = root.position.y + tread
  const heel = foot.getWorldPosition(at).y - 0.085
  const toe = ball.getWorldPosition(at).y - 0.03
  const gap = Math.min(heel, toe) - surface
  if (gap > 0.085) trip.lifted = true
  if (!trip.lifted && age > 0.32) trips.delete(root)
  if (trip.lifted && gap <= 0.035) {
    if (heel < toe) foot.getWorldPosition(at)
    at.y = surface
    playAt(at, 'bootPlant', { volume: (0.3 + 0.68 * force) * (1 - 3 * tread), rate: 1.19 - 0.23 * force, echo: 0.5 })
    trips.delete(root)
  }
  return true
}
