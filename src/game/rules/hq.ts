// Orders from HQ (plan Step 84): plain rules, tested. Each day 1-3 orders come down the field telephone. They're
// optional: take the ones you want on the day screen's Orders tab. Taken orders show on the objective line at night
// and are judged at dawn: done, and HQ sends the reward (supplies, a new man, a rare gun, a medal); not done, and the
// section's nerve takes a knock. Never the campaign.

export type HqOrder = 'patrol' | 'dispatch' | 'wire' | 'nest' | 'nomen'
export type HqReward = 'supplies' | 'soldier' | 'weapon' | 'medal'
export const HQ_ORDERS: HqOrder[] = ['patrol', 'dispatch', 'wire', 'nest', 'nomen']

export interface Order { id: HqOrder; reward: HqReward; taken: boolean; spot: number }

/** What happened in the night, for judging. */
export interface NightRecord { patrol: boolean; dispatchHome: boolean; nestsBlown: number; menLost: number; wireAtDawn: number }

/** Tim: the orders, what they say, their rewards. */
export const HQ = {
  /** Orders a day: at least, at most. */
  count: [1, 3] as [number, number],
  text: {
    patrol: { title: 'Bring in the lost patrol', line: 'A patrol went out last night and did not come back. Their lamp was seen out past the wire. Find them and get them moving home.' },
    dispatch: { title: 'Recover the dispatch case', line: "The observer's dispatch case is still in the crashed plane. Search the wreck and bring the case back into the line." },
    wire: { title: 'Wire the front by dawn', line: 'Put a wire belt out in front of the line and have it standing at dawn (more than half whole).' },
    nest: { title: 'Blow a nest', line: 'Brigade wants one of those mounds gone. Plant a charge on a nest tonight and see it go up.' },
    nomen: { title: 'Lose no men tonight', line: 'Hold the line without losing a man of the section.' },
  } as Record<HqOrder, { title: string; line: string }>,
  /** Short names for the objective line. */
  short: { patrol: 'Find the lost patrol', dispatch: 'Dispatch case from the plane', wire: 'Wire belt standing at dawn', nest: 'Blow a nest', nomen: 'Lose no men' } as Record<HqOrder, string>,
  rewards: {
    supplies: { name: 'Supplies', gives: { ammo: 250, food: 10, medicine: 3, materials: 6 } },
    soldier: { name: 'A new man for the section' },
    weapon: { name: 'A rare gun, left at the dump' },
    medal: { name: 'A medal (lifts the whole section)', nerve: 15 },
  },
  /** Nerve lost for an order taken and not done. */
  failNerve: 10,
  /** Where a lost patrol can be lying (x, z): out between the wire and the farm. */
  patrolSpots: [[-52, -36], [42, -30], [-18, -66], [72, -40]] as [number, number][],
  /** How near you must get to the patrol to get them moving (m). */
  patrolReach: 2.2,
  /** The guns HQ may send. */
  guns: ['scoped', 'mg', 'smg'],
}

/** Today's orders. `ctx`: which orders make sense (nests left, a dead man's place to fill). */
export function offerOrders(night: number, rnd: () => number, ctx: { nests: number; canReinforce: boolean }): Order[] {
  const pool = HQ_ORDERS.filter((o) => o !== 'nest' || ctx.nests > 0)
  const n = Math.min(pool.length, HQ.count[0] + Math.floor(rnd() * (HQ.count[1] - HQ.count[0] + 1)))
  const rewards: HqReward[] = ['supplies', 'weapon', 'medal', ...(ctx.canReinforce ? ['soldier' as HqReward] : [])]
  const out: Order[] = []
  while (out.length < n) {
    const id = pool[Math.floor(rnd() * pool.length)]
    if (out.some((o) => o.id === id)) continue
    // a lost patrol is worth a man when there's a place for one; otherwise the usual
    const reward = id === 'patrol' && ctx.canReinforce ? 'soldier' : rewards[Math.floor(rnd() * rewards.length)]
    out.push({ id, reward, taken: false, spot: (Math.floor(rnd() * HQ.patrolSpots.length) + night) % HQ.patrolSpots.length })
  }
  return out
}

/** Was it done? */
export function judge(o: HqOrder, r: NightRecord): boolean {
  switch (o) {
    case 'patrol': return r.patrol
    case 'dispatch': return r.dispatchHome
    case 'wire': return r.wireAtDawn > 50
    case 'nest': return r.nestsBlown > 0
    case 'nomen': return r.menLost === 0
  }
}

/** How an order stands in the night: done already, failed already, or still open. */
export type OrderState = 'done' | 'failed' | ''

/** The HUD objective line for tonight's taken orders (null if none). */
export function objectiveLine(orders: Order[], state: (o: HqOrder) => OrderState): string | null {
  const t = orders.filter((o) => o.taken)
  if (!t.length) return null
  return 'HQ: ' + t.map((o) => { const s = state(o.id); return `${HQ.short[o.id]}${s === 'done' ? ' ✓' : s === 'failed' ? ' ✗' : ''}` }).join(' · ')
}

/** Tonight, so far: patrol, dispatch and nest are done once done; no men lost has failed at the first death; the wire
 *  counts at dawn only (open till then, failed if it's down to half or less now). */
export function stateNow(o: HqOrder, r: NightRecord): OrderState {
  switch (o) {
    case 'nomen': return r.menLost > 0 ? 'failed' : ''
    case 'wire': return r.wireAtDawn > 50 ? '' : 'failed'
    default: return judge(o, r) ? 'done' : ''
  }
}

export function loadOrders(raw: unknown): Order[] {
  if (!Array.isArray(raw)) return []
  const out: Order[] = []
  for (const r of raw) {
    const o = r as Partial<Order>
    if (!HQ_ORDERS.includes(o?.id as HqOrder) || out.some((q) => q.id === o.id)) continue
    const reward = (['supplies', 'soldier', 'weapon', 'medal'] as HqReward[]).includes(o.reward as HqReward) ? o.reward as HqReward : 'supplies'
    const spot = typeof o.spot === 'number' && o.spot >= 0 && o.spot < HQ.patrolSpots.length ? Math.floor(o.spot) : 0
    out.push({ id: o.id as HqOrder, reward, taken: !!o.taken, spot })
    if (out.length >= HQ.count[1]) break
  }
  return out
}
