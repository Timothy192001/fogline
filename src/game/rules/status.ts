// Status icons (Step 72): which small pictograms show on the right edge, and how bad each is (1 pale, 2 amber, 3 red).
// Only what matters right now shows. Plain code: no three, no page.

export type StatusId = 'bleeding' | 'rot' | 'hungry' | 'thirsty' | 'tired' | 'shaken' | 'gassed' | 'winded'
export const STATUS_IDS: StatusId[] = ['bleeding', 'rot', 'gassed', 'winded', 'shaken', 'hungry', 'thirsty', 'tired']

/** Tim: change these. Where each level starts (the second and third: amber and red). */
export const STATUS = {
  /** Bleeding (health a second): any is pale. */
  bleeding: [0, 0.5, 1],
  /** Trench Rot (how far along, 0..1): bitten is pale. */
  rot: [0, 0.3, 0.65],
  /** Hunger, thirst, tiredness (0..100). */
  hungry: [60, 80, 95],
  thirsty: [60, 80, 95],
  tired: [60, 80, 95],
  /** Nerve (0..100; lower is worse). */
  shaken: [60, 40, 15],
  /** Gas in the air where you stand, unmasked (0..1). */
  gassed: [0.02, 0.4, 0.75],
  /** Winded (0..1, the stamina's `winded`): spent is red. */
  winded: [0.3, 0.7, 1],
}

/** What each means (the tap / hover tip). */
export const STATUS_TIP: Record<StatusId, string> = {
  bleeding: 'Bleeding: use a bandage (Kit)',
  rot: 'Trench Rot: a bite is turning you. Serum cures it',
  hungry: 'Hungry: eat a ration',
  thirsty: 'Thirsty: drink from a water can',
  tired: 'Tired: sleep comes at dawn (a bed helps)',
  shaken: 'Shaken: stay near lanterns and your men',
  gassed: 'Gas: put the mask on or get out of it',
  winded: 'Out of breath: stop running',
}

export interface StatusNow {
  bleed: number
  /** -1: none. */
  rot: number
  /** null: not tracked (Hold the Line). */
  needs: { hunger: number; thirst: number; tired: number } | null
  nerve: number
  /** Gas reaching you (0 when masked). */
  gas: number
  winded: number
}

export interface StatusIcon { id: StatusId; level: 1 | 2 | 3 }

function up(x: number, t: number[]): 0 | 1 | 2 | 3 { return x >= t[2]! ? 3 : x >= t[1]! ? 2 : x > t[0]! || (t[0] !== 0 && x >= t[0]!) ? 1 : 0 }

/** The icons to show now, in a fixed order. */
export function statusIcons(s: StatusNow): StatusIcon[] {
  const S = STATUS
  const lv: Record<StatusId, 0 | 1 | 2 | 3> = {
    bleeding: s.bleed > 0 ? up(s.bleed, S.bleeding) || 1 : 0,
    rot: s.rot >= 0 ? up(s.rot, S.rot) || 1 : 0,
    hungry: s.needs ? up(s.needs.hunger, S.hungry) : 0,
    thirsty: s.needs ? up(s.needs.thirst, S.thirsty) : 0,
    tired: s.needs ? up(s.needs.tired, S.tired) : 0,
    shaken: s.nerve < S.shaken[2]! ? 3 : s.nerve < S.shaken[1]! ? 2 : s.nerve < S.shaken[0]! ? 1 : 0,
    gassed: up(s.gas, S.gassed),
    winded: up(s.winded, S.winded),
  }
  return STATUS_IDS.filter((id) => lv[id] > 0).map((id) => ({ id, level: lv[id] as 1 | 2 | 3 }))
}
