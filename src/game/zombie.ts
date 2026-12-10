// One zombie: its body, its body parts for hit testing, health and what it's doing.
// Stage 4: they shamble toward the trench so there is something to shoot. Stage 5 adds per-limb
// damage and gore, Stage 6 the real behaviour and waves.
import * as THREE from 'three'
import { loadCharacter, updateDetail, type Character } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { dress } from './gear.ts'
import { shamble } from './poses.ts'
import { PARTS, prepareLimbs, type Limbs, type PartId } from './limbs.ts'
import { groundAt } from './map.ts'

export interface Hit {
  part: PartId
  /** Distance along the ray. */
  t: number
  point: THREE.Vector3
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3()

/**
 * Ray vs capsule (segment a-b, radius r). Returns the distance along the (unit) ray to the surface,
 * or -1. Good enough for bullets: finds the closest approach and backs off to the surface.
 */
export function rayCapsule(o: THREE.Vector3, dir: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number): number {
  const u = dir, v = _c.subVectors(b, a), w = _d.subVectors(o, a)
  const A = 1, B = u.dot(v), C = v.dot(v), D = u.dot(w), E = v.dot(w)
  const den = A * C - B * B
  let sc: number, tc: number
  if (den < 1e-8) { sc = 0; tc = C > 0 ? E / C : 0 } else { sc = (B * E - C * D) / den; tc = (A * E - B * D) / den }
  tc = THREE.MathUtils.clamp(tc, 0, 1)
  // re-solve s for the clamped segment point
  sc = Math.max(0, -(w.dot(u)) + tc * B)
  const px = o.x + u.x * sc - (a.x + v.x * tc)
  const py = o.y + u.y * sc - (a.y + v.y * tc)
  const pz = o.z + u.z * sc - (a.z + v.z * tc)
  const d2 = px * px + py * py + pz * pz
  if (d2 > r * r) return -1
  return Math.max(0, sc - Math.sqrt(r * r - d2))
}

export type ZombieKind = 'shambler' | 'runner' | 'crawler' | 'tank'

export class Zombie {
  readonly body: Body
  readonly limbs: Limbs
  hp = 150
  alive = true
  deadT = 0
  readonly seed = Math.random()
  speed = 0.55 + Math.random() * 0.3
  heading = 0
  private time = Math.random() * 10
  /** Hit flinch (0..1) to jolt the body when shot. */
  flinch = 0
  private flinchDir = new THREE.Vector3()

  constructor(readonly c: Character, readonly kind: ZombieKind) {
    dress(c, c.meta.gear ?? {})
    this.body = new Body(c)
    this.limbs = prepareLimbs(c)
    c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
  }

  static async load(id: string, kind: ZombieKind): Promise<Zombie> {
    const c = await loadCharacter(`./models/${id}.json`, { lod: true })
    return new Zombie(c, kind)
  }

  get pos(): THREE.Vector3 { return this.c.root.position }

  place(x: number, z: number, heading: number): void {
    this.pos.set(x, groundAt(x, z), z)
    this.heading = heading
    this.c.root.rotation.y = heading
    this.alive = true
    this.hp = 150
    this.deadT = 0
    this.body.play('Walk_Loop', 0.01, this.speed)
    this.c.root.visible = true
  }

  update(dt: number, cam: THREE.Camera): void {
    this.time += dt
    updateDetail(this.c, cam)
    if (this.alive) {
      // walk forward (model faces +z; heading turns it)
      const sx = Math.sin(this.heading), sz = Math.cos(this.heading)
      this.pos.x += sx * this.speed * 0.8 * dt
      this.pos.z += sz * this.speed * 0.8 * dt
      this.pos.y = groundAt(this.pos.x, this.pos.z)
      this.c.root.rotation.y = this.heading
    } else this.deadT += dt
    this.body.update(dt)
    if (this.alive) shamble(this.body, this.time, this.seed, 1)
    if (this.flinch > 0) {
      // a quick jolt of the upper body away from the shot
      this.flinch = Math.max(0, this.flinch - dt * 5)
      this.body.twist('spine_02', this.flinchDir, this.flinch * 0.35)
    }
  }

  /** Bullet test against every body part. */
  hitTest(o: THREE.Vector3, dir: THREE.Vector3, maxT: number): Hit | null {
    // quick reject: a sphere round the whole body
    _a.copy(this.pos); _a.y += 0.9
    _b.subVectors(_a, o)
    const along = _b.dot(dir)
    if (along < 0 || along > maxT + 1.2) return null
    if (_b.lengthSq() - along * along > 1.3 * 1.3) return null
    let best: Hit | null = null
    const A = new THREE.Vector3(), B = new THREE.Vector3()
    for (const p of PARTS) {
      if (this.limbs.lost.has(p.id)) continue
      if (!this.segment(p.id, A, B)) continue
      const t = rayCapsule(o, dir, A, B, p.r)
      if (t >= 0 && t <= maxT && (!best || t < best.t)) best = { part: p.id, t, point: o.clone().addScaledVector(dir, t) }
    }
    return best
  }

  /** World-space segment for a body part's capsule. */
  segment(id: PartId, a: THREE.Vector3, b: THREE.Vector3): boolean {
    const p = PARTS.find((q) => q.id === id)!
    const bf = this.c.bones.get(p.from), bt = this.c.bones.get(p.to)
    if (!bf || !bt) return false
    bf.getWorldPosition(a)
    bt.getWorldPosition(b)
    if (id === 'head') {
      // the Head bone sits at the base of the skull: the capsule runs from there up through the crown
      const up = _c.subVectors(b, a).normalize()
      a.copy(b).addScaledVector(up, 0.02)
      b.copy(a).addScaledVector(up, 0.13)
    } else if (id.startsWith('forearm') || id.startsWith('shin')) {
      // include the hand / foot
      _c.subVectors(b, a)
      b.addScaledVector(_c, 0.35)
    }
    return true
  }

  /** Chest point (for aim assist). */
  chest(out: THREE.Vector3): THREE.Vector3 {
    const b = this.c.bones.get('spine_03')
    return b ? b.getWorldPosition(out) : out.copy(this.pos).setY(this.pos.y + 1.3)
  }

  /** Take a hit. Returns 'kill' | 'head' | 'hit'. */
  damage(part: PartId, amount: number, dir: THREE.Vector3): 'kill' | 'head' | 'hit' {
    if (!this.alive) return 'hit'
    this.flinch = 1
    this.flinchDir.set(dir.z, 0, -dir.x).normalize()
    if (part === 'head') { this.die(); return 'head' }
    this.hp -= amount
    if (this.hp <= 0) { this.die(); return 'kill' }
    return 'hit'
  }

  die(): void {
    this.alive = false
    this.deadT = 0
    this.body.playOnce('Death01', 0.1, 1)
  }
}
