// Genre plan Step B3: Omens, the Director's cards. Each night (or round set) the Director deals one or two cards
// that change the rules for that night; modes read the combined effect as plain multipliers. Original names.
// Plain code: no three, no page (plan rule R6).
import { seeded } from './director.ts'

export interface OmenEffect {
  sightMul?: number; fogMul?: number; zombieSpeedMul?: number
  /** Extra special timers going off per minute. */
  specialsPerMinAdd?: number
  infectionMul?: number; jamMul?: number; mobTimerMul?: number; payMul?: number
  /** Endure: tonight is a Red Night. Holdfast: swarm size x swarmMul. */
  redNight?: boolean; swarmMul?: number
  nightHoursAdd?: number; noiseRadiusMul?: number; wet?: boolean
  tiredRateMul?: number; fireValueMul?: number; lootMul?: number; dropsMul?: number
  howlerShareMul?: number; gasbagShareMul?: number; bruteShareMul?: number
  /** Seconds of RELAX, then a mob of the biggest size (Director.calmBefore). */
  calmBeforeSec?: number
}

export interface Omen { id: string; name: string; text: string; weight: number; minNight: number; effect: OmenEffect }

/** Tim: the cards (name, the line on the card, how often, from which night) and how many are dealt. */
export const OMEN_CARDS: Omen[] = [
  { id: 'thickfog', name: 'Thick Fog', text: 'You will not see them until they are close.', weight: 10, minNight: 1, effect: { sightMul: 0.65, fogMul: 1.4 } },
  { id: 'hungry', name: 'Hungry Dead', text: 'They are quicker tonight.', weight: 8, minNight: 2, effect: { zombieSpeedMul: 1.1 } },
  { id: 'graves', name: 'Restless Graves', text: 'The strange ones stir more often.', weight: 7, minNight: 3, effect: { specialsPerMinAdd: 1 } },
  { id: 'rotwind', name: 'Rot Wind', text: 'Every scratch festers.', weight: 6, minNight: 3, effect: { infectionMul: 1.5 } },
  { id: 'badpowder', name: 'Bad Powder', text: 'Damp cartridges. Guns jam twice as often.', weight: 7, minNight: 2, effect: { jamMul: 2 } },
  { id: 'quiet', name: 'Quiet Night', text: 'Fewer of them come, and fewer pay.', weight: 9, minNight: 1, effect: { mobTimerMul: 1.4, payMul: 0.85 } },
  { id: 'bloodmoon', name: 'Blood Moon', text: 'The moon is red. Everything comes.', weight: 3, minNight: 7, effect: { redNight: true, swarmMul: 1.2 } },
  { id: 'longdark', name: 'Long Dark', text: 'Dawn is two hours late.', weight: 5, minNight: 4, effect: { nightHoursAdd: 2 } },
  { id: 'rain', name: 'Heavy Rain', text: 'The rain drowns your noise, and soaks you.', weight: 8, minNight: 1, effect: { noiseRadiusMul: 0.75, wet: true } },
  { id: 'coldsnap', name: 'Cold Snap', text: 'You tire fast. A fire is worth twice as much.', weight: 6, minNight: 3, effect: { tiredRateMul: 1.3, fireValueMul: 2 } },
  { id: 'scattered', name: 'Scattered Supplies', text: 'Someone got here first.', weight: 6, minNight: 2, effect: { lootMul: 0.7 } },
  { id: 'generous', name: 'Generous Dead', text: 'The dead carry more than usual.', weight: 7, minNight: 1, effect: { dropsMul: 1.5 } },
  { id: 'howling', name: 'Howling', text: 'Something screams out in the dark. Then another.', weight: 6, minNight: 2, effect: { howlerShareMul: 2 } },
  { id: 'gasfront', name: 'Gas Front', text: 'The bloated ones drift in on the wind.', weight: 5, minNight: 3, effect: { gasbagShareMul: 2 } },
  { id: 'armoured', name: 'Armoured Dead', text: 'More of the big ones.', weight: 5, minNight: 5, effect: { bruteShareMul: 1.15 } },
  { id: 'calm', name: 'Calm Before', text: 'Two quiet minutes. Then all of them.', weight: 4, minNight: 4, effect: { calmBeforeSec: 120 } },
]

export const OMENS = { perNight: 1, perNightFrom: { night: 5, count: 2 }, maxStack: 3 }

/** Deal tonight's cards: none already in play, none twice, each from its minNight, at most maxStack in play. */
export function drawOmens(night: number, seed: number, already: readonly string[] = [], cards = OMEN_CARDS): Omen[] {
  const want = Math.min(night >= OMENS.perNightFrom.night ? OMENS.perNightFrom.count : OMENS.perNight, Math.max(0, OMENS.maxStack - already.length))
  const rnd = seeded(seed * 7919 + night * 104729)
  const pool = cards.filter((c) => c.minNight <= night && !already.includes(c.id))
  const out: Omen[] = []
  while (out.length < want && pool.length) {
    const total = pool.reduce((n, c) => n + c.weight, 0)
    let r = rnd() * total, i = 0
    for (; i < pool.length - 1; i++) { if (r < pool[i].weight) break; r -= pool[i].weight }
    out.push(pool.splice(i, 1)[0])
  }
  return out
}

const MULS = ['sightMul', 'fogMul', 'zombieSpeedMul', 'infectionMul', 'jamMul', 'mobTimerMul', 'payMul', 'swarmMul', 'noiseRadiusMul', 'tiredRateMul', 'fireValueMul', 'lootMul', 'dropsMul', 'howlerShareMul', 'gasbagShareMul', 'bruteShareMul'] as const
const ADDS = ['specialsPerMinAdd', 'nightHoursAdd', 'calmBeforeSec'] as const

export type FullEffect = Required<Pick<OmenEffect, typeof MULS[number] | typeof ADDS[number]>> & { redNight: boolean; wet: boolean }

/** Combine the cards in play: multipliers multiply, additions add, flags or. Nothing in play = all 1 / 0 / false. */
export function combine(omens: readonly Omen[]): FullEffect {
  const e = { redNight: false, wet: false } as FullEffect
  for (const k of MULS) e[k] = 1
  for (const k of ADDS) e[k] = 0
  for (const o of omens) {
    for (const k of MULS) if (o.effect[k] !== undefined) e[k] *= o.effect[k]!
    for (const k of ADDS) if (o.effect[k] !== undefined) e[k] += o.effect[k]!
    if (o.effect.redNight) e.redNight = true
    if (o.effect.wet) e.wet = true
  }
  return e
}
