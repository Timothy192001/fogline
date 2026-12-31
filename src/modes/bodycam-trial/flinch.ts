// Seconds since a nonfatal hit. The chest takes the impulse first. The
// head follows it, then tips back a little as the shoulders come forward.
const PEAK = 0.075
const RELEASE = 0.22
const LAG = 0.035

function pulse(t: number) {
  if (t <= 0 || t >= RELEASE) return 0
  const x = t < PEAK ? t / PEAK : (RELEASE - t) / (RELEASE - PEAK)
  return x * x * (3 - 2 * x)
}

/** Spine bends and relative neck rotation in radians. The neck already
 * inherits both spine bends, so subtract them to let the head lag. */
export function flinchPose(age: number) {
  if (age >= RELEASE + LAG) return null
  const chest = pulse(age)
  const lower = 0.22 * chest, upper = 0.3 * chest
  return { lower, upper, twist: 0.55 * chest, neck: 0.35 * pulse(age - LAG) - lower - upper }
}
