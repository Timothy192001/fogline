import { cameraPose, type CameraMotion } from './cameraMotion.ts'

// The hands go to the aim first and the chest, with the camera on it, comes
// round after them. Angles in radians, positions in the caller’s units.
export const LEAD = {
  arms: 0.7, // share of the turn made by the arms, the rest by the wrists
  level: 0.55, // share of the camera's lean that the hands do not follow
  reload: 0.5, // how much less they lead while busy with a magazine
  hold: 0.16, // after a shot, the bore stays on the shot line this long
  release: 0.42, // and is free to lead again by this time
} as const

export interface Lead { yaw: number; pitch: number; roll: number }

/** How far the aim is ahead of the chest. Asks the camera's own pose, with
 * its steps, recoil and hits left out, so the two always meet when a turn ends. */
export function aimLead(motion: CameraMotion, reducedMotion: boolean): Lead {
  const chest = cameraPose({ ...motion, speed: 0, shots: [], blows: [] }, 0, reducedMotion)
  return {
    yaw: motion.yaw.target - chest.yaw,
    pitch: motion.pitch.target - chest.pitch,
    roll: -LEAD.level * chest.roll,
  }
}

interface Pose { x: number; y: number; z: number; pitch: number; yaw: number; roll: number }

/** Swing a camera-space pistol pose toward the aim. Bullets leave along the
 * centre of the lens, so a shot turns the wrists back to it. The arms stay
 * where they are, or the whole pistol would jump. */
export function leadPistol(pose: Pose, lead: Lead, lift: number, shotAge: number): Pose {
  const busy = 1 - LEAD.reload * lift
  const t = Math.min(1, Math.max(0, (shotAge - LEAD.hold) / (LEAD.release - LEAD.hold)))
  const wrists = busy * t * t * (3 - 2 * t)
  const yaw = LEAD.arms * busy * lead.yaw, pitch = LEAD.arms * busy * lead.pitch
  // Orbit the chest: pitch about X, then yaw about Y.
  const y = pose.y * Math.cos(pitch) - pose.z * Math.sin(pitch)
  const z = pose.y * Math.sin(pitch) + pose.z * Math.cos(pitch)
  return {
    x: pose.x * Math.cos(yaw) + z * Math.sin(yaw),
    y,
    z: z * Math.cos(yaw) - pose.x * Math.sin(yaw),
    pitch: pose.pitch + wrists * lead.pitch,
    yaw: pose.yaw + wrists * lead.yaw,
    roll: pose.roll + busy * lead.roll,
  }
}
