// Everything you hear that isn't your gun: wind and rain beds, shells landing far off, the war going on
// further along the front (far rifle shots and machine-gun bursts), the dead groaning
// out in the fog (3D, so you can hear where they are), the barbed wire rattling as they snag on it, their snarls when they swing, grunts when shot
// and cries when they die, your boots, and a low music drone that swells during a wave and settles in
// the breaks. Also the crackle of the burning shell holes and the pop, whoosh and fizz of the flares,
// the thump of your own landings and bodies hitting the mud.
import { GRENADES } from './rules/grenades.ts'
import * as THREE from 'three'
import { bus, NOISE } from './events.ts'
import type { Audio } from '../engine/audio.ts'
import type { MixGroup } from '../engine/mix.ts'
import { settings } from '../engine/settings.ts'
import type { Zombie } from './zombie.ts'
import { T, inTrench, outsideHeight } from './map.ts'
import { underRoof } from './rules/dugout.ts'
import { FX } from '../engine/gunfx.ts'
import { GAITFX } from '../engine/gait.ts'
import { Barrage, BARRAGE } from './barrage.ts'

type Loop = { stop(): void; gain: GainNode } | null
/** What the soundscape needs to know about each soldier on the fire step. */
export interface SquadMan { readonly name: string; readonly alive: boolean; readonly hp: number; readonly pos: THREE.Vector3 }

export class Soundscape {
  private wind: Loop = null
  private rain: Loop = null
  /** Last Stand's weather (Step 57): how loud the rain is (0: none); Hold the Line keeps 1. */
  rainLevel = 1
  private rainSet = 1
  private music: Loop = null
  private boomT = 8
  private groanT = 1
  private lastStride = 0
  /** Ladder: the rung last touched (rungs every 0.314 m, as map.ts builds them), or NaN off a ladder. */
  private rung = NaN
  /** The player's health last frame, and the timers for the heart and breath when badly hurt. */
  private hp = 100
  private heartT = 0
  private breathT = 0
  private gruntT = 0
  /** Was a wave on last frame (null before the first frame), and whistles still to blow (s from now, where). */
  private wasWave: boolean | null = null
  private whistles: { t: number; name: string; at: THREE.Vector3 | null; volume: number; rate: number }[] = []
  private musicLevel = 0
  /** Step 95: the music's `bed` layer (music.ts) sets the recorded loop's level; null = the old wave / break levels. */
  musicBed: number | null = null
  /** The code-made drone fading out while the recorded music fades in (0..1 progress). */
  private musicOld: Loop = null
  private musicX = 1
  /** Last frame's state of each zombie, to notice a death, a new swing or a fresh hit. */
  /** Beds already playing their real recording. */
  private recBed = new Set<string>()
  private seen = new WeakMap<Zombie, { alive: boolean; swing: number; flinch: number; wireT: number; state: Zombie["state"]; x: number; z: number; walked: number }>()
  private painT = 0
  /** The squad (set by the game): their shouts with the call-outs, grunts when hit, cries when they fall. */
  men: readonly SquadMan[] = []
  private manSeen = new WeakMap<SquadMan, { alive: boolean; hp: number }>()
  private hurtT = 0
  private wireT = 0
  /** Far-off fighting along the front: next burst timer and the shots queued for it. */
  private battleT = 6
  private queued: { t: number; at: THREE.Vector3; mg: boolean; vol: number }[] = []
  /** Bodies on their way down: the thud plays when they hit the mud (s left, who, heavy). */
  private falls: { t: number; pos: THREE.Vector3; heavy: boolean }[] = []
  /** Player: seconds in the air (for the landing thump). */
  private airT = 0
  private wasGrounded = true
  /** Game over: the beds stay quiet (a new game reloads the page). */
  private stopped = false
  /** The burning shell holes (set by the game); the big ones crackle. */
  fires: readonly { p: THREE.Vector3; size: number; lit: boolean }[] = []
  private fireLoops: Loop[] = []
  /** The flare's light (set by the game): the fizz follows its brightness. */
  flare: THREE.PointLight | null = null
  private flareFizz: Loop = null

  /** The flashes of the shelling (seen before it's heard), when the game hands us the scene. */
  readonly barrage: Barrage | null
  /** Sounds waiting for their flash's light to have got here first (s left, then play). */
  private later: { t: number; go: () => void }[] = []
  private lastCam = new THREE.Vector3()

  constructor(private audio: Audio, scene?: THREE.Scene) {
    this.barrage = scene ? new Barrage(scene) : null
    // far down the line: the odd heavy flash rumbles in a second or so later, faint
    if (this.barrage) this.barrage.onFar = (a, d) => {
      this.later.push({ t: d / 343, go: () => {
        const at = new THREE.Vector3(Math.cos(a) * 150, 0, -Math.sin(a) * 150).add(this.lastCam)
        this.audio.play('boom', { at, ref: 40, volume: 0.22 + Math.random() * 0.15, group: 'ambience', reverb: 0.6, rate: 0.7 + Math.random() * 0.15 })
      } })
    }
    // the parapet between the player (down in the trench) and anything out in the field
    audio.occlusion = (at) => (inTrench(at.x, at.z) ? 0 : audio.enclosed)
    // third person: an empty case clinks where it first strikes the duckboards (the recording carries its own
    // little bounces, so later, slower bounces stay quiet)
    // zombie gaits (Characters chat, gait.ts): a bad foot dragging (fires on several frames, so once per
    // 0.45 s per body) and the odd trip
    const lastScuff = new WeakMap<object, number>()
    GAITFX.onScuff = (body, at, k) => {
      const now = performance.now()
      if (now - (lastScuff.get(body) ?? -1e9) < 450) return
      lastScuff.set(body, now)
      this.zombieScuff(at, k)
    }
    GAITFX.onTrip = (_body, at, k) => this.zombieTrip(at, k)
    FX.land = (at, kind, speed) => {
      if (speed < 2.5) return
      this.audio.play(kind === 'shell' ? 'shotshell' : 'shell', { at: at.clone(), volume: Math.min(1, speed / 3.5) * 0.55, ref: 2, rate: kind === 'pistol' ? 1.15 : 0.95 + Math.random() * 0.1 })
    }
  }

  /** Silence the beds (game over). */
  /**
   * The game is over (you fell): the battle drains away over a few seconds while you hit the mud, your ears
   * ring and your heart slows and stops. Then silence.
   */
  stop(): void {
    if (this.stopped) return
    this.stopped = true
    const ctx = this.audio.ctx
    const loops = [this.wind, this.rain, this.music, this.musicOld, this.flareFizz, this.steamLoop, ...this.fireLoops]
    for (const l of loops) {
      if (!l) continue
      if (ctx) {
        const t = ctx.currentTime
        l.gain.gain.cancelScheduledValues(t)
        l.gain.gain.setValueAtTime(l.gain.gain.value, t)
        l.gain.gain.linearRampToValueAtTime(0, t + 3)
        setTimeout(() => l.stop(), 3200)
      } else l.stop()
    }
    this.fireLoops = []
    this.flareFizz = this.musicOld = this.steamLoop = null
    this.wind = this.rain = this.music = null
    this.recBed.clear()
    this.whistles = []
    if (!ctx || ctx.state !== 'running') return
    this.audio.play('bodyfall', { volume: 1, group: 'effects', rate: 0.85 })
    this.audio.play('ring', { volume: 0.3, group: 'effects' })
    const beats: [number, number, number][] = [[0.7, 0.8, 1], [2.0, 0.6, 0.94], [3.7, 0.4, 0.88]]
    for (const [at, volume, rate] of beats) setTimeout(() => this.audio.play('heartbeat', { volume, group: 'effects', rate }), at * 1000)
  }

  /** A soldier shouts his call-out ("Here they come!", "Man down!") from where he stands. */
  shout(who: string): void {
    const m = this.men.find((s) => s.name === who && s.alive)
    if (!m || this.stopped) return
    const at = m.pos.clone()
    at.y += 1.5
    this.audio.play('shout', { at, ref: 8, volume: 1, group: 'voice', rate: 0.95 + Math.random() * 0.1 })
  }

  // ---------------------------------------------------------------- the heavy machine gun (emplacement.ts)
  private steamLoop: Loop = null
  private hmgN = 0
  private steamFull = 1
  private hmgSeized = false
  /** One round from the heavy water-cooled MG at `at` (the muzzle): a deeper shot than the light gun, and links and brass rattle down. */
  /**
   * A shell landing at `at` (`near` 0..1: how big it looks; `d`: metres from the listener): the flash first, out
   * in the fog; the sound (and the shake) arrive d / 343 s later. The Barrage drop (Step 31) calls this too.
   */
  strike(at: THREE.Vector3, near: number, d: number, onBoom?: (k: number) => void): void {
    if (this.barrage) at.y = outsideHeight(at.x, at.z)
    this.barrage?.shell(at, near)
    if (this.barrage && d < BARRAGE.geyser) this.barrage.geyser(at, near)
    this.later.push({ t: this.barrage ? d / 343 : 0, go: () => {
      this.audio.play('boom', { at, ref: 60 + near * 60, volume: 0.6 + near * 0.4, group: 'ambience', reverb: 0.5, cap: 'shellBurst' })
      bus.emit('noise', { at: { x: at.x, y: at.y, z: at.z }, radius: NOISE.shell[0], loudness: NOISE.shell[1], source: 'shell' })
      if (near > 0.7) onBoom?.((near - 0.7) * 0.4)
    } })
  }

  /** A grenade (Step 40): the flash and the bang at once (it's close), and a big noise for the zombies. */
  grenade(at: THREE.Vector3, d: number): void {
    this.barrage?.grenade(at)
    this.audio.play('boom', { at, ref: 25, volume: 1, group: 'effects', reverb: 0.45, rate: 1.25, cap: 'grenadeBlast' })
    bus.emit('noise', { at: { x: at.x, y: at.y, z: at.z }, radius: GRENADES.noise[0], loudness: GRENADES.noise[1], source: 'grenade' })
    void d
  }

  hmg(at: THREE.Vector3): void {
    if (this.stopped) return
    // the shot: the light gun's recording, slower and deeper (audio.ts ALIAS 'hmg')
    this.audio.play('hmg', { at, ref: 12, volume: 1, group: 'effects', reverb: 0.4 })
    if (++this.hmgN % 3 === 0) {
      const g = at.clone()
      g.y -= 0.5
      this.audio.play('shell', { at: g, ref: 2, volume: 0.5, group: 'effects', rate: 0.85 + Math.random() * 0.2 })
    }
  }

  /** How hot the gun is, 0..1, every frame or when it changes: the jacket boils and steam hisses from the vent as it nears overheating. */
  hmgHeat(k: number, overheated = false): void {
    const ctx = this.audio.ctx
    if (!ctx || this.stopped) return
    // seizing up when it overheats: the clank of the jammed action
    if (overheated && !this.hmgSeized) this.hmgJam()
    this.hmgSeized = overheated
    const want = k < 0.45 ? 0 : Math.min(1, (k - 0.45) / 0.5) * 0.7
    if (!this.steamLoop && want > 0.02) {
      this.steamLoop = this.audio.play('steam', { loop: true, group: 'effects', volume: 1 })
      if (this.steamLoop) { this.steamFull = this.steamLoop.gain.gain.value; this.steamLoop.gain.gain.setValueAtTime(0, ctx.currentTime) }
    }
    if (!this.steamLoop) return
    const g = this.steamLoop.gain.gain
    g.setTargetAtTime(want * this.steamFull, ctx.currentTime, 0.3)
    if (want <= 0.02 && g.value < 0.03 * this.steamFull) { this.steamLoop.stop(); this.steamLoop = null }
  }

  /** The gun jams (or seizes when overheated): the trigger clicks on nothing, then the crank is yanked back. */
  hmgJam(): void {
    if (this.stopped) return
    this.audio.play('dry', { volume: 1, group: 'effects', rate: 0.8 })
    this.whistles.push({ t: 0.18, name: 'bolt_back', at: null, volume: 1, rate: 0.75 })
    this.whistles.push({ t: 0.45, name: 'bolt_fwd', at: null, volume: 0.9, rate: 0.75 })
  }

  /** The wave report form unfolding, `wait` s from now (when hud.report shows it). */
  paper(wait = 3): void {
    this.whistles.push({ t: wait, name: 'paper', at: null, volume: 0.55, rate: 0.95 + Math.random() * 0.1 })
  }

  /** A flare goes up from (x, z) out in front: the pop of the pistol and the whoosh of it climbing. */
  flareUp(x: number, z: number, groundY = 0): void {
    if (this.stopped) return
    this.audio.play('flare_up', { at: new THREE.Vector3(x, groundY + 1, z), ref: 14, volume: 1, group: 'ambience', rate: 0.9 + Math.random() * 0.15 })
  }

  /** The big fires crackle (3D loops, each at its own speed so they never tick in step); the flare fizzes while lit. */
  private burning(): void {
    if (!this.fireLoops.length && this.audio.recorded.has('fire')) {
      let k = 0
      for (const f of this.fires) {
        if (!f.lit) continue
        const at = f.p.clone()
        at.y += 0.8
        this.fireLoops.push(this.audio.play('fire', { at, loop: true, ref: 3.5 * f.size, volume: 0.9, group: 'ambience', rate: 0.88 + 0.09 * (k++ % 3) + Math.random() * 0.04 }))
      }
    }
    const lit = this.flare && this.flare.intensity > 0 ? this.flare : null
    if (lit && !this.flareFizz && this.audio.recorded.has('flare_burn')) {
      this.flareFizz = this.audio.play('flare_burn', { at: lit.position.clone(), loop: true, ref: 10, volume: 0, group: 'ambience', rate: 0.95 + Math.random() * 0.1 })
    }
    if (this.flareFizz) {
      // follows the flare's brightness (the light's top level is about 420 with a little flicker)
      this.flareFizz.gain.gain.value = lit ? Math.min(1, lit.intensity / 300) * 0.8 : 0
      if (!lit) { this.flareFizz.stop(); this.flareFizz = null }
    }
  }

  /** Keep a looping bed going: start it once its sound exists; swap in the recording (2 s cross-fade). */
  private bed(cur: Loop, name: string, group: MixGroup, volume: number): Loop {
    const rec = this.audio.recorded.has(name)
    if (cur && (!rec || this.recBed.has(name))) return cur
    const h = this.audio.play(name, { loop: true, group, volume })
    if (!h) return cur
    if (rec) this.recBed.add(name)
    const ctx = this.audio.ctx
    if (cur && ctx) {
      const t = ctx.currentTime, full = h.gain.gain.value
      h.gain.gain.setValueAtTime(0, t)
      h.gain.gain.linearRampToValueAtTime(full, t + 2)
      cur.gain.gain.setValueAtTime(cur.gain.gain.value, t)
      cur.gain.gain.linearRampToValueAtTime(0, t + 2)
      setTimeout(() => cur.stop(), 2200)
    }
    return h
  }

  /** A zombie drags a bad foot (Characters chat's gait hook): wet drag in mud, scrape on the boards. */
  zombieScuff(at: THREE.Vector3, k = 1): void {
    const wood = this.surface(at) === 'step_wood'
    this.audio.play(wood ? 'scrape' : 'drag', { at: at.clone(), volume: (wood ? 0.45 : 0.55) * (0.6 + 0.4 * k), ref: 3, rate: 0.9 + Math.random() * 0.2 })
  }

  /** A zombie trips and catches itself (or goes down): a heavy stumbling step, sometimes a grunt. */
  zombieTrip(at: THREE.Vector3, k = 1): void {
    const a = at.clone()
    this.audio.play(this.surface(a), { at: a, volume: 0.8 + 0.2 * k, ref: 4, rate: 0.8 })
    this.audio.play(this.surface(a) === 'step_wood' ? 'scrape' : 'drag', { at: a, volume: 0.5 * k, ref: 3, rate: 1.1 })
    if (k > 0.6) this.audio.play('bodyfall', { at: a, volume: 0.45 * k, ref: 4, rate: 1.2 })
    if (Math.random() < 0.5) this.audio.play('zpain', { at: a, volume: 0.6, ref: 5, rate: 0.85 + Math.random() * 0.2 })
  }

  /** What the player is walking on: planks on the fire step and duckboards, mud everywhere else. */
  private surface(p: THREE.Vector3): string {
    if (!inTrench(p.x, p.z)) return 'step'
    return p.z < T.stepEdge || (p.z > -0.32 && p.z < 0.78) ? 'step_wood' : 'step'
  }

  update(dt: number, o: { zombies: Zombie[]; stride: number; speed: number; grounded: boolean; climbing?: boolean; hp?: number; winded?: number; inWave: boolean; cam: THREE.Camera; onBoom?: (k: number) => void }): void {
    const ctx = this.audio.ctx
    if (!ctx || ctx.state !== 'running' || this.stopped) return
    // the beds start as soon as their sound is ready, and cross-fade to the recording when it arrives
    this.wind = this.bed(this.wind, 'wind', 'ambience', 0.55)
    // music: starts once ready; when the recording arrives it takes over over 3 s
    const musicRec = this.audio.recorded.has('music')
    if (!this.music || (musicRec && !this.recBed.has('music'))) {
      const h = this.audio.play('music', { loop: true, group: 'music', volume: 0 })
      if (h) {
        if (this.music) { this.musicOld?.stop(); this.musicOld = this.music; this.musicX = 0 }
        this.music = h
        if (musicRec) this.recBed.add('music')
      }
    }
    this.burning()
    // rain bed follows the setting (and Last Stand's weather, Step 57: `rainLevel` 0 = dry, 1 = as before, more = heavier)
    const wet = settings.rain && this.rainLevel > 0
    if (wet) {
      const had = this.rain
      this.rain = this.bed(this.rain, 'rain', 'ambience', 0.35 * this.rainLevel)
      if (this.rain && had === this.rain && this.rainSet !== this.rainLevel && this.audio.ctx) this.rain.gain.gain.setTargetAtTime(0.35 * this.rainLevel, this.audio.ctx.currentTime, 1.5)
      this.rainSet = this.rainLevel
    }
    if (!wet && this.rain) { this.rain.stop(); this.rain = null; this.recBed.delete('rain') }
    // music: up in a wave, down in the breaks
    this.musicLevel += ((this.musicBed ?? (o.inWave ? 0.55 : 0.18)) - this.musicLevel) * Math.min(1, dt * (this.musicBed === null ? 0.3 : 2))
    this.musicX = Math.min(1, this.musicX + dt / 3)
    if (this.music) this.music.gain.gain.value = this.musicLevel * this.musicX
    if (this.musicOld) {
      this.musicOld.gain.gain.value = this.musicLevel * (1 - this.musicX)
      if (this.musicX >= 1) { this.musicOld.stop(); this.musicOld = null }
    }

    // far shelling now and then (and a little shake when it's nearer)
    this.lastCam.copy(o.cam.position)
    this.barrage?.update(dt, o.cam)
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i]
      if ((l.t -= dt) > 0) continue
      this.later.splice(i, 1)
      l.go()
    }
    this.boomT -= dt
    if (this.boomT <= 0) {
      this.boomT = 12 + Math.random() * 28
      const near = Math.random()
      // somewhere out front or off to the sides, 45-145 m away (inside the 160 m cut-off for 3D sounds); the
      // nearest few land where you can see them go up
      const a = Math.random() * Math.PI, d = 145 - near * near * 100
      const at = new THREE.Vector3(Math.cos(a) * d, 0, -Math.sin(a) * d).add(o.cam.position)
      this.strike(at, near, d, o.onBoom)
    }

    // boxed in: head below the parapet down in the trench (crouched on the fire step, or on the duckboards)
    const c = o.cam.position
    // (under the HQ dugout's roof: fully boxed in, Step 24)
    const box = underRoof(c.x, c.z) ? 1 : inTrench(c.x, c.z) ? Math.min(1, Math.max(0, (T.parapet - 0.05 - c.y) / 0.35)) : 0
    this.audio.enclosed += (box - this.audio.enclosed) * Math.min(1, dt * 6)

    // the rest of the front: a few rifle shots or a machine-gun burst far off to the front or sides
    this.battleT -= dt * (o.inWave ? 1.4 : 1)
    if (this.battleT <= 0) {
      this.battleT = 5 + Math.random() * 10
      const side = Math.random() < 0.5 ? 0 : Math.PI
      const a = side + (side ? -1 : 1) * Math.random() * 0.7, d = 110 + Math.random() * 40
      const at = new THREE.Vector3(Math.cos(a) * d, 0, -Math.sin(a) * d).add(o.cam.position)
      const mg = Math.random() < 0.4
      const n = mg ? 5 + ((Math.random() * 8) | 0) : 1 + ((Math.random() * 3) | 0)
      let t = 0
      for (let i = 0; i < n; i++) {
        this.queued.push({ t, at: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8)), mg, vol: 0.6 + Math.random() * 0.4 })
        t += mg ? 0.1 + Math.random() * 0.04 : 0.3 + Math.random() * 1.2
      }
    }
    for (let i = this.queued.length - 1; i >= 0; i--) {
      const q = this.queued[i]
      q.t -= dt
      if (q.t > 0) continue
      this.queued.splice(i, 1)
      // 'rifle' / 'mg' this far away play their distant recordings (rifle_far / mg_far)
      this.audio.play(q.mg ? 'mg' : 'rifle', { at: q.at, ref: 25, volume: q.vol, group: 'ambience', reverb: 0.4 })
    }

    // the dead groan: a few at a time, nearer ones more often
    this.groanT -= dt
    if (this.groanT <= 0) {
      this.groanT = 0.5 + Math.random() * 0.9
      const live = o.zombies.filter((z) => z.alive && z.camDist < 70)
      if (live.length) {
        const z = live[(Math.random() * live.length) | 0]
        const name = z.kind === 'runner' ? 'screech' : z.kind === 'tank' ? 'roar' : z.kind === 'gasbag' ? 'gasbag' : z.crawling ? 'gurgle' : 'groan' // Step 94: the Gasbag's own wheeze
        const at = z.pos.clone()
        at.y += z.crawling ? 0.3 : 1.5
        this.audio.play(name, { at, ref: z.kind === 'tank' ? 6 : 3, volume: 0.8, group: 'voice', rate: 0.9 + Math.random() * 0.2 })
      }
    }

    // the moment a zombie dies, starts a swing, or is shot (grunts at most every 0.2 s, not every hit)
    this.painT -= dt
    this.wireT -= dt
    for (const z of o.zombies) {
      const s = this.seen.get(z)
      if (!s) { this.seen.set(z, { alive: z.alive, swing: z.swing, flinch: z.flinch, wireT: Math.random(), state: z.state, x: z.pos.x, z: z.pos.z, walked: Math.random() }); continue }
      // feet: close ones squelch and drag (tanks thud, crawlers scrape on their knees). A pooled zombie
      // jumping to its spawn point moves far in one frame: that is not a step.
      const moved = Math.hypot(z.pos.x - s.x, z.pos.z - s.z)
      s.x = z.pos.x; s.z = z.pos.z
      if (z.alive && !z.manual && moved < 1 && z.camDist < 14) {
        s.walked += moved
        const stride = z.crawling ? 0.45 : z.kind === 'tank' ? 0.85 : z.kind === 'runner' ? 0.9 : 0.6
        if (s.walked > stride) {
          s.walked = 0
          const at = z.pos.clone()
          at.y += 0.05
          const heavy = z.kind === 'tank'
          this.audio.play(this.surface(z.pos), { at, ref: heavy ? 3 : 1.8, volume: z.crawling ? 0.35 : heavy ? 0.9 : 0.55, group: 'effects', rate: (z.crawling ? 0.7 : heavy ? 0.72 : 0.85) + Math.random() * 0.12 })
        }
      } else s.walked = 0
      // over the parapet: clawing up the sandbags, then the drop onto the fire step
      if (z.alive && z.state !== s.state) {
        const at = z.pos.clone()
        if (z.state === 'climb') { at.y += 0.6; this.audio.play('bodyfall', { at, ref: 3, volume: 0.6, group: 'effects', rate: 1.25 + Math.random() * 0.15 }); this.audio.play('step', { at, ref: 3, volume: 0.8, group: 'effects', rate: 0.8 }) }
        else if (z.state === 'trench' && s.state === 'climb') this.audio.play('land', { at, ref: 4, volume: z.kind === 'tank' ? 1 : 0.8, group: 'effects', rate: z.kind === 'tank' ? 0.75 : 0.95 })
      }
      s.state = z.state
      // snagged on the wire (still out in the field and slowed): the wire shakes now and then
      s.wireT -= dt
      if (z.alive && z.state === 'advance' && z.slow > 0 && z.slow < 1 && s.wireT <= 0 && this.wireT <= 0 && z.camDist < 60) {
        s.wireT = 0.5 + Math.random() * 0.6
        this.wireT = 0.25
        const at = z.pos.clone()
        at.y += 0.8
        this.audio.play('wire', { at, ref: 4, volume: 0.7, group: 'effects', rate: 0.85 + Math.random() * 0.3 })
      }
      if (z.camDist < 80) {
        const tank = z.kind === 'tank'
        const voice = (name: string, vol: number) => {
          const at = z.pos.clone()
          at.y += z.crawling ? 0.3 : 1.5
          this.audio.play(name, { at, ref: tank ? 6 : 3, volume: vol, group: 'voice', rate: (tank ? 0.75 : 0.9) + Math.random() * 0.2 })
        }
        if (s.alive && !z.alive) {
          voice('zdie', 0.9)
          // the thud when the body reaches the ground: each fall takes its own time (reactions.ts)
          const c = z.body.current
          const t = z.crawling ? 0.15 : c === 'Hit_Knockback' ? 0.42 : c === 'Hit_Chest' ? 0.72 : 0.95
          this.falls.push({ t, pos: z.pos, heavy: z.kind === 'tank' })
        }
        else if (z.alive && z.swing > s.swing + 0.3) voice(tank ? 'roar' : 'zattack', 0.85)
        else if (z.alive && z.flinch > s.flinch + 0.5 && this.painT <= 0 && Math.random() < 0.6) {
          voice('zpain', 0.8)
          this.painT = 0.2
        }
      }
      s.alive = z.alive; s.swing = z.swing; s.flinch = z.flinch
    }

    // the squad: a grunt when a man is hit (now and then), a cry when he falls
    this.hurtT -= dt
    for (const m of this.men) {
      const s = this.manSeen.get(m)
      if (!s) { this.manSeen.set(m, { alive: m.alive, hp: m.hp }); continue }
      const at = m.pos.clone()
      at.y += 1.4
      if (s.alive && !m.alive) { this.audio.play('sdie', { at, ref: 6, volume: 1, group: 'voice' }); this.falls.push({ t: 0.95, pos: m.pos, heavy: false }) }
      else if (m.alive && m.hp < s.hp - 1 && this.hurtT <= 0 && Math.random() < 0.7) {
        this.audio.play('shurt', { at, ref: 5, volume: 0.9, group: 'voice' })
        this.hurtT = 0.4
      }
      s.alive = m.alive; s.hp = m.hp
    }

    // bodies hitting the mud (where they are now: the knock-back moves them)
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i]
      f.t -= dt
      if (f.t > 0) continue
      this.falls.splice(i, 1)
      const at = f.pos.clone()
      at.y += 0.3
      this.audio.play('bodyfall', { at, ref: f.heavy ? 5 : 3.5, volume: f.heavy ? 1 : 0.85, group: 'effects', rate: (f.heavy ? 0.75 : 0.9) + Math.random() * 0.2 })
    }

    // the player's own jumps and drops: a scuff pushing off, a thump and a rattle of kit landing
    if (!o.grounded) this.airT += dt
    if (o.grounded && !this.wasGrounded && this.airT > 0.18) {
      const hard = Math.min(1, this.airT / 0.7)
      this.audio.play('land', { volume: 0.55 + hard * 0.45, group: 'effects', rate: 1.05 - hard * 0.15 + Math.random() * 0.08 })
      if (this.surface(o.cam.position) === 'step_wood') this.audio.play('step_wood', { volume: 0.5 + hard * 0.3, group: 'effects', rate: 0.9 })
      this.lastStride = o.stride // no extra footstep on the same frame
    }
    if (!o.grounded && this.wasGrounded) this.audio.play(this.surface(o.cam.position), { volume: 0.45, group: 'effects', rate: 1.1 })
    if (o.grounded) this.airT = 0
    this.wasGrounded = o.grounded

    // waves: the officers' whistles blow along the line as one comes (yours close, then others down the
    // trench); when it is held, a single blast far down the line stands the men down
    if (this.wasWave !== null && o.inWave !== this.wasWave) {
      const c = o.cam.position, side = Math.random() < 0.5 ? -1 : 1
      const along = (dx: number) => new THREE.Vector3(c.x + dx, c.y + 0.3, 0.3)
      if (o.inWave) {
        this.whistles.push({ t: 0.2, name: 'whistle', at: along(side * (5 + Math.random() * 3)), volume: 0.8, rate: 1 })
        for (let k = 0; k < 3; k++) {
          this.whistles.push({ t: 0.9 + k * 0.7 + Math.random() * 0.5, name: 'whistle', at: along((k % 2 ? side : -side) * (25 + k * 22 + Math.random() * 10)), volume: 0.9, rate: 0.96 + Math.random() * 0.08 })
        }
      } else {
        this.whistles.push({ t: 1.2, name: 'whistle_short', at: along(side * (35 + Math.random() * 15)), volume: 0.8, rate: 0.98 + Math.random() * 0.05 })
      }
    }
    this.wasWave = o.inWave
    for (let i = this.whistles.length - 1; i >= 0; i--) {
      const w = this.whistles[i]
      if ((w.t -= dt) > 0) continue
      this.whistles.splice(i, 1)
      this.audio.play(w.name, { at: w.at ?? undefined, ref: 8, volume: w.volume, rate: w.rate, group: 'effects', reverb: w.at ? 0.3 : 0 })
    }

    // the player hurt: a grunt when a blow lands; badly hurt, the heart pounds and the breath comes hard
    if (o.hp !== undefined) {
      this.gruntT -= dt
      if (o.hp < this.hp - 1 && o.hp > 0 && this.gruntT <= 0) {
        this.audio.play('shurt', { volume: 0.75, group: 'voice', rate: 0.9 + Math.random() * 0.08 })
        this.gruntT = 0.6
      }
      this.hp = o.hp
      const bad = Math.min(1, Math.max(0, (40 - o.hp) / 32)) // 0 at 40 hp, 1 at 8 hp and below
      this.heartT -= dt
      if (bad > 0 && o.hp > 0 && this.heartT <= 0) {
        this.audio.play('heartbeat', { volume: 0.35 + bad * 0.55, group: 'effects' })
        this.heartT = 1.0 - bad * 0.45 // 60 -> 109 beats a minute
      }
      this.breathT -= dt
      const winded = Math.max(Math.min(1, Math.max(0, (55 - o.hp) / 40)), o.winded ?? 0) // hurt, or out of breath (Step 10)
      if (winded > 0 && o.hp > 0 && this.breathT <= 0) {
        this.audio.play('breath', { volume: 0.2 + winded * 0.35, group: 'effects', rate: 0.95 + winded * 0.15 })
        this.breathT = 2.1 - winded * 0.5 + Math.random() * 0.3
      }
    }

    // ladders: a boot or hand on each wooden rung going up, a scrape stepping off at the top
    if (o.climbing) {
      const r = Math.floor(o.cam.position.y / 0.314)
      if (Number.isNaN(this.rung)) this.audio.play('step_wood', { volume: 0.5, group: 'effects', rate: 1.05 })
      else if (r !== this.rung) this.audio.play('step_wood', { volume: r % 2 ? 0.4 : 0.3, group: 'effects', rate: (r % 2 ? 1.15 : 1.3) + Math.random() * 0.1 })
      this.rung = r
      this.lastStride = o.stride
      return
    }
    if (!Number.isNaN(this.rung)) { this.rung = NaN; this.audio.play(this.surface(o.cam.position), { volume: 0.5, group: 'effects', rate: 0.95 }) }

    // footsteps: one per half stride while moving on the ground
    if (o.grounded && o.speed > 0.6) {
      if (Math.floor(o.stride * 0.75) !== Math.floor(this.lastStride * 0.75)) this.audio.play(this.surface(o.cam.position), { volume: Math.min(1, 0.25 + o.speed * 0.1), group: 'effects', rate: 0.9 + Math.random() * 0.2 })
    }
    this.lastStride = o.stride
  }
}
