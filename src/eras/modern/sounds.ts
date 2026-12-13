// Genre G1 (pure): Holdfast's sounds. Which of Fogline's code-made sounds (src/engine/sfx.ts) each gun, blow and
// event uses, and the music: Fogline's Step 95 (music that follows the fight) is not done yet, so Holdfast uses a
// simple two-layer fade: a calm layer by day, a fight layer that swells for a swarm, a chase or a fight up close.
// Everything is code-made (no downloads), so Holdfast's audio costs 0 MB.
import type { ModernGunId } from './arms.ts'

/** Tim: the sound each gun fires with (any name from src/engine/sfx.ts SFX), and the event sounds. */
export const HOLDFAST_SOUND = {
  guns: { pistol: 'semi', revolver: 'pistol', pump: 'shotgun', lever: 'rifle', hunting: 'rifle', carbine: 'rifle', smg: 'smg', nailgun: 'ping', battle: 'rifle', lmg: 'mg', flamer: 'whoosh' } as Record<ModernGunId, string>,
  reload: 'mag_out', jam: 'dry', swing: 'swing', meleeHit: 'chop', hit: 'flesh', die: 'zdie', bite: 'zattack',
  screech: 'screech', burst: 'boom', boom: 'boom', fire: 'blaze', throw: 'whoosh', lure: 'ping', turret: 'smg',
  /** A swarm arrives (and the last swarm). Nightrunners shriek when one spots you. */
  siren: 'siren', shriek: 'howl', groan: 'groan',
  /** Seconds between groans from the nearest dead (one at a time), and how near (m) they must be. */
  groanEverySec: [2.5, 5] as [number, number], groanM: 25,
  /** Bites on you sound at most this often (s). */
  biteEverySec: 0.5,
}

/** An event the fight reports ('gun': the gun in your hands fires). */
export type SoundEvent = 'gun' | 'reload' | 'jam' | 'swing' | 'meleeHit' | 'hit' | 'die' | 'bite' | 'screech' | 'burst' | 'boom' | 'fire' | 'throw' | 'lure' | 'turret' | 'siren' | 'shriek'

/** Tim: the two music layers (sounds from sfx.ts), their loudest level, and how fast they fade (per second). */
export const HOLDFAST_MUSIC = {
  calm: 'music', fight: 'heartbeat', calmMax: 0.35, fightMax: 0.5, fadePerSec: 0.25,
  /** How many of the dead within 20 m make it a fight on their own. */
  nearForFight: 6,
}

export interface MusicState { swarm: boolean; pursuit: number; near: number; night: boolean; down: boolean }

/** The level each layer heads for (0..1 of its max): calm by day, quieter at night; the fight layer for a swarm,
 *  a chase (Pursuit) or a crowd near you. Silent while you are down. */
export function musicTarget(s: MusicState): { calm: number; fight: number } {
  if (s.down) return { calm: 0, fight: 0 }
  const fight = Math.max(s.swarm ? 1 : 0, Math.min(1, s.pursuit / 2), Math.min(1, s.near / HOLDFAST_MUSIC.nearForFight))
  return { calm: (1 - fight) * (s.night ? 0.6 : 1), fight }
}

/** One step of a fade toward `target` (no overshoot). */
export function fadeToward(level: number, target: number, dt: number, perSec = HOLDFAST_MUSIC.fadePerSec): number {
  const d = target - level, step = perSec * dt
  return Math.abs(d) <= step ? target : level + Math.sign(d) * step
}
