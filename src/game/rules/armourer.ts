// The Armourer's Bench (plan Step 30): plain rules, tested. In the HQ dugout, working only with power. Hand
// over the gun in your hands with the Pay; after a few seconds' work take it back, upgraded: about twice the
// damage, a bigger magazine, more spare, a new name and a deeper report. Once per gun; kept until it leaves
// your hands for good (swapped out at a rack or the crate, or Pack Mule's third gun dropped).

import type { GunDef, GunId } from './guns.ts'
import { DUGOUT } from './dugout.ts'

export interface UpgradeLine { name: string; damage: number; mag: number; spare: number; interval?: number; reload?: number; pitch: number }

/** Tim: the price, the timings, where the bench stands, and each gun's upgrade. */
export const ARMOURER = {
  cost: 5000,
  /** Seconds of work, then seconds you have to take it back before it's gone (handed on to someone who will). */
  work: 4, take: 15,
  at: { x: DUGOUT.slots.bench[0], z: DUGOUT.slots.bench[1] },
  lines: {
    rifle: { name: "Kingsman's Rifle", damage: 2, mag: 15, spare: 90, interval: 0.85, pitch: 0.86 },
    pistol: { name: 'Widow Maker', damage: 2.2, mag: 8, spare: 64, reload: 1.8, pitch: 0.84 },
    shotgun: { name: 'The Gravedigger', damage: 2, mag: 8, spare: 48, pitch: 0.82 },
    semi: { name: 'Sergeant Major', damage: 2.1, mag: 12, spare: 96, reload: 1.2, pitch: 0.85 },
    smg: { name: 'The Street Sweeper', damage: 1.9, mag: 50, spare: 300, pitch: 0.86 },
    scoped: { name: 'Long Silence', damage: 2, mag: 8, spare: 48, interval: 1.0, pitch: 0.84 },
    flamer: { name: 'Dragon\'s Breath', damage: 2, mag: 160, spare: 160, pitch: 0.9 },
    coil: { name: 'Thunderhead', damage: 2, mag: 18, spare: 54, interval: 0.55, pitch: 0.9 }, // more jumps, bigger arcs: COIL.upgraded
    mg: { name: 'Hellfire Lewis', damage: 1.9, mag: 97, spare: 291, pitch: 0.85 },
  } as Record<GunId, UpgradeLine>,
}

/** The upgraded gun, made from its base (a new object: the base is never changed). */
export function upgrade(base: GunDef): GunDef {
  const L = ARMOURER.lines[base.id]
  const d = base.damage
  return {
    ...base,
    name: L.name,
    mag: L.mag,
    spare: L.spare,
    interval: L.interval ?? base.interval,
    reload: L.reload ?? base.reload,
    damage: { head: d.head, torso: Math.round(d.torso * L.damage), limb: Math.round(d.limb * L.damage) },
    upgraded: true,
    pitch: L.pitch,
  }
}

export type BenchPhase = 'idle' | 'working' | 'ready'
export type BenchResult = 'working' | 'nopower' | 'poor' | 'done' | 'busy' | 'alone'

export class BenchState {
  phase: BenchPhase = 'idle'
  t = 0
  gun: GunId | null = null

  /** Hand over `gun` (already upgraded: refused; nor your only gun, `carried` being how many you have). */
  put(gun: GunId, upgraded: boolean, spend: (cost: number) => boolean, powered: boolean, carried = 2): BenchResult {
    if (this.phase !== 'idle') return 'busy'
    if (!powered) return 'nopower'
    if (upgraded) return 'done'
    if (carried < 2) return 'alone'
    if (!spend(ARMOURER.cost)) return 'poor'
    this.phase = 'working'
    this.t = 0
    this.gun = gun
    return 'working'
  }

  /** Take it back when it's ready (null otherwise). */
  take(): GunId | null {
    if (this.phase !== 'ready' || !this.gun) return null
    const g = this.gun
    this.phase = 'idle'; this.gun = null; this.t = 0
    return g
  }

  /** Returns 'ready' the moment the work is done, 'expired' if it went untaken (then it's gone). */
  update(dt: number): 'ready' | 'expired' | null {
    if (this.phase === 'idle') return null
    this.t += dt
    if (this.phase === 'working' && this.t >= ARMOURER.work) { this.phase = 'ready'; this.t = 0; return 'ready' }
    if (this.phase === 'ready' && this.t >= ARMOURER.take) { this.phase = 'idle'; this.t = 0; this.gun = null; return 'expired' }
    return null
  }
}
