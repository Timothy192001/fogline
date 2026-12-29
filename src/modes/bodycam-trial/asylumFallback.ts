import { decayNoise } from './asylum.ts'

// Tiny seamless substitutes for the plaster and wood scans. Keep the mean
// reflectance close to the real maps so replacements don't flash in the beam.
export function fallbackScans(side = 64) {
  const noise = decayNoise(side)
  function pair(wood: boolean) {
    const color = new Uint8Array(side * side * 4).fill(255)
    const normal = new Uint8Array(color.length).fill(255)
    for (let i = 0; i < color.length; i += 4) {
      const cloud = noise[i] / 255 - 0.5
      const grit = noise[i + 1] / 255 - 0.5
      const grain = Math.sin(2 * Math.PI * 13 * (i / 4 % side) / side + 2 * cloud)
      const value = wood ? 100 + 32 * cloud + 16 * grain : 110 + 34 * cloud + 38 * grit
      color[i] = color[i + 1] = color[i + 2] = Math.round(value)
    }

    // Centre differences wrap across tile boundaries. Normal maps are linear.
    const height = (x: number, y: number) => color[4 * ((y + side) % side * side + (x + side) % side)]
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = (y * side + x) * 4
        const dx = (height(x - 1, y) - height(x + 1, y)) / 180
        const dy = (height(x, y - 1) - height(x, y + 1)) / 180
        const scale = 127.5 / Math.hypot(dx, dy, 1)
        normal[i] = Math.round(127.5 + dx * scale)
        normal[i + 1] = Math.round(127.5 + dy * scale)
        normal[i + 2] = Math.round(127.5 + scale)
      }
    }
    return { color, normal }
  }
  const plaster = pair(false), timber = pair(true)
  return { plaster: plaster.color, plasterNormal: plaster.normal, timber: timber.color, timberNormal: timber.normal }
}

/** Fetch one scan independently. Low quality never requests a larger file.
 * A request can finish after the trial has been closed. */
export async function upgradeScan<T extends { dispose(): void }>(
  low: boolean, load: (tier: 'medium' | 'low') => Promise<T>, disposed: () => boolean, apply: (scan: T) => void,
) {
  for (const tier of ['medium', 'low'] as const) {
    if (low && tier === 'medium') continue
    if (disposed()) return
    let scan: T
    try {
      scan = await load(tier)
    } catch (error) {
      if (tier === 'low') throw error
      continue
    }
    if (disposed()) scan.dispose()
    else apply(scan)
    return
  }
}
