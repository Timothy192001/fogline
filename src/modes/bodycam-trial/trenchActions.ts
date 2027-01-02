// Pure player movement & tactical action state for Bodycam Trench Zombies.
// No three.js or DOM imports so Node unit tests verify every transition.
import type { TrenchWaves, VaultRequestResult } from './trenchWaves.ts'

export const STAND_EYE_Y = 1.46
export const CROUCH_EYE_Y = 0.92
/** Jump vertical launch speed (m/s). Peak height = v^2 / (2g) ~= 1.00 m above floor,
 * bringing eye height to ~2.46 m — easily clearing the 1.38 m parapet & sandbags. */
export const JUMP_VELOCITY = 5.45
export const JUMP_GRAVITY = 14.8
export const MELEE_DURATION = 0.36
export const MELEE_COOLDOWN = 0.62
export const MELEE_RANGE = 2.4
export const GRENADE_MAX = 3
export const GRENADE_COOLDOWN = 0.95
export const GRENADE_THROW_DURATION = 0.34
export const GRENADE_FUSE = 1.55
export const GRENADE_BLAST_RADIUS = 5.5

export interface JumpResult {
  jumped: boolean
  vault?: VaultRequestResult
}

export class TrenchActions {
  // Jump & landing state
  vy = 0
  jumpOffset = 0
  airborne = false
  landDip = 0
  landDipVel = 0

  // Stance & aim
  crouchToggle = false
  crouchHold = false
  crouchBlend = 0
  sprintToggle = false
  adsHold = false
  adsToggle = false
  adsBlend = 0

  // Tactical moves
  meleeTimer = 0
  meleeCooldown = 0
  grenades = GRENADE_MAX
  grenadeCooldown = 0
  grenadeThrowTimer = 0
  flashlightOn = false
  blastShake = 0

  get crouching(): boolean {
    return this.crouchToggle || this.crouchHold
  }

  get aiming(): boolean {
    return this.adsHold || this.adsToggle
  }

  eyeHeight(): number {
    return STAND_EYE_Y + (CROUCH_EYE_Y - STAND_EYE_Y) * this.crouchBlend
  }

  /** Request a jump (Space / phone Jump button). When the trench line is clear,
   * vaults cleanly up and over the parapet; during active waves, jumps vertically
   * so you can peek or shoot over the sandbags while the parapet still holds you in. */
  requestJump(playerX: number, playerZ: number, waves: TrenchWaves): JumpResult {
    if (waves.phase === 'vaulting') return { jumped: false }
    if (waves.phase === 'victory') {
      const vault = waves.requestVault(playerX, playerZ)
      if (vault.restarted) this.reset()
      return { jumped: false, vault }
    }
    if (waves.phase === 'clear' && waves.canVault(playerZ)) {
      this.crouchToggle = false
      this.crouchHold = false
      this.airborne = false
      this.vy = 0
      this.jumpOffset = 0
      const vault = waves.requestVault(playerX, playerZ)
      return { jumped: true, vault }
    }
    if (this.airborne) return { jumped: false }
    this.crouchToggle = false
    this.crouchHold = false
    this.airborne = true
    this.vy = JUMP_VELOCITY
    return { jumped: true }
  }

  toggleCrouch(): boolean {
    if (this.airborne) return false
    this.crouchToggle = !this.crouchToggle
    if (this.crouchToggle) this.sprintToggle = false
    return this.crouchToggle
  }

  setCrouchHold(held: boolean): void {
    this.crouchHold = held
    if (held) this.sprintToggle = false
  }

  toggleSprint(): boolean {
    this.sprintToggle = !this.sprintToggle
    if (this.sprintToggle) {
      this.crouchToggle = false
      this.adsToggle = false
    }
    return this.sprintToggle
  }

  toggleAds(): boolean {
    this.adsToggle = !this.adsToggle
    if (this.adsToggle) this.sprintToggle = false
    return this.adsToggle
  }

  setAdsHold(held: boolean): void {
    this.adsHold = held
    if (held) this.sprintToggle = false
  }

  triggerMelee(): boolean {
    if (this.meleeCooldown > 0) return false
    this.meleeTimer = MELEE_DURATION
    this.meleeCooldown = MELEE_COOLDOWN
    return true
  }

  triggerGrenade(): boolean {
    if (this.grenades <= 0 || this.grenadeCooldown > 0) return false
    this.grenades--
    this.grenadeCooldown = GRENADE_COOLDOWN
    this.grenadeThrowTimer = GRENADE_THROW_DURATION
    return true
  }

  refillGrenades(amount = 2): void {
    this.grenades = Math.min(GRENADE_MAX, this.grenades + amount)
  }

  toggleFlashlight(): boolean {
    this.flashlightOn = !this.flashlightOn
    return this.flashlightOn
  }

  addBlastShake(intensity: number): void {
    this.blastShake = Math.min(1, Math.max(this.blastShake, intensity))
  }

  /** Advance jump physics, landing spring dip, crouch/ADS smoothing, and cooldowns. */
  step(dt: number, groundY: number, currentY: number, vaulting: boolean): number {
    if (dt <= 0) return currentY

    // Cooldowns & timers
    this.meleeTimer = Math.max(0, this.meleeTimer - dt)
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt)
    this.grenadeCooldown = Math.max(0, this.grenadeCooldown - dt)
    this.grenadeThrowTimer = Math.max(0, this.grenadeThrowTimer - dt)
    this.blastShake *= Math.exp(-5.5 * dt)
    if (this.blastShake < 0.002) this.blastShake = 0

    // Smooth stance & aim blends (frame-rate independent exponential damping)
    const crouchTarget = this.crouching && !this.airborne && !vaulting ? 1 : 0
    this.crouchBlend += (crouchTarget - this.crouchBlend) * (1 - Math.exp(-12 * dt))
    if (Math.abs(crouchTarget - this.crouchBlend) < 0.001) this.crouchBlend = crouchTarget

    const adsTarget = this.aiming && this.meleeTimer <= 0 && !vaulting ? 1 : 0
    this.adsBlend += (adsTarget - this.adsBlend) * (1 - Math.exp(-14 * dt))
    if (Math.abs(adsTarget - this.adsBlend) < 0.001) this.adsBlend = adsTarget

    // Critically damped landing dip spring (omega = 16 rad/s)
    const w = 16
    const decay = Math.exp(-w * dt)
    const b = this.landDipVel + w * this.landDip
    this.landDip = (this.landDip + b * dt) * decay
    this.landDipVel = (this.landDipVel - w * b * dt) * decay
    if (Math.abs(this.landDip) < 0.0005 && Math.abs(this.landDipVel) < 0.002) {
      this.landDip = 0
      this.landDipVel = 0
    }

    if (vaulting) {
      this.airborne = false
      this.vy = 0
      this.jumpOffset = 0
      return currentY
    }

    if (this.airborne) {
      this.vy -= JUMP_GRAVITY * dt
      let nextY = currentY + this.vy * dt
      if (nextY <= groundY) {
        const impact = Math.min(8, Math.abs(this.vy))
        nextY = groundY
        this.airborne = false
        this.vy = 0
        this.jumpOffset = 0
        // Smooth downward landing dip proportional to impact speed
        this.landDipVel -= impact * 0.24
      } else {
        this.jumpOffset = nextY - groundY
      }
      return nextY
    }

    // Grounded: smoothly follow trench floor / no man's land elevation
    const k = 1 - Math.exp(-16 * dt)
    let nextY = currentY + (groundY - currentY) * k
    if (Math.abs(groundY - nextY) < 0.0015) nextY = groundY
    this.jumpOffset = 0
    return nextY
  }

  reset(): void {
    this.vy = 0
    this.jumpOffset = 0
    this.airborne = false
    this.landDip = 0
    this.landDipVel = 0
    this.crouchToggle = false
    this.crouchHold = false
    this.crouchBlend = 0
    this.sprintToggle = false
    this.adsHold = false
    this.adsToggle = false
    this.adsBlend = 0
    this.meleeTimer = 0
    this.meleeCooldown = 0
    this.grenades = GRENADE_MAX
    this.grenadeCooldown = 0
    this.grenadeThrowTimer = 0
    this.blastShake = 0
  }
}
