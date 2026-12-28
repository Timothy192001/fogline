// Viewmodel coordinates in millimetres, rotations in radians. The trial owns
// ammo and action timing. Sampling its clock also handles skipped frames.
export interface Magazine {
  readonly reloadRemaining: number
  readonly reloadTime: number
  readonly ammo: number
}

function ease(t: number, a: number, b: number) {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

export function pistolAction(weapon: Magazine, shotAge: number) {
  const t = weapon.reloadRemaining > 0 ? 1 - weapon.reloadRemaining / weapon.reloadTime : 0
  const lift = ease(t, 0, 0.28) - ease(t, 0.74, 1)
  const reach = ease(t, 0.03, 0.33)
  const seat = ease(t, 0.62, 0.72) - ease(t, 0.72, 0.79)
  // Exchange magazines below frame. Guide the new one straight up the
  // raked grip before the support hand returns to its firing position.
  const drop = ease(t, 0.16, 0.36)
  const feed = ease(t, 0.42, 0.70)
  const extension = t < 0.4 ? drop : 1 - feed
  const kick = 1 - ease(shotAge, 0.012, 0.155)
  const lock = weapon.ammo === 0 ? 1 - ease(t, 0.76, 0.81) : 0
  return {
    lift, seat,
    // Hold through a quick follow-up, then relax into the running carry.
    point: 1 - ease(shotAge, 0.34, 0.66),
    flip: kick * ease(shotAge, 0, 0.024),
    separate: reach * (1 - ease(t, 0.36, 0.43)),
    magazine: 375 * extension,
    support: 375 * (reach - feed) + 72 * (ease(t, 0.05, 0.23) - ease(t, 0.72, 0.85)),
    kick, slide: 36 * Math.max(lock, 1 - ease(shotAge, 0.018, 0.082)),
    flash: (1 - ease(shotAge, 0, 0.065)) ** 2,
  }
}

export function pistolPose(action: ReturnType<typeof pistolAction>, player: { speed: number; stride: number },
  fov: number, aspect: number, reducedMotion: boolean) {
  const half = Math.tan(fov * Math.PI / 360)
  const width = Math.min(1, aspect * half / 0.82)
  const motion = reducedMotion ? 0.25 : 1
  const phase = player.stride * 2 * Math.PI / 1.8
  const walk = motion * Math.min(1.5, player.speed / 1.85)
  const sprint = ease(player.speed, 2, 3.6) * (1 - action.lift)
  const lift = action.lift * (reducedMotion ? 0.65 : 1)
  const kick = action.kick * motion
  const x = (83 + (123 * width - 84) * lift + 18 * sprint) * width + 12 * walk * Math.sin(phase - 0.6)
  const y = -198 * half + 95 * half * lift + 15 * kick + 5 * action.seat
    - 45 * sprint + 7 * walk * Math.sin(2 * phase - 0.9)
  const z = -365 + 45 * lift * width + 21 * kick + 31 * sprint
  const roll = -0.11 - 0.64 * lift - 0.15 * sprint + 0.038 * walk * Math.sin(phase)
  const pitch = 0.032 + 0.19 * kick + 0.18 * lift + 0.019 * walk * Math.cos(2 * phase)
  const yaw = (0.09 + 0.63 * lift) * width

  // Keep the grip low. Rotate the bore, 19 mm above the canted grip, onto
  // the centre ray at three metres in uncompressed model space. The slide
  // moves on the flash frame and the muzzle climbs just after it.
  if (!sprint) return { x, y, z, pitch, yaw, roll }
  const point = sprint * action.point
  const carry = (sprint - point) * motion
  const depth = 3000 + z
  const aimYaw = Math.atan2(x - 19 * Math.sin(roll), depth)
  const aimPitch = Math.atan2(-y - 19 * Math.cos(roll), Math.hypot(x, depth)) + 0.19 * action.flip * motion
  return {
    x, y, z, roll,
    pitch: pitch + (aimPitch - pitch) * point - 0.26 * carry,
    yaw: yaw + (aimYaw - yaw) * point + 0.27 * width * carry,
  }
}
