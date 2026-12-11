// The Signal Quest (plan Step 35): plain rules, tested. Hold the Line's hidden story objective. The battalion's
// wireless set was smashed in the shelling and its four parts lie scattered: one in the HQ dugout, one along the
// support line, one down the cellar of the ruined farm, and one on a dead officer out on the wire. Which part is
// where, and exactly where in each place, changes every game. Nothing on the HUD points at them: the men in the
// trench mention them now and then, and a part glints when you are close. Bring all four to the field telephone;
// the operator gets the set going and calls the guns, and you hold out one more round. Then the guns answer: a
// barrage sweeps no-man's-land, the fog lifts at dawn for a few seconds, and "Signal sent" goes on your record.
// The game goes on afterwards.

export type PartId = 'valve' | 'coil' | 'cell' | 'reel'
export type PlaceId = 'hq' | 'support' | 'cellar' | 'officer'

/** Tim: the parts, the places, and the timings. Metres, seconds. */
export const SIGNAL = {
  parts: {
    valve: { name: 'wireless valve' },
    coil: { name: 'tuning coil' },
    cell: { name: 'accumulator cell' },
    reel: { name: 'aerial reel' },
  } as Record<PartId, { name: string }>,
  /** Where parts can be (x, z), by place. One spot per place is used each game. The game puts each on the floor. */
  places: {
    hq: { area: 'hq', spots: [[-14.6, 45.3], [-9.6, 50.0], [-11.4, 50.1]] },
    support: { area: 'support', spots: [[-13, 40.55], [1.5, 39.45], [27, 40.55]] },
    cellar: { area: 'ruin', spots: [[-38.6, -63.4]] },
    officer: { area: 'line', spots: [[-34, -13.2], [8, -22.2], [44, -13.1]] },
  } as Record<PlaceId, { area: string; spots: [number, number][] }>,
  /** The field telephone: on the fire trench's back wall (x, z). */
  phone: [26.6, 0.93] as [number, number],
  /** A part glints within this far (m); you pick it up this close; the cellar takes a while to search. */
  glint: 7, reach: 1.4, searchCellar: 1.5,
  /** Seconds between the men's hints (in the breaks between rounds, while parts are missing). */
  hintEvery: 40,
  /** The ending: how long the barrage walks (s), how many shells, how long the fog stays lifted (s). */
  barrageSecs: 6, shells: 36, liftSecs: 10, liftIn: 2, liftOut: 3,
  /** What the men say: a hint for each place, and the operator's lines. */
  hints: {
    hq: ["The signallers had their wireless down in HQ before it got knocked about. Bits of it'll still be down there.", 'Somebody ought to have a look round the HQ dugout. The wireless was kept down there.'],
    support: ["Saw a signaller drop something back in the support line when the shells came over.", "There's wireless kit lying about in the support trench, I'd bet on it."],
    cellar: ['That old farm out there has a cellar. Saw a runner duck into it with a box under his arm.', "If I wanted to hide something from the shells, I'd use the farm's cellar."],
    officer: ["The lieutenant went out on the wire with the wireless pouch. He never came back.", "There's an officer hung up on the wire out there. He was carrying something for the signallers."],
  } as Record<PlaceId, string[]>,
  lines: {
    found: 'That\'s part of the wireless! Get it to the field telephone.',
    phone: 'Operator: Good work. Give me a round to get her going and raise the guns. Hold them off!',
    calling: 'Operator: Brigade, Brigade, this is the line. Request fire on the wire, all batteries...',
    answer: 'Operator: The guns are answering! Heads down!',
  },
}

export const PART_IDS = Object.keys(SIGNAL.parts) as PartId[]
export const PLACE_IDS = Object.keys(SIGNAL.places) as PlaceId[]

export interface Placed { part: PartId; place: PlaceId; x: number; z: number; taken: boolean }

/** This game's placement: the four parts shuffled over the four places, each at one of its place's spots. */
export function placeParts(rnd: () => number): Placed[] {
  const parts = [...PART_IDS]
  for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [parts[i], parts[j]] = [parts[j], parts[i]] }
  return PLACE_IDS.map((place, i) => {
    const spots = SIGNAL.places[place].spots
    const [x, z] = spots[Math.min(spots.length - 1, Math.floor(rnd() * spots.length))]
    return { part: parts[i], place, x, z, taken: false }
  })
}

export type SignalPhase = 'hunting' | 'calling' | 'answered'

/** The quest's state: parts found, then the call, then done. */
export class SignalState {
  parts: Placed[]
  phase: SignalPhase = 'hunting'
  /** The round you must finish while the operator calls (set when the parts are handed over). */
  holdRound = 0
  constructor(rnd: () => number) { this.parts = placeParts(rnd) }

  get carried(): number { return this.parts.filter((p) => p.taken).length }
  get missing(): Placed[] { return this.parts.filter((p) => !p.taken) }

  /** Pick up a part. False if it was already taken. */
  take(part: PartId): boolean {
    const p = this.parts.find((q) => q.part === part)
    if (!p || p.taken) return false
    p.taken = true
    return true
  }

  /** Hand the parts over at the telephone during round `round` (in the break before it, or in it):
   *  'short' without all four; 'calling': now hold out to the end of round + 1. */
  deliver(round: number): 'short' | 'calling' | 'already' {
    if (this.phase !== 'hunting') return 'already'
    if (this.carried < PART_IDS.length) return 'short'
    this.phase = 'calling'
    this.holdRound = round + 1
    return 'calling'
  }

  /** A round was held: true if that's the one the guns were waiting for. */
  roundHeld(n: number): boolean {
    if (this.phase !== 'calling' || n < this.holdRound) return false
    this.phase = 'answered'
    return true
  }

  /** A hint for one missing part (`roll` 0..1 picks which, and which line), or null when nothing's missing. */
  hint(roll: number, roll2: number): string | null {
    const m = this.missing
    if (!m.length || this.phase !== 'hunting') return null
    const lines = SIGNAL.hints[m[Math.min(m.length - 1, Math.floor(roll * m.length))].place]
    return lines[Math.min(lines.length - 1, Math.floor(roll2 * lines.length))]
  }
}

/** The fog lifting at dawn after the answer, 0..1, `t` seconds after the barrage ends. */
export function dawnLift(t: number): number {
  const S = SIGNAL
  if (t < 0) return 0
  if (t < S.liftIn) return t / S.liftIn
  if (t < S.liftIn + S.liftSecs) return 1
  const o = t - S.liftIn - S.liftSecs
  return o < S.liftOut ? 1 - o / S.liftOut : 0
}
