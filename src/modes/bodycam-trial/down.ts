// What a mauling does to the wearer, and how the camera goes down with them.
// Metres, seconds, radians. No three import, so node can test it.
import { FOOTPRINT } from './asylum.ts'
import { PISTOL_ROOT, SINGLE_PISTOL_ORDER, VIEWMODEL_ROOT } from './modules/singlePistol.ts'

export const WEARER = {
  touch: 1.1, // a zombie nearer than this has its hands on the vest
  grip: 0.5, // and needs this long to get hold
  lasts: 3.6, // seconds one zombie then takes to bring the wearer down
  crowd: 0.6, // what each extra one adds to the first
  shaken: 2.5, // seconds clear before the wearer starts to recover
  recovers: 5, // from the brink to steady
} as const

/** Seconds since the knees gave. */
export const DOWN = {
  knees: 0.3,
  ground: 0.72, // the camera hits the tiles
  call: 1.1,
  cut: 4.4, // the picture goes
  drag: 5.1, // the partner is heard
  move: 6.3, // and has the wearer at the clear end of the hall, still in the dark
  wake: 6.45, // the picture is back
  up: 7.75, // on their feet, with the controls again
} as const

/** How the lens lies: on its left side, looking back up at what did it. */
export const FLOOR = { lens: 0.17, roll: 1.32, pitch: 0.3, thrown: 0.55 } as const

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

interface Point { x: number; z: number }

export interface Wearer {
  /** 0 is steady. At 1 they go down. */
  hurt: number
  held: number
  clear: number
  /** Seconds since going down, or null on their feet. */
  fallen: number | null
}

export const makeWearer = (): Wearer => ({ hurt: 0, held: 0, clear: 0, fallen: null })

/** Returns true on the step that brings the wearer down. */
export function maul(w: Wearer, hands: number, dt: number): boolean {
  if (dt <= 0 || w.fallen !== null) return false
  if (!hands) {
    w.held = 0
    w.clear += dt
    if (w.clear > WEARER.shaken) w.hurt = Math.max(0, w.hurt - dt / WEARER.recovers)
    return false
  }
  w.clear = 0
  // Only the part of this step after the grip closed counts.
  const before = w.held
  w.held += dt
  const biting = Math.min(dt, Math.max(0, w.held - Math.max(before, WEARER.grip)))
  w.hurt = Math.min(1, w.hurt + biting * (1 + WEARER.crowd * (hands - 1)) / WEARER.lasts)
  if (w.hurt < 1) return false
  w.fallen = 0
  return true
}

/** A pulse through the vest while the wearer is struggling to stay up.
 * Keep the fractional beat through changes of pace and let the existing
 * injury recovery quiet it. Leave the fall and rescue to their own cues. */
export function makeHeartbeat() {
  let phase = 0
  return (wearer: Wearer, dt: number) => {
    const strain = ease(wearer.hurt, 0.06, 1)
    if (!strain || wearer.fallen !== null) {
      phase = 0
      return 0
    }
    if (dt <= 0) return 0
    phase += dt * (90 + 60 * strain) / 60
    if (phase < 1) return 0
    phase %= 1
    return strain
  }
}

/** `drop` is the share of standing height lost, `turn` how far the view has
 * gone over from standing to lying, `empty` how far the hands have left the
 * frame. Reduced motion lowers the camera smoothly, with no bounce or tugging. */
export function collapse(t: number, reduced = false) {
  if (t >= DOWN.wake) {
    // One knee, a breath, then the other leg.
    const lying = 1 - 0.55 * ease(t, DOWN.wake + 0.05, DOWN.wake + 0.6) - 0.45 * ease(t, DOWN.wake + 0.65, DOWN.up)
    return { drop: lying, turn: 1 - ease(t, DOWN.wake + 0.05, DOWN.up - 0.25), empty: 1 - ease(t, DOWN.up - 0.55, DOWN.up), tug: 0 }
  }
  const empty = ease(t, 0.05, 0.4)
  if (reduced) return { drop: ease(t, 0, 1.2), turn: ease(t, 0, 1.2), empty, tug: 0 }
  // The knees land first and stop the fall for an instant, then the rest goes.
  const knees = clamp(t / DOWN.knees, 0, 1), over = clamp((t - DOWN.knees) / (DOWN.ground - DOWN.knees), 0, 1)
  const since = t - DOWN.ground
  const bounce = since > 0 && since < 0.2 ? 0.045 * Math.sin(Math.PI * since / 0.2) : 0
  // Something is still pulling at the vest, a little under once a second.
  const beat = (since - 0.55) % 1.15
  const tug = since > 0.55 ? Math.min(1, beat / 0.07) * Math.exp(-6.5 * beat) : 0
  return { drop: 0.32 * knees ** 2 + 0.68 * over ** 2 - bounce, turn: ease(t, 0.14, DOWN.ground), empty, tug }
}

interface CameraChild {
  name: string
  visible: boolean
  rotation: { x: number }
}

/** Pitch the hands out of the lens after the single-pistol pass has chosen
 * what to draw. Both rigs pivot at the camera, but have different scales
 * and reach. Leave their shot, reload and resting poses alone between draws. */
export function createFallHands(camera: { children: readonly CameraChild[] }) {
  const posed = new Map<CameraChild, number>()
  function restore() {
    if (!posed.size) return
    for (const [rig, pitch] of posed) {
      rig.rotation.x = pitch
      rig.visible = true
    }
    posed.clear()
  }

  return {
    order: SINGLE_PISTOL_ORDER + 1,
    empty: 0,
    onBeforeRender() {
      restore()
      if (!this.empty) return
      for (const rig of camera.children) {
        if (!rig.visible || (rig.name !== VIEWMODEL_ROOT && rig.name !== PISTOL_ROOT)) continue
        posed.set(rig, rig.rotation.x)
        if (this.empty === 1) rig.visible = false
        else rig.rotation.x -= 1.2 * this.empty
      }
    },
    onAfterRender: restore,
    dispose: restore,
  }
}

/** The recording drops out once, comes back, then goes. */
export function dark(t: number, reduced = false): boolean {
  if (t >= DOWN.cut) return t < DOWN.wake
  return !reduced && t > DOWN.cut - 0.34 && t < DOWN.cut - 0.25
}

/** Where the lens comes to rest: thrown off its feet away from the attacker,
 * but never into a wall. */
export function landing(feet: Point, attacker: Point): Point & { yaw: number } {
  const dx = feet.x - attacker.x, dz = feet.z - attacker.z, d = Math.hypot(dx, dz)
  const ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1
  const x = clamp(feet.x + ux * FLOOR.thrown, -FOOTPRINT.x, FOOTPRINT.x)
  const z = clamp(feet.z + uz * FLOOR.thrown, FOOTPRINT.far, FOOTPRINT.near)
  return { x, z, yaw: Math.atan2(x - attacker.x, z - attacker.z) }
}

/** The end of the hall with the most room, facing back down it. */
export function refuge(threats: readonly Point[]): Point & { yaw: number } {
  const room = (p: Point) => Math.min(Infinity, ...threats.map(t => Math.hypot(t.x - p.x, t.z - p.z)))
  const near = { x: 0, z: FOOTPRINT.near - 0.5, yaw: 0 }, far = { x: 0, z: FOOTPRINT.far + 0.5, yaw: Math.PI }
  return room(far) > room(near) ? far : near
}
