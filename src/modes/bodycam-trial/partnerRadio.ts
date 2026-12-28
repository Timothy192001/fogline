// Bodycam Trial (pillar 8): the co-op partner's radio. Pure and deterministic:
// no three, no DOM. The module turns accepted callouts into `bodycam:radio`
// window events, which the subtitle HUD shows as plain ">> " lines.
//
// Every line is original. They are short, clipped, half-whispered tactical
// chatter in the register of a bodycam recording, never narration.

export type CalloutKind =
  | 'start' | 'moving' | 'door' | 'corner' | 'clear' | 'waiting' | 'regroup' | 'rejoin'
  | 'contact' | 'contactBehind' | 'sprinter' | 'close' | 'firing' | 'partnerKill'
  | 'playerKill' | 'playerReload' | 'partnerReload' | 'allClear' | 'stray' | 'ack' | 'quiet'

/** {dir} is replaced with a direction word: "front", "left", "right", "behind". */
export const CALLOUTS: Record<CalloutKind, readonly string[]> = {
  start: ['On you. I\'ll take point.', 'Radio\'s good. I\'ll lead, stay on my light.', 'I\'ve got point. Keep it slow.'],
  moving: ['Moving up.', 'Stay on my light.', 'Pushing up. Slow.', 'Keep close. It\'s dark as hell in here.', 'Watch your footing.'],
  door: ['Door, {dir} side.', 'Opening on the {dir}.', 'Got a doorway, {dir}.'],
  corner: ['Checking the corner.', 'Hold up. Checking {dir}.', 'Corner, {dir}. Give me a sec.'],
  clear: ['{dir} side clear.', 'Clear.', 'Nothing in there.', 'Room\'s clear.'],
  waiting: ['Waiting on you.', 'Holding here. Come up on me.', 'You good back there?', 'I\'m not moving till you\'re with me.'],
  regroup: ['Lost you. Coming back.', 'Where\'d you go? Coming to you.', 'Don\'t split up on me.'],
  rejoin: ['Got you. Right behind you.', 'With you.', 'There you are.'],
  contact: ['Contact, {dir}!', 'Movement, {dir}!', 'One in the dark, {dir}!', 'Got one, {dir}!'],
  contactBehind: ['Behind you!', 'Check your six!', 'Six o\'clock, turn around!'],
  sprinter: ['He\'s running!', 'Runner! Runner!', 'Here he comes!'],
  close: ['Too close, backing up!', 'He\'s on me!', 'Get him off me!'],
  firing: ['Shots out!', 'Engaging!', 'Firing!'],
  partnerKill: ['He\'s down.', 'Got him.', 'That one\'s done.'],
  playerKill: ['Good hit.', 'Nice. He\'s down.', 'Good shot.', 'He\'s not getting up.'],
  playerReload: ['Reloading? I\'ve got you.', 'Covering. Go.', 'Change it, I\'ve got the front.'],
  partnerReload: ['Changing mags.', 'Reloading!', 'Mag out, cover me.'],
  allClear: ['Okay. We\'re clear.', 'Clear. Let\'s keep moving.', 'Alright. Breathe. Keep moving.'],
  stray: ['What are you shooting at?', 'Easy. Watch your fire.', 'Save your rounds.'],
  ack: ['Roger that.', 'Copy.', 'Yeah. Copy that.'],
  quiet: ['Smells like something died in here.', 'Hate this place.', 'Stay sharp. They\'re in here somewhere.', 'Hear that? ... Nothing. Keep going.'],
}

/** Higher wins. A higher priority line can cut ahead of a queued lower one. */
export const PRIORITY: Record<CalloutKind, number> = {
  contactBehind: 9, close: 9, sprinter: 8, contact: 8, firing: 6, partnerKill: 6, playerKill: 5,
  playerReload: 5, partnerReload: 5, regroup: 4, door: 3, corner: 3, clear: 3, allClear: 4, waiting: 3,
  rejoin: 3, start: 7, stray: 2, ack: 2, moving: 1, quiet: 0,
}

/** Seconds before the same kind may be said again. */
export const COOLDOWN: Record<CalloutKind, number> = {
  start: 1e9, moving: 24, door: 9, corner: 9, clear: 6, waiting: 14, regroup: 12, rejoin: 10,
  contact: 6, contactBehind: 5, sprinter: 5, close: 4, firing: 4, partnerKill: 3, playerKill: 6,
  playerReload: 12, partnerReload: 10, allClear: 10, stray: 30, ack: 8, quiet: 40,
}

/** Minimum gap between any two transmissions, except urgent ones (>= 8). */
export const MIN_GAP = 2.4
const URGENT = 8

export type Direction = 'front' | 'left' | 'right' | 'behind'

/** Direction of a world offset relative to someone facing `yaw`.
 * Fogline convention: forward is -Z at yaw 0, positive yaw turns left. */
export function directionWord(yaw: number, dx: number, dz: number): Direction {
  const ahead = dx * -Math.sin(yaw) + dz * -Math.cos(yaw)
  const left = dx * -Math.cos(yaw) + dz * Math.sin(yaw)
  // Behind takes a wide cone: a voice in the dark says "behind" early.
  if (ahead < 0 && Math.abs(left) < -ahead * 1.2) return 'behind'
  if (Math.abs(left) <= Math.abs(ahead) * 1.0 && ahead >= 0) return 'front'
  return left > 0 ? 'left' : 'right'
}

export function fillLine(text: string, dir?: Direction): string {
  if (!text.includes('{dir}')) return text
  const word = dir ?? 'front'
  const filled = text.replace(/\{dir\}/g, word)
  return filled.charAt(0).toUpperCase() + filled.slice(1)
}

export interface RadioDirector {
  /** Simulation time of the last transmission. */
  lastAt: number
  lastKind: CalloutKind | null
  /** Last time each kind was said. */
  said: Partial<Record<CalloutKind, number>>
  /** Recently used lines per kind, so a pool cycles before it repeats. */
  used: Partial<Record<CalloutKind, number[]>>
  seed: number
}

export function createRadio(seed = 0x5eed): RadioDirector {
  return { lastAt: -1e9, lastKind: null, said: {}, used: {}, seed: seed >>> 0 || 1 }
}

function nextRandom(radio: RadioDirector): number {
  // xorshift32, deterministic per partner
  let x = radio.seed
  x ^= x << 13; x >>>= 0
  x ^= x >>> 17
  x ^= x << 5; x >>>= 0
  radio.seed = x || 1
  return (x >>> 0) / 4294967296
}

export interface Transmission {
  kind: CalloutKind
  text: string
  /** Seconds the caption should stay up. */
  duration: number
}

/** Whether `kind` may be spoken at `now`. Pure query, no state change. */
export function canSay(radio: RadioDirector, kind: CalloutKind, now: number): boolean {
  const last = radio.said[kind]
  if (last !== undefined && now - last < COOLDOWN[kind]) return false
  const urgent = PRIORITY[kind] >= URGENT
  const gap = now - radio.lastAt
  if (urgent) return gap >= 0.9
  return gap >= MIN_GAP
}

/** Pick and commit a line. Returns null when the radio should stay quiet. */
export function say(radio: RadioDirector, kind: CalloutKind, now: number, dir?: Direction): Transmission | null {
  if (!canSay(radio, kind, now)) return null
  const pool = CALLOUTS[kind]
  const used = radio.used[kind] ?? []
  const fresh = pool.map((_, i) => i).filter(i => !used.includes(i))
  const choices = fresh.length ? fresh : pool.map((_, i) => i)
  const pick = choices[Math.floor(nextRandom(radio) * choices.length) % choices.length]
  radio.used[kind] = fresh.length ? [...used, pick] : [pick]
  radio.said[kind] = now
  radio.lastAt = now
  radio.lastKind = kind
  const text = fillLine(pool[pick], dir)
  return { kind, text, duration: captionSeconds(text) }
}

/** Reading time for a short caption: about 15 characters a second, clamped. */
export function captionSeconds(text: string): number {
  return Math.max(1.5, Math.min(4.5, 1.1 + text.length / 15))
}

/** The urgent stack of requests raised in one frame: say only the most
 * important one, so a contact never queues behind small talk. */
export function pickRequest(requests: { kind: CalloutKind; dir?: Direction }[], radio: RadioDirector, now: number) {
  let best: { kind: CalloutKind; dir?: Direction } | null = null
  for (const r of requests) {
    if (!canSay(radio, r.kind, now)) continue
    if (!best || PRIORITY[r.kind] > PRIORITY[best.kind]) best = r
  }
  return best
}
