import { blowEnvelope, CHEST_CAMERA } from './cameraMotion.ts'

interface Strike { x: number; z: number; across: number }
interface Player { position: { x: number; z: number }; yaw: number }

/** Resolve the shove once, in the wearer's frame at contact. Turning away
 * during recovery must not change which wrist took the blow. */
export function handImpulse(time: number, player: Player, hit: Strike) {
  const x = player.position.x - hit.x, z = player.position.z - hit.z
  const length = Math.hypot(x, z) || 1
  const s = Math.sin(player.yaw), c = Math.cos(player.yaw)
  const back = (x * s + z * c) / length
  const side = (x * c - z * s) / length
  const twist = hit.across * back
  return { time, pitch: 0.072 * back, yaw: 0.13 * twist + 0.11 * side, roll: 0.105 * twist }
}

/** The chest moves first. The arms briefly counter its pitch and twist,
 * catch up and overshoot a little as the wearer steadies the pistol. */
export function handOffset(hits: readonly ReturnType<typeof handImpulse>[], time: number) {
  let pitch = 0, yaw = 0, roll = 0
  for (const hit of hits) {
    const age = time - hit.time
    const weight = blowEnvelope(age).kick * (1 - 4 * age / CHEST_CAMERA.blowRecovery)
    // Let the initial vertical vibration pass before the forearms lift.
    const lift = Math.min(1, Math.max(0, age / CHEST_CAMERA.blowAttack))
    pitch += hit.pitch * weight * lift
    yaw += hit.yaw * weight
    roll += hit.roll * weight
  }
  // Several attackers can land together. Limit the combined swing while
  // keeping the direction and the relative pitch, yaw and cant intact.
  const scale = 1 / Math.max(1, Math.hypot(pitch, yaw, roll) / 0.18)
  return { pitch: pitch * scale, yaw: yaw * scale, roll: roll * scale }
}
