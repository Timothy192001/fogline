// Pay (plan Step 19): Hold the Line's points. You earn Pay for hits and kills (your own, not the squad's) and
// for rebuilding barricades; you spend it on gates, guns, the crate, tonics... Every purchase goes through
// `spend`, which refuses what you can't afford. Plain code (no three, no page): tested in economy.test.ts.
import type { EventBus } from './events.ts'

export { PAY, EXPLOSIVE, killPay } from './rules/pay.ts'
import { PAY, killPay } from './rules/pay.ts'

export class Wallet {
  pay: number
  /** All Pay earned this game (the game-over card and wave report). */
  earned = 0
  spent = 0
  /** Told of every change: amount (+ earned, - spent), the new total, and why. */
  onChange: ((amount: number, total: number, why: string) => void) | null = null
  constructor(start = PAY.start) { this.pay = start }

  /** Double Pay (a drop, Step 31): what you earn is multiplied by this (not the drops' own Pay). */
  bonus = 1

  earn(n: number, why: string): void {
    if (!(n > 0)) return
    n = Math.floor(n * (why.startsWith('drop') ? 1 : this.bonus))
    this.pay += n
    this.earned += n
    this.onChange?.(n, this.pay, why)
  }

  canAfford(cost: number): boolean { return cost <= this.pay }

  /** Pay `cost` if you can; false (and nothing taken) if you can't. */
  spend(cost: number, why: string): boolean {
    cost = Math.max(0, Math.floor(cost))
    if (cost > this.pay) return false
    this.pay -= cost
    this.spent += cost
    if (cost > 0) this.onChange?.(-cost, this.pay, why)
    return true
  }

  reset(start = PAY.start): void { this.pay = start; this.earned = 0; this.spent = 0 }
}

/** Earn from the event bus: the player's hits and kills. Returns a function that stops listening. */
export function wirePay(bus: EventBus, w: Wallet, on: () => boolean = () => true): () => void {
  let paidThisShot = false
  const offs = [
    bus.on('shotFired', () => { paidThisShot = false }),
    bus.on('zombieHit', (e) => {
      if (!on() || e.by !== 'player' || e.result !== 'hit') return
      if (e.weapon !== 'melee' && paidThisShot) return
      paidThisShot = true
      w.earn(PAY.hit, 'hit')
    }),
    bus.on('zombieKilled', (e) => {
      if (!on() || e.by !== 'player') return
      w.earn(killPay(e), e.weapon === 'melee' ? 'melee kill' : e.head ? 'head shot' : 'kill')
    }),
  ]
  return () => offs.forEach((f) => f())
}
