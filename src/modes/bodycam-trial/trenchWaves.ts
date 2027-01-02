// Wave-defense & parallel-trench advancement state machine for Bodycam Trench Zombies.
// Pure logic (no three/DOM imports) so Node tests can verify every transition.

/** Parallel horizontal trench lines along -Z (metres). */
export const TRENCH_Z = [0, -26, -54, -82] as const
/** Half-width front-to-back (2.2 m total — realistic WW1 trench width). */
export const TRENCH_HALF_W = 1.1
/** Half-length horizontally along X (32 m firing line). */
export const TRENCH_HALF_LEN = 16
/** Open no man's land ground elevation above the y = 0 trench duckboards. */
export const GROUND_Y = 1.1
/** Seconds to climb/vault over the front parapet onto open ground. */
export const VAULT_DURATION = 0.6
/** Seconds between waves inside a trench. */
export const WAVE_BREATHER = 2.4
/** Seconds after dropping into a new trench before Wave 1 begins. */
export const TRENCH_INTRO_DELAY = 1.4
/** Seconds after clearing the final trench before looping back to Trench 1. */
export const VICTORY_LOOP_DELAY = 7.0

export const WAVES_PER_TRENCH = 3

/** Growing wave sizes per trench (respecting 30-zombie desktop / 18-zombie phone caps). */
export const DESKTOP_WAVES: readonly (readonly [number, number, number])[] = [
  [8, 12, 16],
  [10, 14, 20],
  [12, 18, 24],
  [14, 20, 28],
]

export const PHONE_WAVES: readonly (readonly [number, number, number])[] = [
  [5, 8, 10],
  [6, 9, 12],
  [8, 11, 15],
  [9, 13, 18],
]

export type TrenchPhase = 'defending' | 'clear' | 'vaulting' | 'advancing' | 'victory'

export interface VaultRequestResult {
  started: boolean
  restarted?: boolean
  caption?: string
}

export interface WaveStepResult {
  caption?: string
  restarted?: boolean
}

export function waveStartCaption(trenchIndex: number, waveIndex: number): string {
  const t = trenchIndex + 1
  if (waveIndex === 0) return `>> Trench ${t} — Wave 1. Hold the line!`
  if (waveIndex === 1) return `>> Trench ${t} — Wave 2 incoming!`
  return `>> Trench ${t} — Final wave! Hold the parapet!`
}

export class TrenchWaves {
  readonly phone: boolean
  phase: TrenchPhase = 'defending'
  trenchIndex = 0
  waveIndex = 0
  waveTotal = 0
  waveSpawned = 0
  waveKilled = 0
  breather = 0.9
  vaultProgress = 0
  vaultStartX = 0
  vaultStartZ = 0
  vaultEndZ = 0
  warnCooldown = 0
  loopCount = 0

  constructor(phone = false) {
    this.phone = phone
    this.waveTotal = this.wavesFor(0, 0)
  }

  wavesFor(trenchIndex: number, waveIndex: number): number {
    const table = this.phone ? PHONE_WAVES : DESKTOP_WAVES
    const t = Math.max(0, Math.min(table.length - 1, trenchIndex))
    const w = Math.max(0, Math.min(WAVES_PER_TRENCH - 1, waveIndex))
    return table[t][w]
  }

  currentTrenchZ(): number {
    return TRENCH_Z[this.trenchIndex]
  }

  nextTrenchZ(): number | null {
    return this.trenchIndex + 1 < TRENCH_Z.length ? TRENCH_Z[this.trenchIndex + 1] : null
  }

  remainingInWave(): number {
    return Math.max(0, this.waveTotal - this.waveKilled)
  }

  pendingSpawns(): number {
    if (this.phase !== 'defending' || this.breather > 0) return 0
    return Math.max(0, this.waveTotal - this.waveSpawned)
  }

  canVault(playerZ: number): boolean {
    if (this.phase !== 'clear') return false
    const tz = this.currentTrenchZ()
    return playerZ <= tz + TRENCH_HALF_W + 0.1 && playerZ >= tz - TRENCH_HALF_W - 0.1
  }

  /** Pull the next wave spawn point on no man's land ahead of the active trench. */
  consumeSpawn(random: () => number = Math.random): { x: number; z: number } | null {
    if (this.pendingSpawns() <= 0) return null
    const tz = this.currentTrenchZ()
    const spreadX = TRENCH_HALF_LEN - 2.0
    const x = (random() * 2 - 1) * spreadX
    const z = tz - 15 - random() * 18
    this.waveSpawned++
    return { x, z }
  }

  /** Record a zombie kill during defense. Returns a radio caption on wave/trench clear. */
  onZombieKilled(): string | null {
    if (this.phase !== 'defending') return null
    this.waveKilled = Math.min(this.waveTotal, this.waveKilled + 1)
    if (this.waveKilled < this.waveTotal) return null

    if (this.waveIndex + 1 < WAVES_PER_TRENCH) {
      const cleared = this.waveIndex + 1
      this.waveIndex++
      this.waveTotal = this.wavesFor(this.trenchIndex, this.waveIndex)
      this.waveSpawned = 0
      this.waveKilled = 0
      this.breather = WAVE_BREATHER
      return `>> Wave ${cleared} cleared. Reload — next wave incoming.`
    }

    if (this.trenchIndex + 1 < TRENCH_Z.length) {
      this.phase = 'clear'
      return ">> Line's clear. Hop the parapet and move up!"
    }

    this.phase = 'victory'
    this.breather = VICTORY_LOOP_DELAY
    this.loopCount++
    return `>> All ${TRENCH_Z.length} trenches held! Sector clear.`
  }

  /** Player pressed the vault/climb action (Space / E / F or touch prompt). */
  requestVault(playerX: number, playerZ: number): VaultRequestResult {
    if (this.phase === 'victory') {
      this.reset()
      return { started: false, restarted: true, caption: '>> Back to Trench 1. Hold the line!' }
    }
    if (this.phase === 'defending') {
      if (this.warnCooldown <= 0) {
        this.warnCooldown = 4.0
        return { started: false, caption: '>> Hold the trench! Clear the wave first.' }
      }
      return { started: false }
    }
    if (this.phase === 'clear' && this.canVault(playerZ)) {
      this.phase = 'vaulting'
      this.vaultProgress = 0
      this.vaultStartX = playerX
      this.vaultStartZ = playerZ
      this.vaultEndZ = this.currentTrenchZ() - TRENCH_HALF_W - 1.15
      return { started: true }
    }
    return { started: false }
  }

  /** Advance timers, parapet vault arc, trench entry detection and victory loop. */
  step(dt: number, player: { x: number; y: number; z: number }): WaveStepResult {
    if (this.warnCooldown > 0) this.warnCooldown = Math.max(0, this.warnCooldown - dt)

    if (this.phase === 'defending' && this.breather > 0) {
      this.breather = Math.max(0, this.breather - dt)
      if (this.breather === 0) {
        return { caption: waveStartCaption(this.trenchIndex, this.waveIndex) }
      }
      return {}
    }

    if (this.phase === 'vaulting') {
      this.vaultProgress = Math.min(1, this.vaultProgress + dt / VAULT_DURATION)
      const s = this.vaultProgress * this.vaultProgress * (3 - 2 * this.vaultProgress)
      player.z = this.vaultStartZ + (this.vaultEndZ - this.vaultStartZ) * s
      player.y = GROUND_Y * s + Math.sin(Math.PI * this.vaultProgress) * 0.22
      if (this.vaultProgress >= 1) {
        player.y = GROUND_Y
        this.phase = 'advancing'
        return { caption: `>> Over the top! Push to Trench ${this.trenchIndex + 2}!` }
      }
      return {}
    }

    if (this.phase === 'advancing') {
      const nextZ = this.nextTrenchZ()
      if (nextZ !== null && player.z <= nextZ + TRENCH_HALF_W - 0.15) {
        this.trenchIndex++
        this.waveIndex = 0
        this.phase = 'defending'
        this.waveTotal = this.wavesFor(this.trenchIndex, 0)
        this.waveSpawned = 0
        this.waveKilled = 0
        this.breather = TRENCH_INTRO_DELAY
        return { caption: `>> In Trench ${this.trenchIndex + 1}! Get on the parapet.` }
      }
      return {}
    }

    if (this.phase === 'victory') {
      this.breather = Math.max(0, this.breather - dt)
      if (this.breather === 0) {
        this.reset()
        return { restarted: true, caption: '>> Next push — Trench 1, Wave 1. Hold the line!' }
      }
      return {}
    }

    return {}
  }

  reset(): void {
    this.phase = 'defending'
    this.trenchIndex = 0
    this.waveIndex = 0
    this.waveTotal = this.wavesFor(0, 0)
    this.waveSpawned = 0
    this.waveKilled = 0
    this.breather = 1.1
    this.vaultProgress = 0
    this.warnCooldown = 0
  }
}
