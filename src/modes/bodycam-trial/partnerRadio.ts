// Front contacts, kills and reloads already belong to the trial's spotter.
const calls = {
  corner: { rest: 9, lines: ['Checking {dir}.', 'Opening on the {dir}.', 'Door, {dir} side.'] },
  waiting: { rest: 14, lines: ['Holding here. Come up on me.', 'Waiting on you.', 'You good back there?'] },
  moving: { rest: 24, lines: ['Moving up.', 'Stay on my light.', 'Keep close.'] },
  contact: { rest: 6, lines: ['Movement, {dir}!', 'Got one, {dir}!', 'Contact, {dir}!'] },
  behind: { rest: 6, lines: ['Behind you!', 'Check your six!', 'Six o’clock, turn around!'] },
  grabbed: { rest: 6, lines: ['It’s got me! Shoot it!', 'Get it off me!', 'Help! It’s on me!'] },
  freed: { rest: 6, lines: ['Thanks. I’m good.', 'I’m okay. I’m okay.', 'Owe you one.'] },
}

type Cue = keyof typeof calls
type Side = 'left' | 'right'
export interface Transmission { text: string; duration: number; kind: Cue; live: true }

/** Positive yaw turns left. Report the player's side, even coming back up the hall. */
export function sideWord(yaw: number, dx: number, dz: number): Side {
  return dx * Math.cos(yaw) - dz * Math.sin(yaw) < 0 ? 'left' : 'right'
}

export class PartnerRadio {
  private last = -Infinity
  private said = new Map<Cue, { at: number; index: number }>()

  // Only current observations go out. A queued warning could point the wrong
  // way after a turn. Rear contacts and cries for help cut through routine chatter.
  say(kind: Cue, now: number, side?: Side): Transmission | undefined {
    const { lines, rest } = calls[kind]
    const previous = this.said.get(kind)
    if (previous && now - previous.at < rest) return
    if (kind !== 'behind' && kind !== 'grabbed' && now - this.last < (kind === 'contact' ? 0.9 : 2.4)) return
    const index = ((previous?.index ?? -1) + 1) % lines.length
    this.said.set(kind, { at: now, index })
    this.last = now
    const text = lines[index].replace('{dir}', side ?? '')
    return { kind, text, live: true, duration: Math.max(1.5, 1.1 + text.length / 15) }
  }
}
