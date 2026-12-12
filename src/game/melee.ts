// Melee (plan Step 11): a rifle-butt strike. Step 42: carry one melee weapon (bayonet, trench club or
// entrenching tool), bought or taken from its rack; each swings, sounds and hits its own way.
// V / middle mouse, phone MELEE, controller right stick click. The blow lands a moment after the press on
// the nearest zombie in front of you (rules/melee.ts); where the crosshair is decides head or body.
import * as THREE from 'three'
import type { Game } from './game.ts'
import { MELEE, MELEE_ON_BOSS, pickTargets, meleeDamage, meleeFor, type MeleeDef, type MeleeId } from './rules/melee.ts'
import type { Zombie } from './zombie.ts'
import { STAMINA } from './stamina.ts'
import { bus, at } from './events.ts'
import type { PartId } from './limbs.ts'

export class Melee {
  /** The melee weapon carried (Step 42); `butt` when none. */
  owned: MeleeId = 'butt'
  /** Step 75: blows land this much harder (the Close Combat skill). */
  dmgMul = 1
  /** The blow you strike now (the bayonet only on a rifle that takes it). */
  get def(): MeleeDef { const g = this.game.combat.vm.gun; return meleeFor(this.owned, g.id, !!g.lug) }
  /** The weapon carried, whatever is in your hands (its digging help). */
  get carried(): MeleeDef { return MELEE[this.owned] }
  /** The swing in progress keeps its weapon even if the gun changes. */
  private cur: MeleeDef = MELEE.butt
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
    const d = (this.cur = this.def)
    const slow = 1 + 0.6 * g.stamina.winded
    this.len = (d.windup + d.recover) * slow
    this.landAt = d.windup * slow
    this.t = 0
    this.landed = false
    g.stamina.spend(d.stamina ?? STAMINA.meleeCost)
    g.combat.vm.bash(this.len, d.id as MeleeId, d.windup / (d.windup + d.recover))
    g.third.bash(this.len)
    g.audio.play(d.sound, { volume: 0.7, group: 'effects', rate: d.rate * (0.9 + Math.random() * 0.2) })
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
    const d = this.cur
    const p = g.player.pos
    const zs = g.horde.all
    const idx = pickTargets(zs.map((z) => ({ x: z.pos.x, z: z.pos.z, alive: z.alive && z.c.root.visible })), p.x, p.z, g.player.yaw, d)
    const boss = g.combat.boss
    if (!idx.length && !boss?.alive) return
    // the crosshair decides: on the head (and close enough to swing at it) or anywhere else
    const cam = g.stage.camera
    const o = cam.getWorldPosition(new THREE.Vector3())
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const tr = g.combat.trace(o, look, o.distanceTo(p) + d.reach + 1.5)
    // Step 86: the Mudborn, when the crosshair is on it and it's within reach
    if (tr.boss && boss?.alive && Math.hypot(tr.point.x - p.x, tr.point.z - p.z) <= d.reach + MELEE_ON_BOSS.reachPlus) this.strikeBoss(d, tr.point, tr.boss.weak)
    idx.forEach((i, n) => this.strike(zs[i], d, tr.zombie === zs[i] ? tr.part : undefined, n === 0))
  }

  /** Step 86: a blow on the Mudborn (its glowing spots hurt it most; Sharp Steel cuts deeper, as with bullets). */
  private strikeBoss(d: MeleeDef, pt: THREE.Vector3, weak: boolean): void {
    const g = this.game, b = g.combat.boss!, p = g.player.pos
    this.dir.set(pt.x - p.x, 0, pt.z - p.z).normalize()
    const killed = b.hit(d.damage.torso * this.dmgMul * MELEE_ON_BOSS.damageMul * (g.combat.sharp ? 3 : 1), weak, pt, this.dir)
    g.audio.play(weak ? 'flesh' : 'thud', { at: pt, volume: 1, ref: 6, rate: 0.7 })
    g.audio.play(d.blow, { at: pt, volume: 0.8, ref: 4, rate: 0.8 })
    g.player.shake(0.18)
    g.combat.hud.hit(killed ? 'kill' : 'hit')
    bus.emit('bossHit', { weak, weapon: 'melee', at: at(pt), killed })
  }

  /** One blow on z (`part`: where the crosshair is on it, if it is). The first of a swing shakes the view. */
  private strike(z: Zombie, d: MeleeDef, aimed: PartId | null | undefined, first: boolean): void {
    const g = this.game
    const p = g.player.pos
    let part: PartId = 'torso'
    let kind: 'head' | 'torso' | 'limb' = 'torso'
    if (aimed) {
      part = aimed
      kind = part === 'head' ? 'head' : part === 'torso' || part === 'pelvis' ? 'torso' : 'limb'
    }
    if (kind === 'head' && z.kind === 'tank') { part = 'torso'; kind = 'torso' } // a tank's head is too high and too hard
    const md = meleeDamage(d, z.kind, kind)
    const amount = md.amount * this.dmgMul, kills = md.kills || g.combat.sharp // Sharp Steel (Step 31); Close Combat skill (Step 75)
    this.dir.set(z.pos.x - p.x, 0, z.pos.z - p.z).normalize()
    const wasAlive = z.alive
    // the Brute's steel (Step 54): the blow rings off it
    if (!kills && z.armourHit(part, amount, this.dir)) { g.audio.play('ping', { at: z.chest(new THREE.Vector3()), volume: 0.9, ref: 3, rate: 0.7 }); return }
    const hit = kind === 'head' && !kills ? z.damage('torso', amount, this.dir, false) : z.damage(part, kills ? 9999 : amount, this.dir, false)
    // shove it back (not tanks); the club knocks it flat
    if (z.kind !== 'tank') {
      z.pos.addScaledVector(this.dir, d.knock)
      if (d.stun > 0 && z.alive) z.knockDown(d.stun)
    }
    const pt = z.chest(new THREE.Vector3())
    g.combat.gore.hit(pt, this.dir, kind === 'head', z.c)
    g.audio.play('flesh', { at: pt, volume: 1, ref: 4, rate: d.id === 'bayonet' ? 1.1 : 0.75 })
    g.audio.play(d.blow, { at: pt, volume: 0.8, ref: 4, rate: d.id === 'club' ? 0.8 : 1 })
    if (first) g.player.shake(d.id === 'club' ? 0.2 : 0.12)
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
