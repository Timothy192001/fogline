interface Positions {
  count: number
  getX(i: number): number
  getY(i: number): number
  getZ(i: number): number
}

/** The trial rigs stand on Y=0 in bind pose. Keep the bottom vertex in
 * each 4 cm patch so the contact can roll from heel to toe. Sample only
 * these indices after skinning, never scan a whole mesh during play. */
export function soleSamples(p: Positions): number[] {
  const sole = new Map<string, number>()
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (Math.abs(y) > 0.035) continue
    const key = Math.floor(p.getX(i) / 0.04) + ',' + Math.floor(p.getZ(i) / 0.04)
    const previous = sole.get(key)
    if (previous === undefined || y < p.getY(previous)) sole.set(key, i)
  }
  return [...sole.values()]
}

/** In a shamble one shoe always carries the weight. As the sprint fades
 * in, allow both shoes off the floor, still lifting any buried toes. */
export function soleLift(gap: number, sprintWeight: number) {
  if (!Number.isFinite(gap)) return 0
  return Math.min(0.08, Math.max(-0.08 + 0.068 * sprintWeight, -gap))
}

/** At 1x playback the planted soles of Sprint_Loop travel backwards at
 * 7.8–8.5 m/s on the three trial rigs. Match that sweep to the charge,
 * then let the trailing leg recover quickly while the foot is airborne.
 * Keep a small shuffle when pivoting or gathering speed. */
export function sprintRate(time: number, duration: number, speed: number, dt: number) {
  const plant = Math.max(0.18, speed / 8.2)
  const recover = 0.35 + 0.27 * speed
  function rate(t: number) {
    // Contact spans in the 20-frame clip, measured from the skinned shoes.
    const frame = 20 * ((t / duration) % 1)
    const edge = Math.max(Math.min(frame - 1, 4 - frame), Math.min(frame - 12, 14.5 - frame))
    const blend = Math.min(1, Math.max(0, 1 + edge / 0.6))
    return recover + (plant - recover) * blend * blend * (3 - 2 * blend)
  }

  // A slow frame can cross a landing or lift-off. Integrate the clip clock
  // in small steps, leaving the actual pose and cross-fade to one mixer tick.
  if (dt <= 0) return rate(time)
  const steps = Math.ceil(dt * 240), step = dt / steps
  let t = time
  for (let i = 0; i < steps; i++) t += step * rate(t + 0.5 * step * rate(t))
  return (t - time) / dt
}
