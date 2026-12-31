// The optional Ward transom is one indexed mesh in hall coordinates. Its
// UVs encode offset across the stock and half width in metres. The rails
// extend *into* the plate, so a bounding box over all the iron won't work.
export function spillPlacement(position: ArrayLike<number>, uv: ArrayLike<number>) {
  if (position.length % 3 || position.length / 3 !== uv.length / 2) return
  let front = -Infinity, back = Infinity
  let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity
  let span = 0, bottom = Infinity, top = -Infinity
  let centreBar = false
  for (let i = 0, j = 0; i < position.length; i += 3, j += 2) {
    const x = position[i], y = position[i + 1], z = position[i + 2]
    const across = uv[j], half = uv[j + 1]
    if (!Number.isFinite(x + y + z + across + half) || Math.abs(across) > half + 1e-6) return
    if (half === 0) {
      front = Math.max(front, z)
      left = Math.min(left, x)
      right = Math.max(right, x)
      low = Math.min(low, y)
      high = Math.max(high, y)
    } else if (Math.abs(half - 0.018) < 1e-6) {
      back = Math.min(back, z)
      span = Math.max(span, Math.abs(x - across))
      if (Math.abs(x - across) < 1e-5) centreBar = true
    } else if (Math.abs(half - 0.022) < 1e-6) {
      // Inner edges of the two cross rails. Ignore the small peened heads.
      bottom = Math.min(bottom, y - across + half)
      top = Math.max(top, y - across - half)
    }
  }

  // Require the opening over the centre doors, with solid backing behind
  // the entire patch and room on both sides of it for depth precision.
  const radius = span * 0.8
  if (!centreBar || radius < 0.5 || left > -radius || right < radius ||
      low > bottom || high < top || bottom < 2.94 || top > 3.5 || top - bottom < 0.1 ||
      !Number.isFinite(front) || back - front < 0.01) return
  return { width: radius * 2, height: top - bottom, y: (bottom + top) / 2, z: front + 0.004 }
}

// Normalised plane UV. Light comes from below the sill. Put the crest low
// and let the longer upper tail and both ends die with zero slope.
export function spillRed(u: number, v: number) {
  const x = 2 * u - 1
  const crest = 1 / 3
  const y = (v - crest) / (v < crest ? crest : 1 - crest)
  return 0.108 * Math.max(0, 1 - x * x - y * y) ** 2
}

// Ruby intensity is already baked into the glass vertices. Its red material
// multiplier carries the filament response, including any sag or blackout.
export function spillPower(red: number) {
  return Number.isFinite(red) ? Math.max(0, Math.min(red, 1)) : 0
}
