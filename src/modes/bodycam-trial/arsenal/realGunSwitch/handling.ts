import type { WeaponState } from '../../weaponAnim.ts'

export interface GunSpec {
  capacity: number
  interval: number
  reloadTime: number
  /** Per projectile, relative to one pistol torso hit. Spread is a cone half-angle in radians. */
  damage: number
  pellets: number
  spread: number
  falloffStart: number
  falloffEnd: number
  minDamageScale: number
}

export const defaults: Record<string, GunSpec> = {
  pistol: { capacity: 12, interval: 0.15, reloadTime: 1.25, damage: 1, pellets: 1, spread: 0,
    falloffStart: 0, falloffEnd: 30, minDamageScale: 1 },
  shotgun: { capacity: 6, interval: 0.85, reloadTime: 2.4, damage: 0.62, pellets: 8, spread: 0.056,
    falloffStart: 3, falloffEnd: 13, minDamageScale: 0.18 },
  revolver: { capacity: 6, interval: 0.45, reloadTime: 2.2, damage: 2.25, pellets: 1, spread: 0.008,
    falloffStart: 8, falloffEnd: 24, minDamageScale: 0.55 },
  carbine: { capacity: 20, interval: 0.18, reloadTime: 1.9, damage: 1.5, pellets: 1, spread: 0.003,
    falloffStart: 16, falloffEnd: 36, minDamageScale: 0.75 },
}

export function gunSpec(id: string, spec: Partial<GunSpec>): GunSpec {
  const out = { ...(defaults[id] ?? defaults.pistol) }
  for (const key of Object.keys(out) as (keyof GunSpec)[]) {
    const value = spec[key]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) out[key] = value
  }
  out.capacity = Math.max(1, Math.floor(out.capacity))
  out.pellets = Math.max(1, Math.min(32, Math.floor(out.pellets)))
  out.reloadTime = Math.max(0.01, out.reloadTime)
  out.interval = Math.max(0.15, out.interval)
  return out
}

export const SWAP_TIME = 0.45

/** Only the host spends rounds or fills the live magazine. Move a magazine
 * into storage at the instant it leaves the hand, never on a key press. */
export function createLoadout(weapon: WeaponState) {
  const magazines = new Map<string, number>()
  const pistol = { ...defaults.pistol, capacity: weapon.capacity, reloadTime: weapon.reloadTime }
  let active = 'pistol', spec = pistol
  let pending: { id: string; spec: GunSpec } | undefined
  let remaining = 0, cooldown = weapon.cooldown

  function equip(id: string, next: GunSpec) {
    magazines.set(active, weapon.ammo)
    active = id
    spec = next
    weapon.capacity = spec.capacity
    weapon.reloadTime = spec.reloadTime
    weapon.ammo = Math.min(weapon.capacity, magazines.get(active) ?? weapon.capacity)
  }

  return {
    get active() { return active },
    get spec() { return spec },
    get switching() { return remaining > 0 },
    get lower() {
      const t = 1 - Math.abs(2 * remaining / SWAP_TIME - 1)
      return t * t * (3 - 2 * t)
    },
    select(id: string, next: GunSpec) {
      if (remaining || weapon.reloadRemaining || id === active) return false
      pending = { id, spec: id === 'pistol' ? pistol : next }
      remaining = SWAP_TIME
      cooldown = weapon.cooldown
      weapon.cooldown = Math.max(cooldown, remaining)
      return true
    },
    shot() {
      cooldown = weapon.cooldown = Math.max(weapon.cooldown, spec.interval)
    },
    update(dt: number) {
      cooldown = Math.max(0, cooldown - dt)
      if (cooldown < 1e-9) cooldown = 0
      if (!remaining) return false
      // R or a tap during the draw belongs to whichever gun is in hand.
      // Reverse the descent smoothly if the old gun started reloading.
      if (pending && weapon.reloadRemaining) {
        pending = undefined
        remaining = SWAP_TIME - remaining
      }
      remaining = Math.max(0, remaining - dt)
      if (remaining < 1e-9) remaining = 0
      weapon.cooldown = Math.max(cooldown, remaining)
      if (!pending || remaining > SWAP_TIME / 2) return false
      equip(pending.id, pending.spec)
      pending = undefined
      return true
    },
    restore() {
      if (active !== 'pistol') {
        weapon.reloadRemaining = 0
        equip('pistol', pistol)
        cooldown = 0
      }
      if (remaining || !cooldown) weapon.cooldown = cooldown
      remaining = 0
      pending = undefined
    },
  }
}

export function damageAt(spec: GunSpec, distance: number) {
  const t = Math.max(0, Math.min(1, (distance - spec.falloffStart) / Math.max(0.001, spec.falloffEnd - spec.falloffStart)))
  return spec.damage * (1 - t * (1 - spec.minDamageScale))
}

/** Rotate a sunflower disk per trigger pull. The centre pellet and each
 * single bullet drive the existing hit, dust, blood and audio passes. */
export function offset(spec: GunSpec, index: number, phase: number) {
  const angle = phase + index * 2.399963229728653
  const radius = Math.tan(spec.spread) * (spec.pellets === 1 ? Math.sqrt(phase / (2 * Math.PI)) : Math.sqrt(index / spec.pellets))
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}
