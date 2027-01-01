import { SHUTTER } from './rollingShutter.ts'

// "Jello". A knock leaves the camera buzzing on its clip faster than the sensor
// can read one picture, so each row is caught at a different point of the buzz
// and straight edges come out as ripples. rollingShutter.ts leans the picture
// on a steady turn and averages this out. Seconds, and fractions of the picture
// height. No three import, so node can test it. Read each frame, so it tunes live.
export const JELLO = {
  // Two rates that share no beat. Ripples down the picture = rate × readout.
  across: 88,
  along: 61, // rows bunching and spreading
  ring: 0.055, // seconds to die away, to 1/e
  shot: 0.0075,
  blow: 0.011, // a zombie's hand landing on the vest
  ground: 0.014, // the wearer landing on the floor
  rise: 0.4, // how much of a knock goes along instead of across
  most: 0.016, // however many land together
  still: 0.0004, // under half a pixel at 1080 lines. Not worth drawing.
}

/** A damped swing as the two halves of a phasor. Swings at one rate add up to
 * another at the same rate, so any number of knocks fit in here. */
export interface Swing { now: number; next: number }
export interface Buzz { across: Swing; along: Swing }

const quiet = (): Swing => ({ now: 0, next: 0 })
export const makeBuzz = (): Buzz => ({ across: quiet(), along: quiet() })

const size = (s: Swing) => Math.hypot(s.now, s.next)

function add(s: Swing, amount: number, phase: number) {
  s.now += amount * Math.sin(phase)
  s.next += amount * Math.cos(phase)
  const over = size(s) / JELLO.most
  if (over > 1) {
    s.now /= over
    s.next /= over
  }
}

/** `phase` keeps two knocks in a row from drawing the same ripple. */
export function knock(buzz: Buzz, amount: number, phase: number) {
  add(buzz.across, amount, phase)
  add(buzz.along, amount * JELLO.rise, 1.7 * phase + 0.9)
}

function swing(s: Swing, rate: number, dt: number) {
  const a = 2 * Math.PI * rate * dt, left = Math.exp(-dt / JELLO.ring)
  const { now, next } = s
  s.now = left * (now * Math.cos(a) + next * Math.sin(a))
  s.next = left * (next * Math.cos(a) - now * Math.sin(a))
}

export function advanceBuzz(buzz: Buzz, dt: number) {
  if (dt <= 0) return
  swing(buzz.across, JELLO.across, dt)
  swing(buzz.along, JELLO.along, dt)
}

export const visible = ({ across, along }: Buzz) => Math.max(size(across), size(along)) > JELLO.still

/** How far one row is thrown, for `v` from 0 at the bottom to 1 at the top. The
 * top is read first. The middle row stays put, so the point of aim does too.
 * Match `thrown` in modules/jello.ts. */
export function rowThrow(s: Swing, rate: number, v: number): number {
  const a = 2 * Math.PI * rate * SHUTTER.readout * (0.5 - v)
  return s.now * (Math.cos(a) - 1) + s.next * Math.sin(a)
}
