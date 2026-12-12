// Genre C16 (pure): the Broker's Market Stall. Trade 3 of one supply for 1 of another; every third day a trader
// visits and the rate is 2 for 1. Plain code (plan rule R6).
import type { Supply } from './colony.ts'

/** Tim: the stall's rate (give this many for one), the trader's better rate, and how often the trader comes. */
export const MARKET = { give: 3, traderGive: 2, traderEveryDays: 3 }

export const traderToday = (day: number): boolean => day % MARKET.traderEveryDays === 0

/** Trade at the stall: `give` of one supply for 1 of `get`. Returns false (and changes nothing) if you can't. */
export function trade(stock: Record<Supply, number>, give: Supply, get: Supply, day: number): boolean {
  const n = traderToday(day) ? MARKET.traderGive : MARKET.give
  if (give === get || stock[give] < n) return false
  stock[give] = Math.round((stock[give] - n) * 100) / 100
  stock[get] = Math.round((stock[get] + 1) * 100) / 100
  return true
}
