// rb_soldier_2, in-place loops. Each pair gives the end fraction of one
// step (half a clip) and metres per second swept back by the sole at 1x.
// The jog spends the last part of the step airborne. Let it recover there
// so matching the fast toe plant doesn't turn the whole jog into slow motion.
const walk = [[0.05, 1], [0.2, 1.28], [0.25, 1.07], [0.55, 0.96], [0.9, 0.92], [1, 1]]
// The recovery section keeps the mean jog speed at 3.4 m/s (the shared gait).
const jog = [[0.075, 6.9], [0.23, 5.5], [0.38, 5.8], [0.42, 3.5], [0.96, 1.65], [1, 3.2]]

/** Advance by signed ground distance. Map the clip clock to distance
 * and back so one slow frame can cross a toe-off or loop boundary in
 * either direction without losing any of the step. */
export function partnerRate(clip: 'Walk_Loop' | 'Jog_Fwd_Loop', time: number, duration: number, speed: number, dt: number) {
  if (speed === 0 || duration <= 0) return 0
  const profile = clip === 'Walk_Loop' ? walk : jog
  const step = duration / 2
  const phase = time / step - Math.floor(time / step)
  let start = 0, length = 0, distance = 0
  for (const [end, sweep] of profile) {
    if (phase >= start && phase < end) {
      if (dt === 0) return speed / sweep
      distance = length + (phase - start) * sweep
    }
    length += (end - start) * sweep
    start = end
  }

  distance += speed * dt / step
  const steps = Math.floor(distance / length)
  distance -= steps * length
  start = 0
  for (const [end, sweep] of profile) {
    const span = (end - start) * sweep
    if (distance <= span) return (steps + start + distance / sweep - phase) * step / dt
    distance -= span
    start = end
  }
  return (steps + 1 - phase) * step / dt
}
