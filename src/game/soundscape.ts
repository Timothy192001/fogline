// Everything you hear that isn't a gun: wind and rain beds, shells landing far off, the dead groaning
// out in the fog (3D, so you can hear where they are), their snarls when they swing, grunts when shot
// and cries when they die, your boots, and a low music drone that swells during a wave and settles in
// the breaks.
import * as THREE from 'three'
import type { Audio } from '../engine/audio.ts'
import { settings } from '../engine/settings.ts'
import type { Zombie } from './zombie.ts'

type Loop = { stop(): void; gain: GainNode } | null

export class Soundscape {
  private wind: Loop = null
  private rain: Loop = null
  private music: Loop = null
  private started = false
  private boomT = 8
  private groanT = 1
  private lastStride = 0
  private musicLevel = 0
  /** Last frame's state of each zombie, to notice a death, a new swing or a fresh hit. */
  private seen = new WeakMap<Zombie, { alive: boolean; swing: number; flinch: number }>()
  private painT = 0

  constructor(private audio: Audio) {}

  /** Silence the beds (game over). */
  stop(): void {
    this.wind?.stop(); this.rain?.stop(); this.music?.stop()
    this.wind = this.rain = this.music = null
  }

  update(dt: number, o: { zombies: Zombie[]; stride: number; speed: number; grounded: boolean; inWave: boolean; cam: THREE.Camera; onBoom?: (k: number) => void }): void {
    const ctx = this.audio.ctx
    if (!ctx || ctx.state !== 'running') return
    if (!this.started) {
      this.started = true
      this.wind = this.audio.play('wind', { loop: true, group: 'ambience', volume: 0.55 })
      this.music = this.audio.play('music', { loop: true, group: 'music', volume: 0 })
    }
    // rain bed follows the setting
    if (settings.rain && !this.rain) this.rain = this.audio.play('rain', { loop: true, group: 'ambience', volume: 0.35 })
    if (!settings.rain && this.rain) { this.rain.stop(); this.rain = null }
    // music: up in a wave, down in the breaks
    this.musicLevel += ((o.inWave ? 0.55 : 0.18) - this.musicLevel) * Math.min(1, dt * 0.3)
    if (this.music) this.music.gain.gain.value = this.musicLevel

    // far shelling now and then (and a little shake when it's nearer)
    this.boomT -= dt
    if (this.boomT <= 0) {
      this.boomT = 12 + Math.random() * 28
      const near = Math.random()
      const a = Math.random() * Math.PI * 2
      const at = new THREE.Vector3(Math.cos(a) * 140, 0, -Math.abs(Math.sin(a)) * 160 - 40).add(o.cam.position)
      this.audio.play('boom', { at, ref: 60 + near * 60, volume: 0.6 + near * 0.4, group: 'ambience', reverb: 0.5 })
      if (near > 0.7) o.onBoom?.((near - 0.7) * 0.4)
    }

    // the dead groan: a few at a time, nearer ones more often
    this.groanT -= dt
    if (this.groanT <= 0) {
      this.groanT = 0.5 + Math.random() * 0.9
      const live = o.zombies.filter((z) => z.alive && z.camDist < 70)
      if (live.length) {
        const z = live[(Math.random() * live.length) | 0]
        const name = z.kind === 'runner' ? 'screech' : z.kind === 'tank' ? 'roar' : z.crawling ? 'gurgle' : 'groan'
        const at = z.pos.clone()
        at.y += z.crawling ? 0.3 : 1.5
        this.audio.play(name, { at, ref: z.kind === 'tank' ? 6 : 3, volume: 0.8, group: 'voice', rate: 0.9 + Math.random() * 0.2 })
      }
    }

    // the moment a zombie dies, starts a swing, or is shot (grunts at most every 0.2 s, not every hit)
    this.painT -= dt
    for (const z of o.zombies) {
      const s = this.seen.get(z)
      if (!s) { this.seen.set(z, { alive: z.alive, swing: z.swing, flinch: z.flinch }); continue }
      if (z.camDist < 80) {
        const tank = z.kind === 'tank'
        const voice = (name: string, vol: number) => {
          const at = z.pos.clone()
          at.y += z.crawling ? 0.3 : 1.5
          this.audio.play(name, { at, ref: tank ? 6 : 3, volume: vol, group: 'voice', rate: (tank ? 0.75 : 0.9) + Math.random() * 0.2 })
        }
        if (s.alive && !z.alive) voice('zdie', 0.9)
        else if (z.alive && z.swing > s.swing + 0.3) voice(tank ? 'roar' : 'zattack', 0.85)
        else if (z.alive && z.flinch > s.flinch + 0.5 && this.painT <= 0 && Math.random() < 0.6) {
          voice('zpain', 0.8)
          this.painT = 0.2
        }
      }
      s.alive = z.alive; s.swing = z.swing; s.flinch = z.flinch
    }

    // footsteps: one per half stride while moving on the ground
    if (o.grounded && o.speed > 0.6) {
      if (Math.floor(o.stride * 0.75) !== Math.floor(this.lastStride * 0.75)) this.audio.play('step', { volume: Math.min(1, 0.25 + o.speed * 0.1), group: 'effects', rate: 0.9 + Math.random() * 0.2 })
    }
    this.lastStride = o.stride
  }
}
