import { DOWN } from './down.ts'
import { band, level, seeded } from './foley.ts'

type Pull = 'vestGrab' | 'vestDrag'

/** Use the camera's tug clock even when reduced motion suppresses the jolt.
 * The simulation caps frames at 75 ms, well under one pull. */
export function vestCue(from: number, to: number): Pull | undefined {
  for (let at = DOWN.ground + DOWN.tugDelay; at < DOWN.wake && at <= to; at += DOWN.tugPeriod) {
    if (at > from) return at < DOWN.cut ? 'vestGrab' : 'vestDrag'
  }
}

/** Straps tighten across the capsule. A buckle catches as the mount jerks,
 * then, during the blackout, a longer scrape trails across gritty tile. */
export function vestSound(sr: number, seed: number, kind: Pull) {
  const drag = kind === 'vestDrag'
  const random = seeded(seed)
  const duration = drag ? 0.46 : 0.23
  const d = new Float32Array(Math.ceil(sr * duration))
  const rub = band(random, sr, 105, 540), weave = band(random, sr, 650, 3400)
  const grit = band(random, sr, 1800, 5800)
  const catchAt = 0.054 + 0.019 * random(), folds = 15 + 8 * random()
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t / duration
    const pull = Math.min(1, t / catchAt) * (1 - u) ** 2
    const friction = 0.7 + 0.3 * Math.sin(2 * Math.PI * folds * t * (1 - 0.45 * u))
    d[i] = (3 * rub() + 0.85 * weave()) * pull * friction
    const s = t - catchAt
    if (s > 0) {
      d[i] += 0.48 * Math.sin(2 * Math.PI * 285 * s) * Math.exp(-s / 0.017)
      if (drag) d[i] += 0.38 * grit() * Math.min(1, s / 0.03) * (1 - u) * friction
    }
  }
  return level(d, 0.72)
}

export function listenForPulls(signal: AbortSignal, play: (name: Pull, mix: { volume: number; echo: number }) => void) {
  window.addEventListener('bodycam:vest-pull', event => {
    const kind = (event as CustomEvent<Pull>).detail
    if (kind === 'vestGrab') play(kind, { volume: 0.48, echo: 0.04 })
    if (kind === 'vestDrag') play(kind, { volume: 0.62, echo: 0.18 })
  }, { signal })
}
