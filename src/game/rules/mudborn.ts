// The Mudborn (plan Step 55): plain rules, tested. A huge figure of mud, wire and the dead that rises from a shell
// crater on round 15 and every 10 rounds after. It stands off in no-man's-land: lobs mud bombs, lashes out with the
// wire to snare you, and turns its back to call crawlers up out of the mud. Two glowing weak spots, chest and back;
// the mud elsewhere soaks most of a hit. Killing it drops Resupply and Sharp Steel and pays 2000.
import { ROUNDS } from './rounds.ts'

/** Tim: the Mudborn's numbers. Health, metres, seconds. */
export const MUDBORN = {
  /** Its rounds: ROUNDS.boss (rules/rounds.ts). */
  first: ROUNDS.boss.first, every: ROUNDS.boss.every,
  /** Its rounds fall on big pushes: the ordinary wave that comes with it is cut to this share. */
  waveShare: 0.5,
  /** Health (x the round's health multiplier), and how much of a hit gets through: weak spots, the mud. */
  hp: 5000, weak: 2.5, body: 0.25,
  /** How tall it stands (m), its walking pace, where it stops (m out from the parapet), and nearer once hurt. */
  height: 4.6, speed: 0.75, standOff: 15, standOffHurt: 9, hurtAt: 0.5,
  /** Rising from the crater (s), and dying (sinking back into the mud, s). */
  rise: 4, sink: 5,
  /** Mud bombs: every `every` s [healthy, hurt]; in the air `flight` s; splash radius, damage at the middle;
   *  covered in mud you move at `slow` for `slowFor` s. */
  bomb: { every: [6, 3.8] as [number, number], flight: 1.5, radius: 2.6, damage: 24, slow: 0.5, slowFor: 2 },
  /** The wire lash: every `every` s, warned `warn` s ahead (arm up, the wire rattles); it snares you for `hold` s
   *  and does `damage` unless you're down behind the parapet. */
  lash: { every: 15, warn: 1.3, hold: 2.5, damage: 10 },
  /** Calling crawlers: every `every` s it turns its back (its back weak spot open) for `turn` s and raises `count`. */
  call: { every: 22, turn: 3.5, count: 3 },
  /** The men on the fire step shoot at it too: shots a second each, damage a shot, and the share that find a weak spot. */
  squad: { rate: 0.2, damage: 30, weak: 0.05 },
  /** What it pays when it dies. */
  pay: 2000,
}

/** Is round n a Mudborn round? */
export function isBossRound(n: number): boolean {
  return n >= MUDBORN.first && (n - MUDBORN.first) % MUDBORN.every === 0
}

/** Damage that gets through from a hit of `amount` on a weak spot or on the mud. */
export function bossDamage(amount: number, weak: boolean): number {
  return amount * (weak ? MUDBORN.weak : MUDBORN.body)
}

/** A mud bomb's splash damage `d` m from where it lands. */
export function splashDamage(d: number): number {
  const r = MUDBORN.bomb.radius
  return d >= r ? 0 : MUDBORN.bomb.damage * (1 - (d / r) ** 1.5)
}

/** Seconds between bombs at `frac` health left (faster once badly hurt). */
export function bombGap(frac: number): number {
  const [a, b] = MUDBORN.bomb.every
  return frac > MUDBORN.hurtAt ? a : b
}

/** The arc of a bomb thrown from a to b: position at `u` 0..1 (peak `h` m above the straight line). */
export function bombAt(u: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, h: number): [number, number, number] {
  return [ax + (bx - ax) * u, ay + (by - ay) * u + 4 * h * u * (1 - u), az + (bz - az) * u]
}

/** Does the wire lash catch the player? Only if they're out in the open or standing up on the fire step. */
export function lashCatches(inOpen: boolean, headAboveParapet: boolean): boolean {
  return inOpen || headAboveParapet
}

/** The ordinary wave that comes with the Mudborn: `share` of it, taken evenly through the list (so the mix holds). */
export function bossMakeup<K>(q: K[], share = MUDBORN.waveShare): K[] {
  const n = Math.max(1, Math.round(q.length * share))
  return Array.from({ length: n }, (_, i) => q[Math.floor((i * q.length) / n)])
}
