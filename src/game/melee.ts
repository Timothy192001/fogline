// Melee (plan Step 11): a rifle-butt strike (the bayonet, club and entrenching tool come in Step 42).
// V / middle mouse, phone MELEE, controller right stick click. The blow lands a moment after the press on
// the nearest zombie in front of you (rules/melee.ts); where the crosshair is decides head or body.
import * as THREE from 'three'
import type { Game } from './game.ts'
import { MELEE, pickTarget, meleeDamage, type MeleeDef } from './rules/melee.ts'
import { STAMINA } from './stamina.ts'
import { bus, at } from './events.ts'
import type { PartId } from './limbs.ts'

export class Melee {
  def: MeleeDef = MELEE.butt
  /** Time into the current swing (-1: ready). */
  private t = -1
  private len = 0
  private landAt = 0
  private landed = false
  private dir = new THREE.Vector3()
  /** Kills by melee this game (stats). */
  kills = 0

  constructor(private game: Game) {}

  get busy(): boolean { return this.t >= 0 }

  /** Start a swing if not already swinging. Out of breath: slower. */
  swing(): boolean {
    if (this.t >= 0) return false
    const g = this.game
    const slow = 1 + 0.6 * g.stamina.winded
    this.len = (this.def.windup + this.def.recover) * slow
    this.landAt = this.def.windup * slow
    this.t = 0
    this.landed = false
    g.stamina.spend(this.def.stamina ?? STAMINA.meleeCost)
    g.combat.vm.bash(this.len)
    g.third.bash(this.len)
    g.audio.play('swing', { volume: 0.7, group: 'effects', rate: 0.9 + Math.random() * 0.2 })
    return true
  }

  update(dt: number): void {
    if (this.t < 0) return
    this.t += dt
    if (!this.landed && this.t >= this.landAt) { this.landed = true; this.land() }
    if (this.t >= this.len) this.t = -1
  }

  private land(): void {
    const g = this.game
    const p = g.player.pos
    const zs = g.horde.all
    const i = pickTarget(zs.map((z) => ({ x: z.pos.x, z: z.pos.z, alive: z.alive && z.c.root.visible })), p.x, p.z, g.player.yaw, this.def)
    if (i < 0) return
    const z = zs[i]
    // the crosshair decides: on the head (and close enough to swing at it) or anywhere else
    const cam = g.stage.camera
    const o = cam.getWorldPosition(new THREE.Vector3())
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const tr = g.combat.trace(o, look, o.distanceTo(p) + this.def.reach + 1.5)
    let part: PartId = 'torso'
    let kind: 'head' | 'torso' | 'limb' = 'torso'
    if (tr.zombie === z && tr.part) {
      part = tr.part
      kind = part === 'head' ? 'head' : part === 'torso' || part === 'pelvis' ? 'torso' : 'limb'
    }
    if (kind === 'head' && z.kind === 'tank') { part = 'torso'; kind = 'torso' } // a tank's head is too high and too hard
    const md = meleeDamage(this.def, z.kind, kind)
    const amount = md.amount, kills = md.kills || g.combat.sharp // Sharp Steel (Step 31)
    this.dir.set(z.pos.x - p.x, 0, z.pos.z - p.z).normalize()
    const wasAlive = z.alive
    const hit = kind === 'head' && !kills ? z.damage('torso', amount, this.dir, false) : z.damage(part, kills ? 9999 : amount, this.dir, false)
    // shove it back a little (not tanks)
    if (z.kind !== 'tank') z.pos.addScaledVector(this.dir, this.def.knock)
    const pt = z.chest(new THREE.Vector3())
    g.combat.gore.hit(pt, this.dir, kind === 'head', z.c)
    g.audio.play('flesh', { at: pt, volume: 1, ref: 4, rate: 0.75 })
    g.audio.play('thud', { at: pt, volume: 0.8, ref: 4 })
    g.player.shake(0.12)
    g.combat.hud.hit(hit.result === 'hit' ? 'hit' : hit.result)
    if (wasAlive) {
      bus.emit('zombieHit', { kind: z.kind, part, weapon: 'melee', by: 'player', result: hit.result, at: at(pt) })
      if (!z.alive) {
        this.kills++
        g.combat.stats.kills++
        if (hit.result === 'head') g.combat.stats.headshots++
        bus.emit('zombieKilled', { kind: z.kind, part, weapon: 'melee', by: 'player', head: hit.result === 'head', at: at(pt) })
      }
    }
  }
}
