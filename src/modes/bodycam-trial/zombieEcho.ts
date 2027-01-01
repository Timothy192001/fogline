interface Send { value: number; setTargetAtTime(value: number, time: number, constant: number): void }

/** The direct sound passes through an inverse-distance panner. The hall
 * sends bypass it, so a groan at the far doors used to feed as much echo
 * as one right against the vest. Lose half as many dB on the reflections
 * as on the direct path, keeping a greater *proportion* of echo at range. */
export function trackZombieEcho(panner: Pick<PannerNode, 'refDistance' | 'rolloffFactor'>, ...sends: Send[]) {
  const levels = sends.map(send => send.value)
  const { refDistance, rolloffFactor } = panner
  let last = -1
  return (distance: number, now: number) => {
    const beyond = Math.max(0, distance - refDistance)
    const scale = Math.sqrt(refDistance / (refDistance + rolloffFactor * beyond))
    // Ignore tiny changes from camera sway. Always restore the close mix.
    if (scale === last || (scale < 1 && Math.abs(scale - last) < 0.003)) return
    for (let i = 0; i < sends.length; i++) {
      const gain = levels[i] * scale
      // Start at the spawn distance, then ease changes during a cry.
      if (last < 0) sends[i].value = gain
      else sends[i].setTargetAtTime(gain, now, 0.025)
    }
    last = scale
  }
}
