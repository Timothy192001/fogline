// The noise a small body camera makes by itself. No three or Web Audio
// import, so node can test it. Seconds and Hz.

export const MIC_HISS = {
  /** Loudness going into the microphone's automatic gain, as an RMS level.
   * Set to 0 to compare without it. */
  level: 0.0024,
  /** Long enough that the ear does not pick out the repeat. */
  length: 5.3,
  /** Cross-faded into the start, so the loop has no seam. */
  seam: 0.12,
  /** Below this the noise rises, as it does in a cheap preamp. */
  corner: 420,
} as const

/** A loop of electronic noise: flat hiss over a soft rumble, scaled to an RMS
 * of 1. The microphone's own filters then shape it like everything else. */
export function micHiss(sr: number, random: () => number): Float32Array {
  const count = Math.round(sr * MIC_HISS.length), seam = Math.round(sr * MIC_HISS.seam)
  const raw = new Float32Array(count + seam)
  const k = 1 - Math.exp(-2 * Math.PI * MIC_HISS.corner / sr)
  let low = 0
  for (let i = 0; i < raw.length; i++) {
    const white = random() * 2 - 1
    low += (white - low) * k
    raw[i] = white + 2.4 * low
  }
  // What follows the end fades out over the start. Equal power, because the
  // two are unrelated noise.
  const loop = raw.slice(0, count)
  for (let i = 0; i < seam; i++) {
    const t = i / seam * Math.PI / 2
    loop[i] = raw[i] * Math.sin(t) + raw[count + i] * Math.cos(t)
  }
  const mean = loop.reduce((sum, x) => sum + x, 0) / count
  const rms = Math.sqrt(loop.reduce((sum, x) => sum + (x - mean) ** 2, 0) / count)
  return loop.map(x => (x - mean) / rms)
}
