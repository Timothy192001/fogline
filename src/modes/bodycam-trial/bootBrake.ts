import { band, level, seeded } from './foley.ts'

/** A planted sole takes the weight when the wearer brakes between steps.
 * Watch actual speed after collisions. Releasing Run alone settles at
 * 1.85 m/s, and easing a touch stick back slowly shouldn't scuff either. */
export function makeBootBrake() {
  let sinceRun = Infinity
  return (dt: number, player: { speed: number; down: boolean }) => {
    if (player.down) {
      sinceRun = Infinity
      return false
    }
    if (dt <= 0) return false
    if (player.speed >= 2.6) sinceRun = 0
    else sinceRun += dt
    // At the controls' damping rate a sprint drops below walking pace
    // in 60 ms. Allow one extra frame (up to 75 ms) to see the crossing.
    if (player.speed > 1.65 || sinceRun > 0.14) return false
    sinceRun = Infinity
    return true
  }
}

/** Rubber scrubbing over grit. Successive tread ridges catch further
 * apart as the foot stops. No heel transient to double a regular step. */
export function bootScrape(sr: number, seed: number) {
  const random = seeded(seed)
  const samples = new Float32Array(Math.ceil(0.18 * sr))
  const rubber = band(random, sr, 180, 1100), grit = band(random, sr, 1400, 5800)
  const ridges = 6 + random() * 3
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length, speed = 1 - t
    const pressure = (1 - Math.exp(-32 * t)) * speed ** 1.4
    const tread = 0.72 + 0.28 * Math.cos(2 * Math.PI * ridges * (1 - speed * speed))
    samples[i] = pressure * tread * (rubber() + 0.34 * speed * grit())
  }
  return level(samples, 0.7)
}
