// First-time tips (plan Step 18): five short lines at the moment each one is useful, each shown once ever.
// Plain code, tested: which tip comes next given what is going on and what the player has already done.

export type TipId = 'move' | 'fire' | 'reload' | 'use' | 'melee'

/** What the tutorial looks at each frame. */
export interface TipCtx {
  /** Seconds since the game started. */
  t: number
  /** A wave has started (zombies are coming). */
  wave: boolean
  /** Rounds left in the magazine as a share of a full one (0..1). */
  magFrac: number
  /** Something usable is in reach (ammunition, a machine gun...). */
  canUse: boolean
  /** Nearest living zombie, metres (Infinity: none). */
  zombieDist: number
}

/** Things the player has already done this game: the tip for them is never needed. */
export type Did = Partial<Record<TipId, boolean>>

export interface TipDef { id: TipId; when: (c: TipCtx) => boolean }

/** In order of priority (a tip waiting for its moment doesn't hold back the others). */
export const TIPS: TipDef[] = [
  { id: 'move', when: (c) => c.t > 1.5 },
  { id: 'melee', when: (c) => c.zombieDist < 4 },
  { id: 'reload', when: (c) => c.magFrac <= 0.3 && c.magFrac > 0 }, // empty: the HUD already says reload
  { id: 'use', when: (c) => c.canUse },
  { id: 'fire', when: (c) => c.wave },
]

export const TIP = {
  /** Longest a tip stays up (s) if the player doesn't do the thing. */
  show: 9,
  /** Gap between two tips (s). */
  gap: 2.5,
}

/** The tip to show now, or null. `done`: shown in an earlier game (saved); `did`: done this game. */
export function nextTip(c: TipCtx, done: readonly string[], did: Did): TipId | null {
  for (const tip of TIPS) {
    if (done.includes(tip.id) || did[tip.id]) continue
    if (tip.when(c)) return tip.id
  }
  return null
}

/** Names of the controls on the device in use (E, LB, Tap R...). */
export interface TipNames {
  device: 'kb' | 'touch' | 'pad'
  move: string; aim: string; fire: string; reload: string; use: string; melee: string; sprint: string
}

/** What a tip says on this device. */
export function tipText(id: TipId, n: TipNames): string {
  const touch = n.device === 'touch', pad = n.device === 'pad'
  switch (id) {
    case 'move': return touch ? 'Left thumb moves (push to the edge to run) · right thumb looks'
      : pad ? 'Left stick moves (click it to run) · right stick looks'
      : `${n.move} to move · mouse to look · ${n.sprint} to run`
    case 'fire': return touch ? 'Tap AIM to raise the rifle · hold FIRE to shoot' : `${n.aim} to aim · ${n.fire} to fire. Go for heads`
    case 'reload': return touch ? 'Running low: tap R to reload' : `Running low: ${n.reload} to reload`
    case 'use': return touch ? 'Tap the button by the crate to take ammunition or man a gun' : `${n.use} to take ammunition or man a gun`
    case 'melee': return touch ? 'Too close: tap MELEE to knock it back with the rifle butt' : `Too close: ${n.melee} to hit it with the rifle butt`
  }
}
