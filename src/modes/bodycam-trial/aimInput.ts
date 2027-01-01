export interface LookSettings {
  sensitivity?: number
  touchSensitivity?: number
  invertY?: boolean
}

/** Both touch surfaces steer the same player, before the chest spring. */
export function applyLook(player: { yaw: number; pitch: number }, settings: LookSettings,
  x: number, y: number, touchHeight?: number) {
  if (touchHeight !== undefined && touchHeight <= 0) return
  const scale = touchHeight === undefined ? 0.0022 : (settings.touchSensitivity ?? 1) * 2.4 / touchHeight
  const k = (settings.sensitivity ?? 1) * scale
  player.yaw -= x * k
  player.pitch = Math.max(-1.48, Math.min(1.48, player.pitch + y * k * (settings.invertY ? 1 : -1)))
}

/** Reserve an initial downward swipe for the magazine. Once the thumb is
 * tracking a target it can follow it down without triggering a reload. */
export function fireDrag(x: number, y: number, mouse: boolean) {
  let mode: 'pending' | 'aim' | 'reload' | 'done' = mouse ? 'reload' : 'pending'
  return (nextX: number, nextY: number) => {
    if (mode === 'done') return
    const dx = nextX - x, dy = nextY - y
    if (mode === 'pending') {
      if (Math.hypot(dx, dy) < 8) return // ignore small shifts on a tap
      mode = dy > 1.5 * Math.abs(dx) ? 'reload' : 'aim'
    }
    if (mode === 'reload') {
      if (dy <= 48) return
      mode = 'done'
      return 'reload' as const
    }
    x = nextX
    y = nextY
    return { dx, dy }
  }
}
