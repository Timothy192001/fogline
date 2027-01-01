import { firstHit, ZOMBIE, type Capsule, type Part, type Vec } from '../../zombieBrain.ts'
import { damageAt, type GunSpec } from './handling.ts'

export interface Projectile {
  direction: Vec
  wall: number
}

export function baseDamage(part: Part) {
  return part === 'head' ? ZOMBIE.health : part === 'torso' ? 1 : 0.5
}

/** Trace against a single snapshot, so killing with pellet one never lets
 * pellet two through the same body. One stagger or collapse per victim. */
export function resolveVolley(spec: GunSpec, origin: Vec, rays: readonly Projectile[], bodies: Capsule[][]) {
  const hits = new Map<number, { part: Part; damage: number; distance: number; ray: Projectile }>()
  const misses: number[] = []
  rays.forEach((ray, index) => {
    let distance = ray.wall, victim = -1, part: Part = 'limb'
    for (let i = 0; i < bodies.length; ++i) {
      const hit = firstHit(origin, ray.direction, bodies[i])
      if (hit && hit.distance < distance) {
        distance = hit.distance
        victim = i
        part = hit.part
      }
    }
    if (victim === -1) {
      if (Number.isFinite(distance)) misses.push(index)
      return
    }
    const prev = hits.get(victim)
    const damage = (prev?.damage ?? 0) + baseDamage(part) * damageAt(spec, distance)
    if (!prev || baseDamage(part) > baseDamage(prev.part)) hits.set(victim, { part, damage, distance, ray })
    else prev.damage = damage
  })
  return { hits, misses }
}
