/** Stay on the bloom mip that still has at least one texel per meter
 * sample along the long edge, even at odd resolutions. */
export function meterLevel(width: number, height: number, grid: number) {
  return Math.max(0, Math.floor(Math.log2(Math.max(width, height) / grid)))
}

/** The meter closes quickly in strong light, then eases back to the user's
 * brightness. The previous reading describes the elapsed frame. */
export function exposureResponse(dt: number) {
  const elapsed = Math.max(0, Math.min(dt, 0.075))
  return {
    close: -Math.expm1(-elapsed / 0.065),
    recover: -Math.expm1(-elapsed / 0.34),
  }
}
