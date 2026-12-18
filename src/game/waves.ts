// The horde: waves of zombies out of the fog, how they cross no-man's-land, snag on the wire, climb
// over the sandbags, and go for the nearest defender in the trench.
//
// Waves (numbers in rules/waves.ts, WAVES): wave n has 6 + 4n zombies (every 5th wave is a big one with tanks). Shamblers from the
// start, crawlers from wave 2, runners from wave 3, tanks on waves 5, 10, 15... A short break between
// waves (ammo topped up, the fog creeps thicker). Zombies are pooled: made once, reused forever.
import * as THREE from 'three'
import type { Yard } from "./yard.ts"
import { PACKS, packSize, slotAt, followPace } from './rules/packs.ts'
import { SIGHT, HEARING, canSee, heardStrength, fadedStrength, louder, heardRadius } from './rules/perception.ts'
import { feeding } from './maul.ts'
import { RESCUE, RELEASE } from './rules/maul.ts'
import { Zombie, type ZombieKind } from './zombie.ts'
import { rosterFor, pickVariant } from './rules/wwzombies.ts'
import { wwAvailable } from './wwroster.ts'
import { T, groundAt } from './map.ts'
import { NET } from './rules/trenchnet.ts'
import { NAV, buildNav, navRoute, nextPoint, clampToNav } from './rules/nav.ts'
import { separate, weave } from '../engine/steer.ts'
import type { Gore } from './gore.ts'
import { WAVES, waveMakeup, waveSize, isBig, healthMul, maxAliveFor } from './rules/waves.ts'
import { MASS_SWARM, massSize, massMakeup, massFrom } from './rules/swarm.ts'
import { GAS, nextGasRound, gasMakeup } from './rules/gas.ts'
import { STALKER, aimedAt, leapAt, circleFor } from './rules/stalker.ts'
import { BRUTE, startCharge } from './rules/brute.ts'
import { ROUNDS } from './rules/rounds.ts'
import { isBossRound, bossMakeup } from './rules/mudborn.ts'
import { ZOMBIES, HOWLER, blowDamage, howlCalls, howlerMove } from './rules/zombies.ts'
import { bus } from './events.ts'
import { BARRICADE, pickBarricade, tearTime } from './rules/barricade.ts'
import { RUIN, inRuin, nearestBreach, aroundRuin, skirtRuin, keepInRuin, doorIn, doorOut, ruinWaypoint, offInnerWalls } from './rules/ruin.ts'

/** What the horde needs of the barricades (barricades.ts; null: none, zombies climb anywhere). */
export interface BarricadeHooks {
  readonly xs: readonly number[]
  tear(i: number): boolean
  broken(i: number): boolean
}

/** Anyone the zombies can go for (the player, and the AI soldiers in Stage 7). */
export interface Defender {
  struggling?: number
  chestPosition?:(v:THREE.Vector3)=>THREE.Vector3
  faceAttack?:(at:THREE.Vector3)=>void
  pos: THREE.Vector3
  alive: boolean
  /** Hurt by a zombie. */
  hurt(dmg: number, from: THREE.Vector3): void
  /** How much the zombies want this one (the player a bit more). */
  lure?: number
  /** The player (Step 46: zombies must see or hear the player to go for them out in the open). */
  player?: boolean
}

/** The old shamblers; in the WW1 modes they give way to the WW2 variants when those are on hand (rosterFor). */
const OLD_SHAMBLERS = ['rb_zombie', 'zombie_thin', 'rb_zombie_2', 'zombie_helmet', 'rb_zombie_3']
const MODELS: Record<ZombieKind, string[]> = {
  // Realism stages 12 / 14: rb_zombie* = Microsoft Rocketbox (MIT) townsmen, the most of the shamblers
  shambler: [...OLD_SHAMBLERS],
  runner: ['zombie_runner'],
  crawler: ['zombie_crawler'],
  tank: ['zombie_heavy'],
  howler: ['zombie_howler'],
  gasbag: ['zombie_gasbag'],
  stalker: ['zombie_stalker'],
}


export type WaveEvent =
  | { type: 'wave'; n: number; big: boolean; gas: boolean; boss: boolean }
  | { type: 'clear'; n: number; breakSec: number; gas: boolean }
  | { type: 'kill'; z: Zombie }

export class Horde {
  readonly all: Zombie[] = []
  /** Step 46: where the player is and how far a zombie can see them now (game.ts sets it each frame); null: unseen. */
  sight: { x: number; z: number; range: number } | null = null
  /** How far out zombies can see the men standing on the fire step (0: no one there). */
  lineRange = 0
  /** The pack now coming out of the fog (Step 48): the next zombies join it until it's full. */
  private spawning: { members: Zombie[]; left: number } | null = null
  defenders: Defender[] = []
  wave = 0
  /** Gas rounds (Step 52): the next one, and whether this one is. */
  nextGas = nextGasRound(0, Math.random())
  gasRound = false
  /** The Mudborn's round (Step 55); the wave isn't over while `bossUp` says it's still standing. */
  bossRound = false
  bossUp: (() => boolean) | null = null
  /** Zombies still to come this wave (spawned or not). */
  left = 0
  private queue: ZombieKind[] = []
  private spawnT = 0
  breakT = WAVES.firstBreak
  inBreak = true
  /** At most this many alive at once (phones: fewer). */
  settled?: (x:number,z:number,heading:number)=>void
  maxAlive = 22
  /** Massive Swarm (rules/swarm.ts): hundreds a wave, from the front, the flanks and behind, all of maxAlive at once. */
  mass = false
  yard?: Yard
  /** Massive Swarm's great push (game/mass.ts): the crowd still out there (the wave isn't over till it's gone), and
   *  `hold` stops new zombies coming while the fight is back on the reserve lines. */
  more: (() => number) | null = null
  hold = false
  /** Zombies put down by anyone (player and squad) this game. */
  killed = 0
  private loading = new Set<string>()
  onEvent: ((e: WaveEvent) => void) | null = null
  /** Hold the Line's gates (Step 22): where zombies may come from, and the open stretch they're kept in. */
  /** Someone is inside the open ruin (Step 25): zombies come at it from all sides. Set by the game. */
  ruinHot = false
  /** Zombies that got inside the ruin (over a breach or through the door). */
  private inside = new Set<Zombie>()
  limits: { spawnX(roll: number): number; spanAt(x: number): [number, number] | null; isOpen(area: string): boolean } | null = null
  /** Zombies that came from behind (through the support trench's breach, Step 23). */
  private behind = new Set<Zombie>()
  /** Barricades on the parapet (Hold the Line, Step 21). */
  barricades: BarricadeHooks | null = null
  /** Which barricade each zombie is making for, and its tearing clock. */
  private goals = new Map<Zombie, { i: number; t: number }>()
  private sep: { x: number; z: number; r: number }[] = []
  private time = 0
  /** Zombies of this wave still standing (so a kill is counted once, whoever made it). */
  private tracked = new Set<Zombie>()
  /** Zombies a scream called out of the fog (Step 50), next to spawn: near x, behind z, making for (px, pz). */
  private called: { x: number; z: number; px: number; pz: number }[] = []
  /** Each Howler's clocks: time to its next scream allowed, and screams so far. */
  private howls = new Map<Zombie, { cool: number; n: number }>()
  /** Where the player is looking, and whether they're aiming or firing (game.ts sets it; Step 53: Stalkers dodge). */
  aim: { x: number; z: number; dx: number; dz: number; on: boolean } | null = null
  /** Each Stalker's mind (Step 53). */
  private stalks = new Map<Zombie, Stalk>()
  /** Gasbags that have burst already (Step 51). */
  private burst = new Set<Zombie>()
  /** Blows that land part-way through a swing. */
  private blows = new Map<Zombie, { t: number; target: Defender }>()
  /** Last Stand (Step 56): a steady flow instead of numbered waves. `gap()`: seconds to the next zombie
   *  (Infinity: none for now); `batch()`: more kinds when the queue runs dry. Null in Hold the Line. */
  flow: { gap: () => number; batch: () => ZombieKind[] } | null = null
  /** Last Stand's dawn (Step 57): zombies still out in no-man's-land turn and walk back into the fog at this pace. 0: off. */
  retreat = 0

  constructor(private scene: THREE.Scene, private gore: Gore) {}

  /** Load a few of each kind up front so the first waves start without a pause. */
  async preload(): Promise<void> {
    // WW2 zombies (rules/wwzombies.ts): the shambler roster is the variants on hand, mixed at random, else the old dead
    MODELS.shambler = rosterFor(OLD_SHAMBLERS, await wwAvailable())
    const want: [ZombieKind, number][] = [['shambler', 8], ['crawler', 2], ['runner', 2], ['tank', 1]]
    await Promise.all(want.flatMap(([k, n]) => Array.from({ length: n }, (_, i) => this.make(k, MODELS[k][i % MODELS[k].length]))))
  }

  /** Massive Swarm: grow the pool of shamblers toward `n` in the background, four at a time, so the swarm
   *  fills the field at once instead of one new body per spawn. */
  async warm(n: number): Promise<void> {
    const have = () => this.all.filter((z) => z.kind === 'shambler').length
    MODELS.shambler = rosterFor(OLD_SHAMBLERS, await wwAvailable())
    while (this.mass && have() < n) {
      const h = have(), ids = MODELS.shambler
      await Promise.all(Array.from({ length: Math.min(4, n - h) }, (_, i) => this.make('shambler', ids[(h + i) % ids.length])))
    }
  }

  private async make(kind: ZombieKind, id: string): Promise<Zombie> {
    // Keep the AI kind, damage and gait independent of the shared visual roster.
    if (this.mass) {
      const variants = await wwAvailable()
      if (variants.length && !variants.includes(id)) {
        const slot = kind === 'tank' ? 0 : kind === 'runner' ? 2 : 1
        id = variants[slot % variants.length]
      }
    }
    const z = await Zombie.load(id, kind)
    z.alive = false
    z.deadT = 999
    z.c.root.visible = false
    this.scene.add(z.c.root)
    this.all.push(z)
    // its shaders built now, in the background, with its simpler detail levels once they're in (the first of each
    // kind used to stop the game for a moment on a phone when it walked out of the fog)
    if (this.warmLook) {
      const ready = (z.c.detail.loaded ?? Promise.resolve()).then(() => {
        z.prepareLook()
        return this.warmLook?.(z.c.root)
      })
      if (this.mass) await ready
    }
    return z
  }

  /** Builds a pooled body's shaders ahead of time (game.ts: engine/warm.ts). */
  warmLook: ((root: THREE.Object3D) => Promise<void>) | null = null

  /** A free pooled zombie of this kind (one lying dead is recycled if none is free). */
  private take(kind: ZombieKind, preferred?: string): Zombie | null {
    if (preferred) {
      const actor = this.all.find(z => z.kind === kind && z.c.meta.id === preferred && !z.alive && !z.c.root.visible)
      if (actor) return actor
    }
    // any free one at random: the pool is filled in roster order, so "the first free" would repeat the same bodies
    let free: Zombie | null = null, n = 0
    for (const z of this.all) if (z.kind === kind && !z.alive && !z.c.root.visible && Math.random() * ++n < 1) free = z
    if (free) return free
    // grow the pool in the background (used from the next spawn on)
    const key = `${kind}:${this.all.filter((z) => z.kind === kind).length}`
    if (!this.loading.has(key) && this.all.length < this.maxAlive + 10) {
      this.loading.add(key)
      const ids = MODELS[kind]
      void this.make(kind, pickVariant(ids, Math.random())).finally(() => this.loading.delete(key))
    }
    // recycle the oldest corpse of this kind
    let old: Zombie | null = null
    for (const z of this.all) if (z.kind === kind && !z.alive && (!old || z.deadT > old.deadT)) old = z
    if (!old || old.deadT<=3) return null
    if (this.mass && old.c.root.visible) this.settled?.(old.pos.x,old.pos.z,old.heading)
    return old
  }

  get aliveCount(): number {
    let n = 0
    for (const z of this.all) if (z.alive) n++
    return n
  }

  /** ?debug: end the break now, or finish this wave (kill everything, drop the rest of the queue). */
  debugNextWave(): void {
    if (this.inBreak) { this.breakT = 0; return }
    this.queue.length = 0
    this.called.length = 0
    this.debugKillAll()
  }

  /** ?debug and tests: put a zombie of `kind` at (x, z), outside the wave count. */
  /** ?debug: a zombie at (x, z), making for the nearest barricade unless `goBarricade` is false. */
  debugSpawn(kind: ZombieKind, x: number, z: number, goBarricade = true): Zombie | null {
    const zb = this.take(kind)
    if (!zb) return null
    zb.place(x, z, 0)
    this.howls.delete(zb)
    this.burst.delete(zb)
    this.stalks.delete(zb)
    this.goals.delete(zb)
    if (this.barricades) { const i = pickBarricade(x, this.barricades.xs, goBarricade ? 0 : 1); if (i >= 0) this.goals.set(zb, { i, t: 0 }) }
    return zb
  }

  /** The Mudborn calls one up (Step 55): a zombie of `kind` dragging itself out of the mud at (x, z), part of the wave. */
  callUp(kind: ZombieKind, x: number, z: number): Zombie | null {
    const zb = this.take(kind)
    if (!zb) return null
    this.put(zb, THREE.MathUtils.clamp(x, T.x0 + 2, T.x1 - 2), Math.min(z, T.front - 3), 0)
    zb.pack = null
    this.goals.delete(zb); this.behind.delete(zb); this.inside.delete(zb)
    hops.delete(zb)
    if (!this.inBreak) { this.tracked.add(zb); this.left++ }
    if (this.barricades) { const i = pickBarricade(zb.pos.x, this.barricades.xs, Math.random()); if (i >= 0) this.goals.set(zb, { i, t: 0 }) }
    return zb
  }

  /** Step 80: placed defences, for a zombie crossing at (x, z): a sideways nudge and how slow it goes (game.ts sets it). */
  defences: ((x: number, z: number) => [number, number]) | null = null

  /** Step 79: a Stalker caught in the searchlight backs off: it goes back to circling for a while (not mid-leap or
   *  on someone). */
  scare(z: Zombie): boolean {
    const s = this.stalks.get(z)
    if (z.kind !== 'stalker' || !s || s.phase === 'pin' || s.phase === 'leap') return false
    s.phase = 'circle'; s.t = circleFor(Math.random()) + 3; s.side = -s.side
    return true
  }

  /** Step 78: a squad man turned: one of them stands up where he was, in the trench, part of the wave. */
  rise(kind: ZombieKind, x: number, z: number): Zombie | null {
    const zb = this.take(kind)
    if (!zb) return null
    zb.place(x, z, Math.PI)
    zb.pack = null
    this.goals.delete(zb); this.behind.delete(zb); this.inside.delete(zb)
    hops.delete(zb)
    if (zb.pos.z > T.front && zb.pos.z < T.back) zb.state = 'trench'
    if (!this.inBreak) { this.tracked.add(zb); this.left++ }
    return zb
  }

  /** ?debug: a zombie behind the lines, making for the support trench's breach (Step 23). */
  debugSpawnBehind(kind: ZombieKind, x = NET.breach.x + 3, z = NET.support.z + 8): Zombie | null {
    const zb = this.take(kind)
    if (!zb) return null
    zb.place(x, z, Math.PI)
    this.goals.delete(zb)
    this.behind.add(zb)
    return zb
  }

  /** Massive Swarm: one of the crowd close to you becomes a full zombie at (x, z), walking in (false: none free). */
  admit(x: number, z: number, preferred?: string, runner=false): boolean {
    if (this.aliveCount >= this.maxAlive) return false
    const zb = this.take(runner?'runner':'shambler', preferred)
    if (!zb) return false
    zb.pack = null
    this.goals.delete(zb); this.behind.delete(zb); this.inside.delete(zb); hops.delete(zb)
    this.tracked.add(zb); this.left++
    this.put(zb, x, z, 0)
    if (this.barricades) { const i = pickBarricade(x, this.barricades.xs, Math.random()); if (i >= 0) this.goals.set(zb, { i, t: 0 }) }
    return true
  }

  /** Transfer the unspawned portion of the wave to the crowd. */
  transferQueue():number {
    const n=this.queue.length
    this.queue.length=0
    this.left-=n
    return n
  }

  // At most one close grapple at a time. The attacker remains a shootable wave actor.
  private bitePoint=new THREE.Vector3()
  // Keep the second attacker at the flank instead of putting two heads on
  // the same shoulder. The defender falls away from the first attacker.
  private flank(victim:Defender) {
    const chest=victim.chestPosition?.(this.bitePoint) ?? this.bitePoint.copy(victim.pos)
    chest.x+=victim.pos.x<0 ? .33 : -.33
    return chest
  }
  private grapple: {z:Zombie; victim:Defender; time:number; reach:number; second?:Zombie} | null = null
  get attacking() {return !!this.grapple}
  get struggling() {return this.grapple && this.grapple.reach>0 && this.grapple.victim.alive ? this.grapple.victim : null}
  intercept(victim:Defender): boolean {
    if(this.grapple || !victim.alive)return false
    let nearest: Zombie | undefined, best=5.5**2
    for(const z of this.all){
      if(!z.alive || z.manual || z.stun>0 || z.crawling || z.pos.z>victim.pos.z ||
        (z.kind!=='runner' && z.kind!=='shambler'))continue
      const dist=victim.pos.distanceToSquared(z.pos)
      if(dist<best){nearest=z;best=dist}
    }
    if(!nearest)return false
    return this.engage(nearest,victim)
  }

  grab(x:number, z:number, victim:Defender): boolean {
    if (this.grapple || !victim.alive) return false
    const actor = this.rise('shambler',x,z)
    if (!actor) return false
    return this.engage(actor,victim)
  }

  private engage(actor:Zombie,victim:Defender): boolean {
    this.blows.delete(actor)
    actor.manual = true
    actor.grabbing = true
    this.grapple = {z:actor,victim,time:0,reach:0}
    return true
  }

  held(victim:Defender): boolean { return this.grapple?.victim === victim }

  private releaseGrab(): void {
    if (!this.grapple) return
    for (const z of [this.grapple.z,this.grapple.second]) if (z) {
      z.endGrab()
    }
    this.grapple.victim.struggling=0
    this.grapple=null
  }

  private biteDefender(z:Zombie, dt:number): void {
    const g=this.grapple!
    const p=g.victim.pos
    const side=p.x<0?1:-1
    const dx=p.x+side*.69-z.pos.x, dz=p.z-.12-z.pos.z, d=Math.hypot(dx,dz)
    g.time+=dt
    if (d>.09 && !g.reach && g.time<11) {
      // Launch through the last stride, then brace both hands.
      const lunging=d<1.5
      const step=Math.min(d,dt*(lunging?5.6:4.4))/d
      z.heading=Math.atan2(dx,dz)
      z.pos.x+=dx*step
      z.pos.z+=dz*step
      z.pos.y=groundAt(z.pos.x,z.pos.z)
      if(lunging && z.body.action('Zombie_Scratch')){
        if(z.body.current!=='Zombie_Scratch')z.body.playOnce('Zombie_Scratch',.08,2)
      } else z.body.play('Sprint_Loop',.15)
      return
    }
    if ((d>1.2 && g.victim.alive) || g.reach>RELEASE) { this.releaseGrab(); return }
    if (g.victim.alive) g.victim.faceAttack?.(z.pos)
    const target=(!g.victim.alive && g.victim.chestPosition?.(this.bitePoint)) || p
    if (!g.victim.alive) {
      // Follow the actual chest as the defender rolls back, staying on the far side.
      const k=Math.min(1,dt*5)
      z.pos.x+=(target.x+.62*side-z.pos.x)*k
      z.pos.z+=(target.z-.21-z.pos.z)*k
      z.pos.y=groundAt(z.pos.x,z.pos.z)
    }
    z.heading=Math.atan2(target.x-z.pos.x,target.z-z.pos.z)
    const before=g.reach
    g.reach+=dt
    z.swing=0
    z.body.play('Idle_Loop',.17)
    g.victim.struggling=g.reach
    // Give the player time to aim at the attacker before the fatal bite.
    if (before<RESCUE && g.reach>=RESCUE && g.victim.alive) {
      g.victim.hurt(1000,z.pos)
      this.gore.hit(g.victim.chestPosition?.(this.bitePoint) ?? p,new THREE.Vector3(side,.3,.14).normalize(),false)
    }
    // Only a second attacker already within reach can join the first.
    if (before<2.4 && g.reach>=2.4 && !g.victim.alive) {
      const other=this.all.find(o=>o.alive && !o.manual && !o.crawling && o.stun<=0 &&
        o.pos.distanceToSquared(p)<8 && o.pos.z<=p.z && (o.kind==='runner'||o.kind==='shambler'))
      if(other){
        this.blows.delete(other)
        other.manual=other.grabbing=true
        g.second=other
      }
    }
    // One timed hit on each pull, capped by the finite grapple duration.
    if(!g.victim.alive && before>3 && Math.floor((before-RESCUE-.08)/.94)<Math.floor((g.reach-RESCUE-.08)/.94))
      this.gore.hit(target,new THREE.Vector3(side,.9,.12).normalize(),false)
    if (before<3.2 && g.reach>=3.2) this.gore.bloodPool(target.x,target.z)
  }

  absorb(): { x: number; z: number; heading: number }[] {
    const out: { x: number; z: number; heading: number }[] = []
    for (const z of this.all) if (z.alive) {
      if (z.grabbing) continue
      out.push({ x: z.pos.x, z: z.pos.z, heading: z.heading })
      z.alive = false; z.deadT = 999; z.c.root.visible = false; z.pack = null
      hops.delete(z); climbs.delete(z)
      if (this.tracked.delete(z)) this.left--
    }
    this.goals.clear(); this.behind.clear(); this.inside.clear(); this.howls.clear(); this.stalks.clear(); this.burst.clear(); this.blows.clear(); this.paths.clear()
    return out
  }

  /** Last Stand (Step 56): clear the field and start a night's steady flow, as tough as wave `wave`. */
  startFlow(wave: number, flow: { gap: () => number; batch: () => ZombieKind[] }): void {
    this.clearField()
    this.wave = wave
    this.flow = flow
    this.inBreak = false
    this.spawnT = 0
  }

  /** Every zombie gone from the field (dawn in Last Stand, Step 56), nothing waiting to come. */
  clearField(): void {
    this.releaseGrab()
    for (const z of this.all) {
      z.alive = false; z.deadT = 999; z.c.root.visible = false; z.pack = null
      hops.delete(z); climbs.delete(z)
    }
    this.queue.length = 0
    this.called.length = 0
    this.spawning = null
    this.tracked.clear(); this.goals.clear(); this.behind.clear(); this.inside.clear()
    this.howls.clear(); this.stalks.clear(); this.burst.clear(); this.blows.clear(); this.paths.clear()
    this.left = 0
    this.flow = null
    this.retreat = 0
    this.inBreak = true
    this.breakT = Infinity
  }

  /** ?debug: every zombie standing drops dead. */
  debugKillAll(): void {
    const dir = new THREE.Vector3(0, 0, 1)
    for (const z of this.all) if (z.alive) z.damage('head', 9999, dir, false)
  }

  private startWave(): void {
    this.wave++
    const n = this.wave
    const big = isBig(n)
    this.gasRound = n === this.nextGas
    this.bossRound = isBossRound(n)
    if (this.bossRound && this.gasRound) this.nextGas++ // not both at once
    if (this.bossRound) this.gasRound = false
    let q: ZombieKind[] = this.gasRound ? gasMakeup(waveSize(n), Math.random) : waveMakeup(n)
    if (this.bossRound) q = bossMakeup(q)
    if (this.mass) q = massMakeup(q, massSize(n))
    this.queue = q
    this.called.length = 0
    this.left = q.length
    // First four silhouettes enter down the two open lanes from the fog.
    if (this.mass && n === 1) {
      for (const [x, z] of [[-3.1, -33], [-2.9, -36], [1.35, -38], [2.2, -40]]) {
        const i = q.indexOf('shambler')
        if (i < 0 || !this.admit(x, z, z === -33 ? 'zombie_ww_a' : undefined)) break
        q.splice(i, 1)
        this.left--
      }
    }
    this.inBreak = false
    this.spawnT = 0
    this.onEvent?.({ type: 'wave', n, big, gas: this.gasRound, boss: this.bossRound })
    bus.emit('waveStart', { n, big, gas: this.gasRound })
  }

  private spawnOne(): void {
    const kind = this.queue[0]
    const z = this.take(kind)
    if (!z) return
    this.queue.shift()
    // from the fog, spread along the line, a little bunched toward the defenders
    const d = this.defenders.filter((q) => q.alive)
    const near = d.length ? d[(Math.random() * d.length) | 0].pos.x : 0
    let x = THREE.MathUtils.clamp(near * 0.5 + (Math.random() - 0.5) * 80, T.x0 + 4, T.x1 - 4)
    // only in front of the parts of the line that are open (gates, Step 22)
    if (this.limits && !this.limits.spanAt(x)) x = this.limits.spawnX(Math.random())
    // just inside the fog's reach: about a minute's shamble from the parapet
    const sd = this.mass ? MASS_SWARM.spawnDist : WAVES.spawnDist
    const zz = -sd[0] - Math.random() * (sd[1] - sd[0])
    z.pack = null
    this.goals.delete(z)
    this.behind.delete(z)
    this.inside.delete(z)
    hops.delete(z)
    this.tracked.add(z)
    // called by a scream (Step 50): out of the fog behind the Howler, already coming for the player
    if (this.called.length) {
      const c = this.called.shift()!
      this.put(z, THREE.MathUtils.clamp(c.x + (Math.random() - 0.5) * 16, T.x0 + 4, T.x1 - 4), Math.min(c.z - 15, -WAVES.spawnDist[0]) - Math.random() * 8, 0)
      z.heardS = 1; z.heardAt = this.time; z.heardX = c.px; z.heardZ = c.pz
      return
    }
    // the Howler walks alone, straight out of the fog in front
    if (kind === 'howler' || kind === 'stalker') { this.put(z, x, zz, 0); return }
    // Massive Swarm: round both ends of the line, and from behind once the support line is open
    if (this.mass) {
      const from = massFrom(Math.random(), !!this.limits?.isOpen('support'))
      if (from === 'flank') {
        // enter opposite the two gaps in the yard perimeter
        const side = Math.random() < 0.5 ? -1 : 1, fx = side * (39 + Math.random() * 10)
        this.put(z, fx, -14.65 + Math.random() * 3, -side * Math.PI / 2)
        return
      }
      if (from === 'behind') {
        this.put(z, NET.breach.x + (Math.random() - 0.5) * 24, NET.support.z + 32 + Math.random() * 12, Math.PI)
        this.behind.add(z)
        return
      }
    }
    // someone's holed up in the ruined farm: most come out of the fog all round it instead
    if (!this.mass && this.ruinHot && Math.random() < RUIN.aroundShare) {
      const [rx, rz] = aroundRuin(Math.random(), Math.random())
      this.put(z, rx, rz, Math.atan2((RUIN.x0 + RUIN.x1) / 2 - rx, (RUIN.z0 + RUIN.z1) / 2 - rz))
      return
    }
    // once the support line is open, some come from behind, making for the breach in its back wall
    if (!this.mass && this.limits?.isOpen('support') && Math.random() < NET.behind) {
      this.put(z, NET.breach.x + (Math.random() - 0.5) * 24, NET.support.z + 32 + Math.random() * 12, Math.PI)
      this.behind.add(z)
      return
    }
    // packs (Step 48): join the pack coming out of the fog, in its place behind the leader, while there's room
    const pk = this.spawning
    const lead = pk && pk.left > 0 ? this.leaderOf(pk) : null
    if (pk && lead && lead.state === 'advance' && lead.pos.z < T.front - (this.mass ? 38 : 20)) {
      const [sx, sz] = slotAt(pk.members.length, lead.pos.x, lead.pos.z, lead.heading)
      this.put(z, THREE.MathUtils.clamp(sx, T.x0 + 2, T.x1 - 2), sz, lead.heading)
      pk.members.push(z); pk.left--; z.pack = pk
      const g = this.goals.get(lead)
      if (g) this.goals.set(z, { i: g.i, t: 0 })
      return
    }
    this.spawning = { members: [z], left: packSize(Math.random(), this.queue.length + 1) - 1 }
    z.pack = this.spawning
    this.put(z, x, zz, 0)
    if (this.barricades) {
      const i = pickBarricade(x, this.barricades.xs, Math.random())
      if (i >= 0) this.goals.set(z, { i, t: 0 })
    }
  }

  /** A pack's leader: its first member still alive and still in it. */
  private leaderOf(pk: { members: Zombie[] }): Zombie | null {
    for (const m of pk.members) if (m.alive && m.pack === pk) return m
    return null
  }
  /** z's leader if z follows one (null if it leads or walks alone), and its place in the pack. */
  private follows(z: Zombie): { lead: Zombie; rank: number } | null {
    const pk = z.pack
    if (!pk) return null
    let rank = 0, lead: Zombie | null = null
    for (const m of pk.members) {
      if (!m.alive || m.pack !== pk) continue
      if (!lead) { lead = m; if (m === z) return null; continue }
      rank++
      if (m === z) return { lead, rank }
    }
    return null
  }

  /** Put a zombie down for this round: tougher as the rounds go on (rules/rounds.ts healthMul). */
  private put(z: Zombie, x: number, zz: number, heading: number): void {
    z.place(x, zz, heading)
    z.hp = Math.round(z.hp * healthMul(this.wave))
    // from its round, the tank comes armoured (the Brute, Step 54)
    if (z.kind === 'tank') z.setBrute(this.wave >= ROUNDS.specials.brute.from && Math.random() < ROUNDS.specials.brute.share)
    this.howls.delete(z)
    this.burst.delete(z)
    this.stalks.delete(z)
  }

  update(dt: number, cam: THREE.Camera): void {
    this.time += dt
    // ---- waves (Last Stand: a steady flow, Step 56)
    if (this.flow) {
      this.spawnT -= dt
      if (this.spawnT <= 0) {
        const g = this.flow.gap()
        if (g === Infinity) this.spawnT = 1
        else if (this.aliveCount < maxAliveFor(this.wave, this.maxAlive)) {
          if (!this.queue.length) this.queue = this.flow.batch()
          this.spawnOne()
          this.spawnT = g
        }
      }
      this.left = 0
    } else if (this.inBreak) {
      this.breakT -= dt
      if (this.breakT <= 0) this.startWave()
    } else {
      this.spawnT -= dt
      if (this.queue.length && !this.hold && this.spawnT <= 0 && this.aliveCount < (this.mass ? this.maxAlive : maxAliveFor(this.wave, this.maxAlive))) {
        this.spawnOne()
        this.spawnT = this.mass ? MASS_SWARM.gap : isBig(this.wave) ? WAVES.bigGap : WAVES.spawnGap[0] + Math.random() * (WAVES.spawnGap[1] - WAVES.spawnGap[0])
      }
      if (!this.queue.length && this.aliveCount === 0 && !this.bossUp?.() && !(this.more?.() ?? 0)) {
        this.inBreak = true
        this.breakT = WAVES.breakSec
        if (this.gasRound) this.nextGas = nextGasRound(this.wave, Math.random())
        this.onEvent?.({ type: 'clear', n: this.wave, breakSec: this.breakT, gas: this.gasRound })
        bus.emit('waveEnd', { n: this.wave, breakSec: this.breakT })
      }
    }

    // ---- blows landing
    for (const [z, b] of this.blows) {
      b.t -= dt
      if (b.t > 0) continue
      this.blows.delete(z)
      const t = b.target
      if (z.alive && t.alive && Math.hypot(t.pos.x - z.pos.x, t.pos.z - z.pos.z) < 1.5) t.hurt(blowDamage(z.kind, z.crawling), z.pos)
    }

    // ---- each zombie's mind
    const sep = this.sep
    sep.length = 0
    for (const z of this.all) if (z.alive) sep.push({ x: z.pos.x, z: z.pos.z, r: z.kind === 'tank' ? 0.45 : 0.32 })
    let si = 0
    for (const z of this.all) {
      if (!z.c.root.visible) continue
      if (this.grapple?.z===z && (!z.alive || z.stun>0 || z.crawling)) this.releaseGrab()
      if(this.grapple?.second===z && (!z.alive || z.stun>0 || z.crawling)){
        z.endGrab()
        this.grapple.second=undefined
      }
      if (z.alive) {
        const self=sep[si++]
        if (this.grapple?.z===z) this.biteDefender(z,dt)
        else if(this.grapple?.second===z){
          const p=this.flank(this.grapple.victim)
          const dx=p.x-z.pos.x,dz=p.z-.72-z.pos.z
          const step=Math.min(1,dt*3/Math.max(.01,Math.hypot(dx,dz)))
          z.pos.x+=dx*step;z.pos.z+=dz*step
          z.pos.y=groundAt(z.pos.x,z.pos.z)
          z.heading=Math.atan2(p.x-z.pos.x,p.z-z.pos.z)
          z.swing=0
          z.body.play('Idle_Loop',.18)
        } else this.think(z, dt, self, sep)
      }
      if (z.kind === 'gasbag' && !this.burst.has(z)) this.gasbag(z)
      const px=z.pos.x, pz=z.pos.z
      z.update(dt, cam, this.mass)
      const grip=this.grapple
      if(grip && (grip.z===z || grip.second===z) && grip.reach>0){
        const chest=grip.second===z ? this.flank(grip.victim)
          : grip.victim.chestPosition?.(this.bitePoint) ?? this.bitePoint.copy(grip.victim.pos).setY(grip.victim.pos.y+1.3)
        feeding(z.body,grip.reach,chest,grip.second===z)
      }
      if(this.mass && z.alive) this.yard?.slide(z.pos,px,pz)
      if (!z.alive) {
        if (this.tracked.delete(z)) { this.left--; this.killed++; this.onEvent?.({ type: 'kill', z }) }
        if (z.deadT > 1.2 && z.deadT - dt <= 1.2) this.gore.bloodPool(z.pos.x, z.pos.z)
        if (this.mass && this.settled && z.deadT>8) {
          this.settled(z.pos.x,z.pos.z,z.heading)
          z.c.root.visible=false
        } else if (z.deadT > 10) z.sink(dt)
      }
    }
  }

  /** A sound (a `noise` event, Step 47): every advancing zombie in reach turns toward it if it's louder (where that
   *  zombie stands) than what it last heard, faded. Below the parapet the walls take some off the radius. */
  hear(n: { at: { x: number; y: number; z: number }; radius: number; loudness: number; source: string }): void {
    if (HEARING.ignore.includes(n.source)) return
    const below = n.at.z > T.front && n.at.y < T.step + 0.6
    const r = heardRadius(n.radius, below)
    for (const z of this.all) {
      if (!z.alive || !z.c.root.visible || z.state !== 'advance') continue
      const s = heardStrength(r, n.loudness, n.at.x - z.pos.x, n.at.z - z.pos.z)
      if (s <= 0 || !louder(fadedStrength(z.heardS, this.time - z.heardAt), s)) continue
      z.heardS = s; z.heardAt = this.time; z.heardX = n.at.x; z.heardZ = n.at.z
    }
    // a pack whose leader heard it loud pulls the packs near it along (Step 48)
    const loud: Zombie[] = [], leaders: Zombie[] = []
    for (const z of this.all) {
      if (!z.alive || !z.pack || this.leaderOf(z.pack) !== z) continue
      leaders.push(z)
      if (z.heardAt === this.time && z.heardS >= PACKS.loud) loud.push(z)
    }
    for (const a of loud) for (const b of leaders) {
      if (b === a || b.state !== 'advance' || Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) > PACKS.pull) continue
      if (!louder(fadedStrength(b.heardS, this.time - b.heardAt), a.heardS)) continue
      b.heardS = a.heardS; b.heardAt = this.time; b.heardX = a.heardX; b.heardZ = a.heardZ
    }
  }

  /** Steering and attacking for one zombie. */
  private think(z: Zombie, dt: number, me: { x: number; z: number; r: number }, sep: { x: number; z: number; r: number }[]): void {
    const p = z.pos
    // dawn in Last Stand: back into the fog, and gone once it has swallowed them (not a kill)
    if (this.retreat > 0 && z.state === 'advance' && !z.pinning && p.z < T.front - 3 && !this.inside.has(z) && !this.behind.has(z)) {
      z.steerX = 0; z.steerZ = -1; z.slow = this.retreat; z.pack = null
      if (p.z < -WAVES.spawnDist[0]) { this.tracked.delete(z); z.alive = false; z.deadT = 999; z.c.root.visible = false }
      return
    }
    // nearest defender (the player is a bit more tempting)
    let tgt: Defender | null = null, best = Infinity
    for (const d of this.defenders) {
      if (!d.alive) continue
      const dist = Math.hypot(d.pos.x - p.x, d.pos.z - p.z) * (d.lure ? 1 / d.lure : 1)
      if (dist < best) { best = dist; tgt = d }
    }

    // sight (Step 46): a zombie that sees the player remembers where for a while
    const s = this.sight
    if (s && z.state === 'advance' && canSee(p.x, p.z, z.heading, s.x, s.z, s.range)) { z.aware = SIGHT.memory; z.seenX = s.x; z.seenZ = s.z }
    else if (z.aware > 0) z.aware = Math.max(0, z.aware - dt)
    let fol: { lead: Zombie; rank: number } | null = null
    const hearing = z.heardS > 0 && this.time - z.heardAt < HEARING.memory
    if (hearing && Math.hypot(z.heardX - p.x, z.heardZ - p.z) < HEARING.arrive) z.heardS = 0 // found the place: listens again
    const knows = hearing || z.aware > 0 || (this.lineRange > 0 && p.z > T.front - this.lineRange) || !!tgt && !tgt.player && best < 6

    if (z.brute && this.charge(z, dt, tgt)) return
    if (z.kind === 'stalker' && (z.state === 'advance' || this.stalks.get(z)?.phase === 'leap' || z.pinning) && !this.inside.has(z) && this.stalker(z, dt, me, sep)) return
    if (z.kind === 'howler' && z.state === 'advance' && !this.inside.has(z) && this.howler(z, dt, tgt, me, sep)) return
    if (z.state === 'climb' && hops.has(z)) {
      // clambering over the rubble of a breach into the ruin
      const h = hops.get(z)!
      h.t += dt * (z.kind === 'runner' ? 1.5 : z.kind === 'tank' ? 0.8 : z.crawling ? 0.6 : 1)
      const u = Math.min(1, h.t / RUIN.hopTime)
      const x = THREE.MathUtils.lerp(h.x0, h.x1, u), zz = THREE.MathUtils.lerp(h.z0, h.z1, u)
      p.set(x, groundAt(x, zz) + Math.sin(u * Math.PI) * 1.65, zz)
      z.heading = Math.atan2(h.x1 - h.x0, h.z1 - h.z0)
      if (u >= 1) { z.state = 'advance'; z.manual = false; hops.delete(z); this.inside.add(z) }
      return
    }
    if (z.state === 'advance' && !this.behind.has(z) && (this.inside.has(z) || (tgt && inRuin(tgt.pos.x, tgt.pos.z)))) { this.inRuinChase(z, tgt, best, me, sep); return }
    if (z.state === 'advance' && this.behind.has(z)) {
      // from behind: across the open ground to the breach, then down into the support trench
      const bx = NET.breach.x, bz = NET.support.z + NET.half + 0.9
      let dx = bx - p.x, dz = bz - p.z
      const dist = Math.hypot(dx, dz)
      const [sx, szz] = separate(me, sep, 1.5)
      dx = dx / (dist || 1) + sx * 0.6 + weave(this.time, z.seed, dist > 10 ? 0.25 : 0.02); dz = dz / (dist || 1) + szz * 0.6
      const l = Math.hypot(dx, dz) || 1
      z.steerX = dx / l; z.steerZ = dz / l; z.slow = 1
      if (dist < 0.9) {
        z.state = 'climb'
        z.manual = true
        climbs.set(z, { t: 0, x: p.x, z0: p.z, y0: p.y, k: 1.3, down: true })
      }
      return
    }
    if (z.state === 'advance' && tgt && tgt.pos.z < T.front - 0.6 && best < 35 && (!tgt.player || z.aware > 0)) {
      // the target is out in no-man's-land (went over the top): go straight for them and attack in the open
      let dx = tgt.pos.x - p.x, dz = tgt.pos.z - p.z
      const dist = Math.hypot(dx, dz)
      const [sx, szz] = separate(me, sep, 1.2)
      dx = dx / (dist || 1) + sx; dz = dz / (dist || 1) + szz
      { const [kx, kz, ks] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz; dx += ks * 0.5 }
      const l = Math.hypot(dx, dz) || 1
      z.steerX = dx / l
      z.steerZ = dz / l
      z.slow = dist < 0.9 ? 0 : 1
      for (const wz of T.wire) if (Math.abs(p.z - wz) < 0.9 && !z.crawling && dist > 0.9) z.slow = z.kind === 'tank' ? ZOMBIES.wireSlow.tank : ZOMBIES.wireSlow.normal
      if (dist < 1.15 && z.hitCooldown <= 0 && z.swing <= 0) {
        z.attack()
        z.hitCooldown = ZOMBIES.hitEvery[z.kind]
        this.blows.set(z, { t: 0.38, target: tgt })
      }
      // carried up against the parapet by the chase: climb in as usual
      if (p.z > T.front - 1.25 && tgt.pos.z > T.front - 3) {
        z.state = 'climb'
        z.manual = true
        climbs.set(z, { t: 0, x: p.x, z0: p.z, y0: p.y, k: this.barricades ? BARRICADE.wallClimb : 1 })
      }
    } else if (z.state === 'advance' && z.aware <= 0 && p.z < T.front - PACKS.breakAt && (fol = this.follows(z))) {
      // in a pack (Step 48): keep to its place behind the leader, at the leader's pace
      const L = fol.lead
      const [tx, tz] = slotAt(fol.rank, L.pos.x, L.pos.z, L.heading)
      const ox = tx - p.x, oz = tz - p.z
      const d = Math.hypot(ox, oz)
      const k = Math.min(1, d / 1.5)
      let dx = L.steerX * (1 - k * 0.6) + (ox / (d || 1)) * k, dz = L.steerZ * (1 - k * 0.6) + (oz / (d || 1)) * k
      const [sx, szz] = separate(me, sep, 1.2)
      dx += sx; dz += szz
      { const [kx, kz, ks] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz; dx += ks * 0.5 }
      const l = Math.hypot(dx, dz) || 1
      z.steerX = dx / l; z.steerZ = dz / l
      z.slow = followPace(d, L.speed * L.slow, z.speed)
      for (const wz of T.wire) if (Math.abs(p.z - wz) < 0.9 && !z.crawling) z.slow *= z.kind === 'tank' ? ZOMBIES.wireSlow.tank : ZOMBIES.wireSlow.normal
      const g = this.goals.get(z), lg = this.goals.get(L)
      if (g && lg) g.i = lg.i
    } else if (z.state === 'advance' && hearing && z.heardS > 0 && z.aware <= 0 && z.heardZ < T.front - 2) {
      // heard something out in the open (Step 47): go and see what it was
      let dx = z.heardX - p.x, dz = z.heardZ - p.z
      const dist = Math.hypot(dx, dz)
      const [sx, szz] = separate(me, sep, 1.5)
      dx = dx / (dist || 1) + sx + weave(this.time, z.seed, 0.2); dz = dz / (dist || 1) + szz
      { const [kx, kz, ks] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz; dx += ks * 0.5 }
      const l = Math.hypot(dx, dz) || 1
      z.steerX = dx / l; z.steerZ = dz / l
      z.slow = 1
      for (const wz of T.wire) if (Math.abs(p.z - wz) < 0.9 && !z.crawling) z.slow = z.kind === 'tank' ? ZOMBIES.wireSlow.tank : ZOMBIES.wireSlow.normal
      if (p.z > T.front - 1.25) { z.state = 'climb'; z.manual = true; climbs.set(z, { t: 0, x: p.x, z0: p.z, y0: p.y, k: this.barricades ? BARRICADE.wallClimb : 1 }) }
    } else if (z.state === 'advance') {
      // head for the trench in front of the target (or for its barricade), weaving, kept apart from the others
      const goal = this.barricades ? this.goals.get(z) : undefined
      // a sound in the trench (Step 47): make for the barricade nearest it, while still out in the open
      if (goal && hearing && z.heardS > 0 && p.z < T.front - 6) {
        let bi = goal.i, bd = Infinity
        this.barricades!.xs.forEach((x, i) => { const d = Math.abs(x - z.heardX); if (d < bd) { bd = d; bi = i } })
        goal.i = bi
      }
      const bx = goal ? this.barricades!.xs[goal.i] : 0
      const aimX = goal ? bx : tgt && (!tgt.player || z.aware > 0) ? tgt.pos.x + Math.sin(z.seed * 40) * (Math.abs(p.z) > 25 ? 10 : 2) : p.x
      let dx = THREE.MathUtils.clamp((aimX - p.x) * (goal ? 0.12 : 0.08), -0.6, 0.6) + weave(this.time, z.seed, goal && p.z > -12 ? 0.05 : 0.3)
      let dz = 1
      const [sx, szz] = separate(me, sep, 1.5)
      dx += sx; dz += szz
      { const [kx, kz, ks] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz; dx += ks } // round the ruined farm, not through it
      const [dn, dslow] = this.defences ? this.defences(p.x, p.z) : [0, 1] // Step 80: round sandbag walls, slowed in wire belts
      dx += dn
      const l = Math.hypot(dx, dz) || 1
      z.steerX = dx / l
      z.steerZ = dz / l
      // barbed wire: slows walkers (they snag and tear through), crawlers slip under
      z.slow = 1
      for (const wz of T.wire) {
        if (Math.abs(p.z - wz) < 0.9 && !z.crawling) {
          z.slow = z.kind === 'tank' ? ZOMBIES.wireSlow.tank : ZOMBIES.wireSlow.normal
          z.flinch = Math.max(z.flinch, 0.35) // tugging at the wire
        }
      }
      z.slow *= dslow
      if (!knows) z.slow *= SIGHT.shuffle // seen and heard no one: a slow shuffle toward the trench (Step 46)
      if (goal && p.z > T.front - 1.4) {
        // at the barricade's foot: shuffle along to it, then start pulling the bags off
        if (Math.abs(p.x - bx) > 0.55) { z.steerX = Math.sign(bx - p.x); z.steerZ = 0; z.slow = 0.6 }
        else { z.state = 'tear'; goal.t = 0; z.steerX = 0; z.steerZ = 0 }
        return
      }
      // reached the parapet: climb over (with barricades about, slowly: the barricades are the way in)
      if (p.z > T.front - 1.25) {
        z.state = 'climb'
        z.manual = true
        climbs.set(z, { t: 0, x: p.x, z0: p.z, y0: p.y, k: this.barricades ? BARRICADE.wallClimb : 1 })
      }
    } else if (z.state === 'tear') {
      // pulling sandbags off a barricade, one layer at a time; through the gap once it's down.
      // Someone standing right behind it gets a swipe instead.
      const goal = this.goals.get(z)
      z.steerX = 0; z.steerZ = 0; z.slow = 0
      z.heading = 0
      if (!goal || !this.barricades) { z.state = 'advance'; return }
      if (tgt && best < 1.7 && z.hitCooldown <= 0 && z.swing <= 0) {
        z.attack()
        z.hitCooldown = ZOMBIES.hitEvery[z.kind]
        this.blows.set(z, { t: 0.38, target: tgt })
        return
      }
      goal.t += dt
      if (this.barricades.broken(goal.i)) {
        z.state = 'climb'
        z.manual = true
        climbs.set(z, { t: 0, x: p.x, z0: p.z, y0: p.y, k: BARRICADE.gapClimb })
        this.goals.delete(z)
      } else if (goal.t >= tearTime(z.crawling ? 'crawler' : z.kind)) {
        goal.t = 0
        if (z.swing <= 0) z.attack()
        this.barricades.tear(goal.i)
      }
    } else if (z.state === 'climb' && climbs.get(z)?.down) {
      // down the collapsed earth into the support trench
      const c = climbs.get(z)!
      c.t += dt * c.k
      const u = Math.min(1, c.t / 1.2)
      p.set(THREE.MathUtils.lerp(c.x, NET.breach.x, u), THREE.MathUtils.lerp(c.y0, NET.floor, u * u), THREE.MathUtils.lerp(c.z0, NET.support.z, u))
      z.heading = Math.PI
      if (u >= 1) { z.state = 'path'; z.manual = false; climbs.delete(z); this.behind.delete(z) }
    } else if (z.state === 'climb' && climbs.get(z)?.out) {
      // out of the fire trench over the sandbags, after someone in no-man's-land (Step 49)
      const c = climbs.get(z)!
      c.t += dt * c.k * (z.kind === 'runner' ? 1.5 : 1)
      const u = Math.min(1, c.t / 1.6)
      const topY = T.parapet + 0.1, endZ = T.front - 1.2
      const y = u < 0.6 ? THREE.MathUtils.lerp(c.y0, topY, Math.sin((u / 0.6) * Math.PI / 2)) : THREE.MathUtils.lerp(topY, groundAt(c.x, endZ), ((u - 0.6) / 0.4) ** 2)
      p.set(c.x, y, THREE.MathUtils.lerp(c.z0, endZ, u))
      z.heading = Math.PI
      if (u >= 1) { z.state = 'advance'; z.manual = false; climbs.delete(z); z.aware = SIGHT.memory; this.goals.delete(z) }
    } else if (z.state === 'path') {
      this.followNet(z, tgt, me, sep, dt)
    } else if (z.state === 'climb') {
      const c = climbs.get(z)!
      c.t += dt * c.k * (z.kind === 'runner' ? 1.6 : z.crawling ? 0.6 : 1)
      const u = Math.min(1, c.t / 1.3)
      // up onto the sandbags, then drop down onto the fire step
      const topY = T.parapet + 0.1
      const zz = THREE.MathUtils.lerp(c.z0, T.front + 0.35, u)
      const y = u < 0.55 ? THREE.MathUtils.lerp(c.y0, topY, Math.sin((u / 0.55) * Math.PI / 2)) : THREE.MathUtils.lerp(topY, T.step, ((u - 0.55) / 0.45) ** 2)
      p.set(c.x, y, zz)
      z.heading = 0
      if (u >= 1) { z.state = 'trench'; z.manual = false; climbs.delete(z) }
    } else {
      // in the trench: go for the target along the line (the walls keep them inside)
      if (!tgt) { z.steerX = 0; z.steerZ = 0; return }
      let tx = tgt.pos.x, tz = THREE.MathUtils.clamp(tgt.pos.z, T.front + 0.25, T.back - 0.25)
      // the target has gone over the top (Step 49): to the front wall below them, then up and out, slowly
      if (tgt.pos.z < T.front - 3) {
        tx = THREE.MathUtils.clamp(tgt.pos.x, p.x - 6, p.x + 6); tz = T.front + 0.3
        if (p.z < T.front + 0.9 && Math.abs(p.x - tx) < 1.5 && !z.crawling) {
          z.state = 'climb'; z.manual = true
          climbs.set(z, { t: 0, x: p.x, z0: p.z, y0: p.y, k: 0.55, out: true })
          return
        }
      }
      // the target has gone back up the communication trench: follow it in
      if (tgt.pos.z > T.back + 0.2 && this.limits?.isOpen('support')) {
        tx = NET.comm[0][0]; tz = T.back - 0.4
        if (Math.abs(p.x - tx) < 0.6) { z.state = 'path'; return }
      }
      let dx = tx - p.x, dz = tz - p.z
      const dist = Math.hypot(tgt.pos.x - p.x, tgt.pos.z - p.z)
      const [sx, szz] = separate(me, sep, 1.2)
      dx = dx / (dist || 1) + sx; dz = dz / (dist || 1) + szz
      const l = Math.hypot(dx, dz) || 1
      z.steerX = dx / l
      z.steerZ = dz / l
      z.slow = dist < 0.9 ? 0 : 1
      // keep inside the trench
      p.z = THREE.MathUtils.clamp(p.z, T.front + 0.25, T.back - 0.25)
      const span = this.limits?.spanAt(p.x)
      p.x = THREE.MathUtils.clamp(p.x, (span ? span[0] : T.x0) + 0.4, (span ? span[1] : T.x1) - 0.4)
      p.y = groundAt(p.x, p.z)
      // hit when close (from the parapet the player on the fire step is in reach too)
      if (dist < 1.15 && z.hitCooldown <= 0 && z.swing <= 0) {
        z.attack()
        z.hitCooldown = ZOMBIES.hitEvery[z.kind]
        // the blow lands part-way through the swing
        this.blows.set(z, { t: 0.38, target: tgt })
      }
    }
  }

  /** The Howler (Step 50): hang back out in the open, `HOWLER.keep` m from the player, side-stepping; when it sees
   *  them, stand and scream. False once it has screamed its fill (or there's no one): it comes in like the rest. */
  private howler(z: Zombie, dt: number, tgt: Defender | null, me: { x: number; z: number; r: number }, sep: { x: number; z: number; r: number }[]): boolean {
    let h = this.howls.get(z)
    if (!h) { h = { cool: 2 + Math.random() * 3, n: 0 }; this.howls.set(z, h) }
    const P = this.defenders.find((d) => d.player && d.alive) ?? tgt
    const p = z.pos
    if (!P) return false
    h.cool -= dt
    let dx = P.pos.x - p.x, dz = P.pos.z - p.z
    const d = Math.hypot(dx, dz) || 1
    dx /= d; dz /= d
    if (z.howl > 0) {
      // screaming: stand, face them
      z.steerX = dx; z.steerZ = dz; z.slow = 0
      return true
    }
    if (h.n >= HOWLER.screams) return false
    if (h.cool <= 0 && z.aware > 0 && d < HOWLER.keep[1] + 12) {
      this.scream(z, P.pos.x, P.pos.z)
      h.cool = HOWLER.every; h.n++
      z.steerX = dx; z.steerZ = dz; z.slow = 0
      return true
    }
    const mv = howlerMove(d)
    let sx = dx, sz = dz, slow = 1
    if (mv === 'back') { sx = -dx; sz = -dz; slow = 0.8 }
    else if (mv === 'hold') {
      // side-step across their front, turning now and then
      const side = Math.sin(this.time * 0.35 + z.seed * 9) > 0 ? 1 : -1
      sx = -dz * side + dx * 0.15; sz = dx * side + dz * 0.15; slow = 0.45
    }
    const [ex, ez] = separate(me, sep, 1.5)
    sx += ex * 0.6 + weave(this.time, z.seed, 0.15); sz += ez * 0.6
    { const [kx, kz, ks] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz; sx += ks * 0.5 }
    const l = Math.hypot(sx, sz) || 1
    z.steerX = sx / l; z.steerZ = sz / l
    z.slow = slow
    for (const wz of T.wire) if (Math.abs(p.z - wz) < 0.9) z.slow *= ZOMBIES.wireSlow.normal
    // never into the trench while it hangs back, and inside the open stretch of the line
    p.z = Math.min(p.z, T.front - 4)
    const span = this.limits?.spanAt(p.x)
    if (span) p.x = THREE.MathUtils.clamp(p.x, span[0] + 2, span[1] - 2)
    return true
  }

  /** The Brute's charge (Step 54): in the open it charges its barricade (one hit breaks it); in the trench, whoever
   *  it's after along the line. Roars first; runs straight; a hit knocks the player down; a wall dazes it. True while
   *  it's charging, winding up or dazed (the rest of its mind waits). */
  private charge(z: Zombie, dt: number, tgt: Defender | null): boolean {
    const C = BRUTE.charge, p = z.pos
    z.chargeCool -= dt
    const ch = z.charge
    if (!ch) {
      if (z.chargeCool > 0 || z.crawling || z.stun > 0 || z.manual) return false
      let tx = 0, tz = 0, clear = false
      if (z.state === 'advance' && this.barricades) {
        const g = this.goals.get(z)
        if (!g || this.barricades.broken(g.i)) return false
        tx = this.barricades.xs[g.i]; tz = T.front - 0.9; clear = Math.abs(tx - p.x) < 3
      } else if (z.state === 'trench' && tgt) {
        tx = tgt.pos.x; tz = p.z; clear = Math.abs(tgt.pos.z - p.z) < 0.9 && tgt.pos.z > T.front && tgt.pos.z < T.back
      } else return false
      const d = Math.hypot(tx - p.x, tz - p.z)
      if (!startCharge(d, z.chargeCool, clear)) return false
      z.charge = { phase: 'roar', t: C.roar, dx: (tx - p.x) / d, dz: (tz - p.z) / d, run: 0 }
      bus.emit('roar', { at: { x: p.x, y: p.y + 1.8, z: p.z } })
    }
    const c = z.charge!
    if (c.phase === 'roar') {
      // stands, rears up and roars, facing where it will go
      c.t -= dt
      z.steerX = c.dx; z.steerZ = c.dz; z.slow = 0
      z.howl = Math.max(z.howl, 0.4)
      if (c.t <= 0) { c.phase = 'run'; z.manual = true }
      return true
    }
    if (c.phase === 'daze') {
      c.t -= dt
      z.steerX = 0; z.steerZ = 0; z.slow = 0
      if (c.t <= 0) { z.charge = null; z.chargeCool = C.cool }
      return true
    }
    // the run
    const step = C.speed * dt
    p.x += c.dx * step; p.z += c.dz * step; c.run += step
    p.y = groundAt(p.x, p.z)
    z.heading = Math.atan2(c.dx, c.dz)
    const end = (daze: boolean) => { z.manual = false; if (daze) { c.phase = 'daze'; c.t = C.daze; z.flinch = 1 } else { z.charge = null; z.chargeCool = C.cool } }
    // someone in the way: knocked flying
    for (const d of this.defenders) {
      if (!d.alive || Math.hypot(d.pos.x - p.x, d.pos.z - p.z) > 1.1 || Math.abs(d.pos.y - p.y) > 1.6) continue
      d.hurt(C.damage, p)
      if (d.player) bus.emit('knocked', { secs: C.knock })
      end(false)
      return true
    }
    if (z.state === 'advance') {
      if (p.z >= T.front - 1.25) {
        // into the parapet: through its barricade if it's there, else into the sandbags, dazed
        const g = this.goals.get(z)
        if (g && this.barricades && Math.abs(this.barricades.xs[g.i] - p.x) < 2) {
          for (let k = 0; k < 12 && !this.barricades.broken(g.i); k++) this.barricades.tear(g.i)
          bus.emit('noise', { at: { x: p.x, y: p.y, z: p.z }, radius: 40, loudness: 0.6, source: 'smash' })
          p.z = T.front - 1.25
          end(false)
        } else { p.z = T.front - 1.3; end(true) }
        return true
      }
    } else {
      // in the trench: the walls, and the ends of the open stretch
      const span = this.limits?.spanAt(p.x)
      const x0 = (span ? span[0] : T.x0) + 0.4, x1 = (span ? span[1] : T.x1) - 0.4
      if (p.x < x0 || p.x > x1 || p.z < T.front + 0.25 || p.z > T.back - 0.25) {
        p.x = THREE.MathUtils.clamp(p.x, x0, x1); p.z = THREE.MathUtils.clamp(p.z, T.front + 0.25, T.back - 0.25)
        end(true)
        return true
      }
    }
    if (c.run >= C.range) end(false)
    return true
  }

  /** The Stalker (Step 53): circles out in the fog, rushes in, growls, and pounces on the player; aimed at, it jinks
   *  sideways. False when there's no player to stalk (it hunts like the rest). */
  private stalker(z: Zombie, dt: number, me: { x: number; z: number; r: number }, sep: { x: number; z: number; r: number }[]): boolean {
    const P = this.defenders.find((d) => d.player && d.alive)
    const p = z.pos
    if (z.crawling && !z.pinning) return false // legs shot off: it drags itself like any other
    let s = this.stalks.get(z)
    if (!s) { s = { phase: 'circle', t: circleFor(Math.random()), side: Math.random() < 0.5 ? -1 : 1, dodge: 0, dside: 1, cool: 0, growled: false, ax: 0, ay: 0, az: 0, u: 0 }; this.stalks.set(z, s) }
    if (s.phase === 'pin') {
      // on top of the player: stays with them until thrown off (game.ts calls throwOff) or shot
      if (!P) { this.throwOff(z); return false }
      const fx = this.aim?.dx ?? 0, fz = this.aim?.dz ?? -1
      p.set(P.pos.x + fx * 0.75, P.pos.y + 0.35, P.pos.z + fz * 0.75) // up on them, in their face
      z.heading = Math.atan2(P.pos.x - p.x, P.pos.z - p.z)
      z.steerX = 0; z.steerZ = 0
      return true
    }
    if (s.phase === 'leap') {
      s.u += dt / STALKER.leap
      const tx = P ? P.pos.x : s.ax, tz = P ? P.pos.z : s.az, ty = P ? P.pos.y : s.ay
      const mid = (s.ay + ty) / 2
      const [x, y, zz] = leapAt(s.u, s.ax, s.ay, s.az, tx, ty, tz, Math.max(STALKER.leapHeight, T.parapet + 0.5 - mid))
      p.set(x, y, zz)
      z.heading = Math.atan2(tx - s.ax, tz - s.az)
      if (s.u < 1) return true
      z.manual = false
      if (P && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 1.6 && Math.abs(P.pos.y - p.y) < 1.5) {
        s.phase = 'pin'; z.pinning = true; z.manual = true
        bus.emit('pinned', { at: { x: p.x, y: p.y, z: p.z } })
        return true
      }
      // missed: hunt on foot from wherever it landed
      s.phase = 'rush'
      if (p.z > T.front && p.z < T.back) z.state = 'trench'
      p.y = groundAt(p.x, p.z)
      return z.state === 'advance'
    }
    if (!P) return false
    let dx = P.pos.x - p.x, dz = P.pos.z - p.z
    const d = Math.hypot(dx, dz) || 1
    dx /= d; dz /= d
    let sx = dx, sz = dz, slow = 1
    if (s.phase === 'circle') {
      // round the player at its distance, side-on, in the fog
      s.t -= dt
      const [a, b] = STALKER.circle, want = (a + b) / 2
      const radial = d > b ? 1 : d < a ? -1 : (d - want) / (b - a)
      sx = -dz * s.side + dx * radial; sz = dx * s.side + dz * radial
      slow = 0.55
      if (s.t <= 0) s.phase = 'rush'
    } else {
      // the rush: straight in; the growl gives it away; then the pounce
      if (!s.growled && d < STALKER.growlAt) { s.growled = true; bus.emit('growl', { at: { x: p.x, y: p.y + 0.8, z: p.z } }) }
      if (d < STALKER.pounceAt && z.stun <= 0) {
        s.phase = 'leap'; s.u = 0; s.ax = p.x; s.ay = p.y; s.az = p.z
        z.manual = true
        return true
      }
    }
    // aimed at: jink sideways
    s.cool -= dt
    const a = this.aim
    if (s.dodge <= 0 && s.cool <= 0 && a && a.on && aimedAt(a.x, a.z, a.dx, a.dz, p.x, p.z)) { s.dodge = STALKER.dodge.time; s.cool = STALKER.dodge.cool; s.dside = Math.random() < 0.5 ? -1 : 1 }
    if (s.dodge > 0) {
      s.dodge -= dt
      sx = -dz * s.dside * 2 + sx * 0.3; sz = dx * s.dside * 2 + sz * 0.3
      slow = STALKER.dodge.speed / z.speed
    }
    const [ex, ez] = separate(me, sep, 1.2)
    sx += ex * 0.5; sz += ez * 0.5
    { const [kx, kz, ks] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz; sx += ks * 0.5 }
    const l = Math.hypot(sx, sz) || 1
    z.steerX = sx / l; z.steerZ = sz / l
    z.slow = slow
    for (const wz of T.wire) if (Math.abs(p.z - wz) < 0.9) z.slow *= 0.6 // low and thin: it slips through the wire
    // circling stays out in the open; the rush may come right up to the parapet
    if (s.phase === 'circle' || P.pos.z > T.back) p.z = Math.min(p.z, T.front - 3)
    else p.z = Math.min(p.z, T.front - 0.6)
    return true
  }

  /** The player threw the Stalker off (or went down): it lands on its back beside them, stunned, then hunts on foot. */
  throwOff(z: Zombie): void {
    const s = this.stalks.get(z)
    z.pinning = false
    z.manual = false
    if (s) { s.phase = 'rush'; s.growled = true }
    const P = this.defenders.find((d) => d.player)
    if (P) {
      let ox = z.pos.x - P.pos.x, oz = z.pos.z - P.pos.z
      const l = Math.hypot(ox, oz) || 1
      ox /= l; oz /= l
      z.pos.x = P.pos.x + ox * 1.3; z.pos.z = THREE.MathUtils.clamp(P.pos.z + oz * 1.3, T.front + 0.3, P.pos.z > T.back ? P.pos.z + 1.3 : T.back - 0.3)
    }
    z.pos.y = groundAt(z.pos.x, z.pos.z)
    if (z.pos.z > T.front && z.pos.z < T.back) z.state = 'trench'
    if (z.alive) z.knockDown(STALKER.pin.thrown)
  }

  /** The Gasbag (Step 51): it bursts when it dies, or when it gets right up to someone (and that kills it). */
  private gasbag(z: Zombie): void {
    if (z.alive) {
      let near = false
      for (const d of this.defenders) if (d.alive && Math.hypot(d.pos.x - z.pos.x, d.pos.z - z.pos.z) < GAS.reach && Math.abs(d.pos.y - z.pos.y) < 2) near = true
      if (!near) return
      z.damage('torso', 1e6, new THREE.Vector3(0, 0, 1), false)
    }
    this.burst.add(z)
    if (z.sacks) z.sacks.visible = false
    bus.emit('gasBurst', { at: { x: z.pos.x, y: z.pos.y, z: z.pos.z } })
  }

  /** A Howler screams: every pack in earshot turns to it, the player close by is stunned (game.ts, `howl`), and
   *  more come out of the fog behind it. */
  private scream(z: Zombie, px: number, pz: number): void {
    z.howl = HOWLER.scream
    const at = { x: z.pos.x, y: z.pos.y + 1.7, z: z.pos.z }
    bus.emit('howl', { at })
    bus.emit('noise', { at, radius: HOWLER.radius, loudness: HOWLER.loudness, source: 'howl' })
    const n = howlCalls(Math.random())
    const kinds: ZombieKind[] = []
    for (let i = 0; i < n; i++) { kinds.push(Math.random() < HOWLER.callRunners ? 'runner' : 'shambler'); this.called.push({ x: z.pos.x, z: z.pos.z, px, pz }) }
    this.queue.unshift(...kinds)
    this.left += n
  }

  /**
   * The ruined farm (Step 25): someone's inside, so get in (over the nearest breach in the walls, or through
   * the door if it's been cut open) and go for them; once in, stay inside the walls; if they leave, follow
   * them out through the door.
   */
  private inRuinChase(z: Zombie, tgt: Defender | null, best: number, me: { x: number; z: number; r: number }, sep: { x: number; z: number; r: number }[]): void {
    const p = z.pos
    const tIn = !!tgt && inRuin(tgt.pos.x, tgt.pos.z)
    let wx: number, wz: number
    if (this.inside.has(z)) {
      if (tIn) { wx = tgt!.pos.x; wz = tgt!.pos.z }
      else {
        const [ix, iz] = doorIn(), [ox, oz] = doorOut()
        const atDoor = Math.abs(p.x - ix) < 0.8 && p.z > iz - 0.4
        wx = atDoor ? ox : ix; wz = atDoor ? oz : iz
        if (p.z > RUIN.z1 + 0.5) this.inside.delete(z)
      }
    } else {
      // outside: to the nearer of the nearest breach and (if cut) the door
      const b = nearestBreach(p.x, p.z)
      const [ox, oz] = doorOut()
      const useDoor = this.limits?.isOpen('ruin') && Math.hypot(ox - p.x, oz - p.z) < Math.hypot(b.out[0] - p.x, b.out[1] - p.z)
      wx = useDoor ? ox : b.out[0]; wz = useDoor ? oz : b.out[1]
      if (Math.hypot(wx - p.x, wz - p.z) < 0.7) {
        if (useDoor) this.inside.add(z)
        else {
          z.state = 'climb'
          z.manual = true
          hops.set(z, { t: 0, x0: p.x, z0: p.z, x1: b.in[0], z1: b.in[1] })
          return
        }
      }
    }
    if (this.inside.has(z)) [wx, wz] = ruinWaypoint(p.x, p.z, wx, wz) // round by the doorways in the inside walls
    let dx = wx - p.x, dz = wz - p.z
    const d = Math.hypot(dx, dz) || 1
    const [sx, szz] = separate(me, sep, 1.1)
    dx = dx / d + sx * 0.6; dz = dz / d + szz * 0.6
    if (!this.inside.has(z)) { const [kx, kz] = skirtRuin(p.x, p.z); p.x = kx; p.z = kz }
    const l = Math.hypot(dx, dz) || 1
    z.steerX = dx / l; z.steerZ = dz / l
    const dist = tgt ? Math.hypot(tgt.pos.x - p.x, tgt.pos.z - p.z) : Infinity
    z.slow = dist < 0.9 ? 0 : 1
    if (this.inside.has(z)) { const [kx, kz] = keepInRuin(p.x, p.z); [p.x, p.z] = offInnerWalls(kx, kz) }
    if (tgt && dist < 1.15 && best < 40 && z.hitCooldown <= 0 && z.swing <= 0) {
      z.attack()
      z.hitCooldown = ZOMBIES.hitEvery[z.kind]
      this.blows.set(z, { t: 0.38, target: tgt })
    }
  }

  /** Each zombie's route through the trenches and when to work it out again (Step 49). */
  private paths = new Map<Zombie, { t: number; path: number[] }>()

  /** Through the trenches behind (Step 23; Step 49: the whole network and the dugout, routes worked out a few
   *  times a second): along the route graph toward the target, or back out into the fire trench. */
  private followNet(z: Zombie, tgt: Defender | null, me: { x: number; z: number; r: number }, sep: { x: number; z: number; r: number }[], dt: number): void {
    const p = z.pos
    const inBack = !!tgt && tgt.pos.z > T.back + 0.1
    const open = (a: string) => a === 'line' || !this.limits || this.limits.isOpen(a)
    let wx: number, wz: number
    if (p.z < T.back + 0.35 && !inBack) {
      // at the way into the fire trench: step down into it and carry on along the line
      wx = NET.comm[0][0]; wz = T.back - 0.6
      if (p.z < T.back - 0.1) { z.state = 'trench'; this.paths.delete(z); return }
    } else {
      let c = this.paths.get(z)
      const far = !tgt || Math.hypot(tgt.pos.x - p.x, tgt.pos.z - p.z) > NAV.repath.nearDist
      if (!c || (c.t -= dt) <= 0) {
        const gx = inBack ? tgt!.pos.x : NET.comm[0][0], gz = inBack ? tgt!.pos.z : T.back - 0.6
        c = { t: (far ? NAV.repath.far : NAV.repath.near) * (0.8 + Math.random() * 0.4), path: navRoute(NAV_G, p.x, p.z, gx, gz, open) }
        this.paths.set(z, c)
      }
      const np = nextPoint(NAV_G, c.path, p.x, p.z)
      if (np) { wx = np[0]; wz = np[1] }
      else if (inBack) { wx = tgt!.pos.x; wz = tgt!.pos.z } else { wx = NET.comm[0][0]; wz = T.back - 0.6 }
    }
    let dx = wx - p.x, dz = wz - p.z
    const d = Math.hypot(dx, dz) || 1
    const [sx, szz] = separate(me, sep, 1.1)
    dx = dx / d + sx * 0.5; dz = dz / d + szz * 0.5
    const l = Math.hypot(dx, dz) || 1
    z.steerX = dx / l; z.steerZ = dz / l
    const dist = tgt ? Math.hypot(tgt.pos.x - p.x, tgt.pos.z - p.z) : Infinity
    z.slow = dist < 0.9 ? 0 : 1
    // keep inside the trenches and the dugout
    if (p.z > T.back + 0.05) { const [cx, cz] = clampToNav(NAV_G, p.x, p.z, 0.28); p.x = cx; p.z = cz }
    p.y = groundAt(p.x, p.z)
    if (tgt && dist < 1.15 && z.hitCooldown <= 0 && z.swing <= 0) {
      z.attack()
      z.hitCooldown = ZOMBIES.hitEvery[z.kind]
      this.blows.set(z, { t: 0.38, target: tgt })
    }
  }

  /** Thicker fog as the waves go on (0 = first wave). */
  get gloom(): number {
    return Math.min(1, (this.wave - 1) / 12)
  }
}

/** Clambering into the ruined farm over a breach (Step 25). */
const hops = new Map<Zombie, { t: number; x0: number; z0: number; x1: number; z1: number }>()
/** A Stalker's mind (Step 53): circling, rushing in, in the air, or on top of the player. */
interface Stalk { phase: 'circle' | 'rush' | 'leap' | 'pin'; t: number; side: number; dodge: number; dside: number; cool: number; growled: boolean; ax: number; ay: number; az: number; u: number }
const climbs = new Map<Zombie, { t: number; x: number; z0: number; y0: number; k: number; down?: boolean; out?: boolean }>()
/** The route graph over all the trenches and the dugout (Step 49). */
const NAV_G = buildNav({ x0: T.x0, x1: T.x1, z0: T.front + 0.25, z1: T.back - 0.25 })
