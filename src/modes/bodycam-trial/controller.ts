// What a controller asks of the wearer. Metres, seconds and radians. The
// buttons, dead zones and look speeds are the rest of the game's.
import { PAD, actionDown, actionPressed, deadzone, isDown, lookCurve, type PadLike } from '../../engine/gamepad.ts'

export const CONTROLLER = {
  walk: 1.85, // the same limits as controls.ts
  sprint: 3.6,
  /** Stick travel that reaches a full walk. The last of it breaks into a run. */
  stroll: 0.8,
  legs: 13, // how fast the feet answer, as in controls.ts
  pixel: 0.0022, // radians a "mouse pixel", as in controls.ts
  steepest: 1.48,
} as const

const C = CONTROLLER

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** Metres a second to the wearer's right and forward, for a stick already
 * clear of its dead zone. Like the touch stick: any walking pace, a run only
 * forward, and no step in speed on the way round from one to the other. */
export function padWalk(x: number, y: number, running: boolean) {
  const push = Math.min(1, Math.hypot(x, y))
  if (!push) return { side: 0, forward: 0 }
  const right = x / Math.hypot(x, y), ahead = -y / Math.hypot(x, y)
  const reach = running ? 1 : ease((push - C.stroll) / (1 - C.stroll))
  const run = reach * ease((ahead - 0.3) / 0.3)
  const speed = C.walk * Math.min(1, push / C.stroll) * (1 - run) + C.sprint * run
  return { side: right * speed, forward: ahead * speed }
}

export interface LookSettings {
  sensitivity: number
  aimSensitivity: number
  padSensitivity: number
  invertY: boolean
}

/** Radians to add to yaw and pitch for a stick held over for `dt`. */
export function padLook(x: number, y: number, dt: number, s: LookSettings, braced: boolean) {
  const k = Math.min(dt, PAD.maxDt) * C.pixel * s.sensitivity * s.padSensitivity * (braced ? s.aimSensitivity : 1)
  return {
    yaw: -lookCurve(x) * PAD.lookYaw * k,
    pitch: lookCurve(y) * PAD.lookPitch * k * (s.invertY ? 1 : -1),
  }
}

/** One frame of a pad. `ignored` while the menu highlight has it. */
export function makePadReader() {
  let held: readonly boolean[] | undefined
  let id = -1, running = false
  return (pad: (PadLike & { axes: readonly number[] }) | null, ignored: boolean) => {
    const down = pad ? pad.buttons.map((b, i) => isDown(b, i)) : []
    // Whatever was already held as the pad arrived was pressed for something else.
    const before = held && pad?.index === id ? held : down
    held = pad ? down : undefined
    id = pad?.index ?? -1
    if (!pad || ignored) {
      running = false
      return { walk: { side: 0, forward: 0 }, look: [0, 0] as [number, number], brace: false, fire: false, reload: false, quit: false }
    }
    const [x, y] = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
    // Clicking the stick runs until it is nearly let go.
    running = (running || actionPressed(down, before, 'sprint')) && Math.hypot(x, y) > PAD.sprintKeep
    return {
      walk: padWalk(x, y, running),
      look: deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0),
      brace: actionDown(down, 'aim'),
      fire: actionPressed(down, before, 'fire'),
      reload: actionPressed(down, before, 'reload'),
      quit: actionPressed(down, before, 'pause'),
    }
  }
}
export type PadFrame = ReturnType<ReturnType<typeof makePadReader>>

interface Flat { x: number; z: number }

/** The step the legs take from last frame's velocity. Yaw zero faces -Z. */
export function padStep(last: Flat, walk: { side: number; forward: number }, yaw: number, dt: number): Flat {
  const c = Math.cos(yaw), s = Math.sin(yaw), k = 1 - Math.exp(-C.legs * dt)
  return {
    x: last.x + (walk.side * c - walk.forward * s - last.x) * k,
    z: last.z + (-walk.side * s - walk.forward * c - last.z) * k,
  }
}
