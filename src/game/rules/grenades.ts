// Grenades (plan Step 40): plain rules, tested. Two kinds: a segmented hand grenade (a 4 s fuse from when the
// pin comes out, so holding it "cooks" it) and a stick grenade (bigger blast, thrown slower and not as far).
// Start with 2, 2 more each round, at most 4. The flight is a ball on the map's height field: it bounces off the
// trench floor and off the trench walls (a wall is just the ground stepping up), losing speed each time.

export type GrenadeKind = 'frag' | 'stick'

export interface GrenadeDef {
  name: string
  /** Seconds from pulling the pin to the bang. */
  fuse: number
  /** Throw speed (m/s) and how far above the look line it's lobbed (radians). */
  speed: number
  lift: number
  /** Within `kill` m everything dies; damage falls to nothing at `radius` m. */
  kill: number
  radius: number
  damage: number
  /** Limbs come off inside this distance (gore setting permitting). */
  sever: number
  /** Share of speed kept off a bounce, and of sliding speed kept on the ground. */
  bounce: number
  friction: number
}

/** Tim: the two grenades, how many you carry, and where the stick grenade box is. */
export const GRENADES = {
  kinds: {
    frag: { name: 'Hand grenade', fuse: 4, speed: 15, lift: 0.16, kill: 2.5, radius: 7, damage: 260, sever: 4, bounce: 0.35, friction: 0.6 },
    stick: { name: 'Stick grenade', fuse: 4.5, speed: 11, lift: 0.2, kill: 3.2, radius: 9, damage: 330, sever: 5, bounce: 0.22, friction: 0.45 },
  } as Record<GrenadeKind, GrenadeDef>,
  start: 2, perRound: 2, max: 4,
  /** You: hurt up to this far, this much at the centre (falling off like the blast). */
  selfRadius: 6, selfDamage: 140,
  /** Noise of the bang (m, loudness), and the camera shake right next to it. */
  noise: [170, 1] as [number, number],
  shake: 0.9,
  gravity: 9.8,
  /** The ball's radius (m): it rests this far above the ground. */
  r: 0.05,
  /** A box of stick grenades on the fire trench back wall: use it to carry stick grenades instead (and back). */
  stickBox: [-3.4, 0.9] as [number, number],
}

/** Damage at `d` m from the blast: full inside `kill`, falling to 0 at `radius`. */
export function blastDamage(def: GrenadeDef, d: number): number {
  if (d <= def.kill) return def.damage * 4 // certain death
  if (d >= def.radius) return 0
  return def.damage * (1 - (d - def.kill) / (def.radius - def.kill))
}

/** What hurts you from your own (or anyone's) grenade at `d` m. */
export function selfDamage(d: number): number {
  return d >= GRENADES.selfRadius ? 0 : GRENADES.selfDamage * (1 - d / GRENADES.selfRadius)
}

/** How many you carry: start, more each round, a cap. */
export class GrenadeBag {
  count = GRENADES.start
  kind: GrenadeKind = 'frag'
  newRound(): void { this.count = Math.min(GRENADES.max, this.count + GRENADES.perRound) }
  take(): boolean {
    if (this.count <= 0) return false
    this.count--
    return true
  }
  reset(): void { this.count = GRENADES.start; this.kind = 'frag' }
}

export interface V3 { x: number; y: number; z: number }
export interface Flying { p: V3; v: V3; resting: boolean }

/** The throw: along `dir` (unit, the look), lobbed up by the grenade's lift, plus the thrower's own movement. */
export function throwVelocity(def: GrenadeDef, dir: V3, carry: V3 = { x: 0, y: 0, z: 0 }): V3 {
  const h = Math.hypot(dir.x, dir.z) || 1e-6
  const pitch = Math.atan2(dir.y, h) + def.lift
  const c = Math.cos(pitch) * def.speed, s = Math.sin(pitch) * def.speed
  return { x: (dir.x / h) * c + carry.x, y: s + carry.y, z: (dir.z / h) * c + carry.z }
}

/** Move a grenade on for `dt` s over the height field `ground` (bouncing off it, and off steps up taller than `wall` m). */
export function stepGrenade(g: Flying, def: GrenadeDef, dt: number, ground: (x: number, z: number) => number, wall = 0.3): void {
  if (g.resting) return
  const n = Math.max(1, Math.ceil(dt / 0.01))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    const { p, v } = g
    v.y -= GRENADES.gravity * h
    const nx = p.x + v.x * h, ny = p.y + v.y * h, nz = p.z + v.z * h
    const gNew = ground(nx, nz) + GRENADES.r
    if (ny >= gNew) { p.x = nx; p.y = ny; p.z = nz; continue }
    // below the ground: a wall (the ground stepped up past us) or the floor
    if (gNew - Math.max(ny, p.y) > wall) {
      if (ground(nx, p.z) + GRENADES.r > p.y + wall * 0.5) v.x = -v.x * def.bounce
      if (ground(p.x, nz) + GRENADES.r > p.y + wall * 0.5) v.z = -v.z * def.bounce
      v.y *= def.bounce + 0.4
      continue // stay where we were, heading back out
    }
    p.x = nx; p.z = nz; p.y = gNew
    if (v.y < 0) v.y = -v.y * def.bounce
    v.x *= def.friction; v.z *= def.friction
    if (Math.abs(v.y) < 0.6) v.y = 0
    if (v.y === 0 && Math.hypot(v.x, v.z) < 0.15) { v.x = v.z = 0; g.resting = true }
  }
}

/** The preview arc: points every `step` s until it first touches the ground (or `maxT` s). */
export function arc(p0: V3, v0: V3, def: GrenadeDef, ground: (x: number, z: number) => number, step = 0.05, maxT = 3): V3[] {
  const g: Flying = { p: { ...p0 }, v: { ...v0 }, resting: false }
  const out: V3[] = [{ ...g.p }]
  for (let t = 0; t < maxT; t += step) {
    const vy = g.v.y, vx = g.v.x, vz = g.v.z
    stepGrenade(g, def, step, ground)
    out.push({ ...g.p })
    // touched down: the first bounce (or a wall) changed its course
    if (g.resting || (vy < 0 && g.v.y >= 0) || Math.sign(vx) !== Math.sign(g.v.x) || Math.sign(vz) !== Math.sign(g.v.z)) break
  }
  return out
}
