// Pure controller rules (Xbox / PlayStation / any "standard" gamepad): the button map, stick dead
// zones and look curve, button edges, and menu navigation by direction. No DOM, no browser APIs,
// so it is tested in gamepad.test.ts. input.ts reads the real pads and applies these.

/** Standard gamepad button indices (W3C "standard" mapping: Xbox names, PlayStation in brackets). */
export const BUTTON = {
  a: 0, // A (Cross)
  b: 1, // B (Circle)
  x: 2, // X (Square)
  y: 3, // Y (Triangle)
  lb: 4, // LB (L1)
  rb: 5, // RB (R1)
  lt: 6, // LT (L2)
  rt: 7, // RT (R2)
  back: 8, // View / Back (Share / Create)
  start: 9, // Menu / Start (Options)
  l3: 10, // left stick click
  r3: 11, // right stick click
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const

export type PadAction = 'jump' | 'crouch' | 'fire' | 'aim' | 'reload' | 'swap' | 'sprint' | 'pause' | 'use' | 'melee' | 'shoulder' | 'view' | 'grenade'

/** Which buttons do what in a match (Fogline: shooter layout). Several buttons can share an action. */
export const PAD_MAP: Record<PadAction, readonly number[]> = {
  jump: [BUTTON.a],
  crouch: [BUTTON.b],
  melee: [BUTTON.r3],
  shoulder: [BUTTON.left, BUTTON.right],
  view: [BUTTON.up],
  fire: [BUTTON.rt],
  aim: [BUTTON.lt],
  reload: [BUTTON.x],
  swap: [BUTTON.y],
  sprint: [BUTTON.l3],
  pause: [BUTTON.start],
  use: [BUTTON.lb],
  grenade: [BUTTON.rb],
}

/** What prompts call each controller action's button (Xbox names; PlayStation players know them as L1, R1...). */
export const PAD_NAMES: Record<PadAction, string> = {
  jump: 'A', crouch: 'B', melee: 'R3', shoulder: 'D-pad', view: 'D-pad up', fire: 'RT', aim: 'LT', reload: 'X', swap: 'Y',
  sprint: 'L3', pause: 'Menu', use: 'LB', grenade: 'RB',
}

export const PAD_HELP: readonly string[] = [
  'Left stick moves (click it to sprint). Right stick aims.',
  'RT fires, LT aims down the sights. X reloads, Y swaps weapon.',
  'A jumps and vaults, B crouches (hold B to go prone; B at a run slides). Right stick click: melee. LB uses and takes things (hold where asked). RB: grenade.',
  'D-pad left / right swaps the camera shoulder; D-pad up switches first person / over the shoulder. Menu button pauses.',
]

export const PAD = {
  /** Sticks: radial dead zone (worn sticks rest at up to ~0.12 off centre). */
  dead: 0.15,
  /** Right-stick response: small pushes aim finely, a full push turns fast. */
  curve: 1.7,
  /** Full right stick = this many "mouse pixels" a second (the game turns 0.0026 rad a pixel: about 3 rad/s). */
  lookYaw: 1150,
  lookPitch: 620,
  /** Left stick past this sprints (like the phone stick). */
  sprintAt: 0.92,
  /** A clicked-stick sprint lasts until the stick is nearly let go. */
  sprintKeep: 0.3,
  /** Triggers count as pressed past this. */
  trigger: 0.35,
  /** Menu moves: stick must pass this; first repeat after `repeatFirst`, then every `repeat` s. */
  navAt: 0.55,
  repeatFirst: 0.35,
  repeat: 0.14,
  /** Longest frame step used for look speed (a stalled tab must not spin the camera). */
  maxDt: 0.05,
}

/** Radial dead zone with the rest rescaled, so movement starts smoothly from 0 just past the edge. */
export function deadzone(x: number, y: number, dead = PAD.dead): [number, number] {
  const m = Math.hypot(x, y)
  if (m <= dead) return [0, 0]
  const k = Math.min(1, (m - dead) / (1 - dead)) / m
  return [x * k, y * k]
}

/** Look curve on one axis (keeps the sign). */
export function lookCurve(v: number, curve = PAD.curve): number {
  return Math.sign(v) * Math.pow(Math.abs(v), curve)
}

/** Is a button down (triggers are analogue: past the threshold). */
export function isDown(b: { pressed: boolean; value: number } | undefined, index: number): boolean {
  if (!b) return false
  if (index === BUTTON.lt || index === BUTTON.rt) return b.pressed || b.value > PAD.trigger
  return b.pressed
}

/** Is any button of an action down. */
export function actionDown(down: readonly boolean[], action: PadAction): boolean {
  for (const i of PAD_MAP[action]) if (down[i]) return true
  return false
}

/** Did any button of an action go down this frame. */
export function actionPressed(down: readonly boolean[], prev: readonly boolean[], action: PadAction): boolean {
  for (const i of PAD_MAP[action]) if (down[i] && !prev[i]) return true
  return false
}

export type NavDir = 'up' | 'down' | 'left' | 'right'

/** Menu direction from the D-pad or the left stick (screen y grows downward). */
export function navDir(down: readonly boolean[], x: number, y: number): NavDir | null {
  if (down[BUTTON.up]) return 'up'
  if (down[BUTTON.down]) return 'down'
  if (down[BUTTON.left]) return 'left'
  if (down[BUTTON.right]) return 'right'
  if (Math.hypot(x, y) < PAD.navAt) return null
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left'
  return y > 0 ? 'down' : 'up'
}

/** Held-direction repeat: returns whether to move now and the next timer. */
export function navRepeat(dir: NavDir | null, last: NavDir | null, timer: number, dt: number): { move: boolean; timer: number } {
  if (!dir) return { move: false, timer: 0 }
  if (dir !== last) return { move: true, timer: PAD.repeatFirst }
  const t = timer - dt
  if (t <= 0) return { move: true, timer: PAD.repeat }
  return { move: false, timer: t }
}

export interface NavRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The next control in a direction: the nearest one whose centre lies that way, preferring ones in
 * line (sideways distance counts double). -1 when nothing lies that way.
 */
export function navPick(from: NavRect, items: readonly NavRect[], dir: NavDir): number {
  const fx = from.x + from.w / 2
  const fy = from.y + from.h / 2
  let best = -1
  let bestScore = Infinity
  for (let i = 0; i < items.length; i++) {
    const r = items[i]
    const dx = r.x + r.w / 2 - fx
    const dy = r.y + r.h / 2 - fy
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy
    const side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (along <= 1) continue
    const score = along + side * 2
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  }
  return best
}

/** What the controller code shares (input.ts and padnav.ts): the pad in use (its index), and whether the menu
 *  highlight has the controller right now (the game then ignores the pad's buttons and sticks). */
export const PAD_SHARE = { last: -1, menu: false }

export interface PadLike {
  index: number
  connected: boolean
  mapping: string
  timestamp: number
  buttons: readonly { pressed: boolean; value: number }[]
}

/**
 * Which pad to read. A computer can list devices that are not controllers (some headsets, wheels and drivers show up
 * as a gamepad in the first slot and never press anything), so: a standard pad with a button down right now wins;
 * else the pad used last (`last`, an index); else the standard pad that reported most recently; else any pad.
 */
export function pickPad<T extends PadLike>(pads: readonly (T | null | undefined)[], last: number): T | null {
  const on = pads.filter((p): p is T => !!p && p.connected)
  const std = on.filter((p) => p.mapping === 'standard')
  const pressing = (std.length ? std : on).find((p) => p.buttons.some((b) => b.pressed))
  if (pressing) return pressing
  const cur = on.find((p) => p.index === last)
  if (cur) return cur
  let best: T | null = null
  for (const p of std) if (!best || p.timestamp > best.timestamp) best = p
  return best ?? on[0] ?? null
}
