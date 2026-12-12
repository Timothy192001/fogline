// Genre G1: Holdfast's sound. One Audio for the page's life (its unlock listeners can't be removed), filled with
// Fogline's code-made sounds only (no recordings are fetched: 0 MB). The world calls play() for shots, blows and
// events, and update() each frame for the listener, the groans of the nearest dead and the two music layers.
import * as THREE from 'three'
import { Audio } from '../../engine/audio.ts'
import { SFX } from '../../engine/sfx.ts'
import { HOLDFAST_SOUND, HOLDFAST_MUSIC, musicTarget, fadeToward, type MusicState } from './sounds.ts'

type Handle = { stop(): void; gain: GainNode } | null

export class HoldfastSound {
  readonly audio = new Audio()
  private readonly at = new THREE.Vector3()
  private calm: Handle = null
  private fight: Handle = null
  private level = { calm: 0, fight: 0 }
  private groanT = 2
  /** Counts of sounds played (the browser check reads them). */
  readonly played: Record<string, number> = {}

  constructor() {
    // code-made only: no useFiles, so nothing is downloaded for Holdfast
    for (const [name, make] of Object.entries(SFX)) this.audio.define(name, make)
  }

  /** A sound at (x, z) on the ground (or flat, for your own gun, when x is undefined). */
  play(name: string, x?: number, z?: number, volume = 1): void {
    this.played[name] = (this.played[name] ?? 0) + 1
    this.audio.play(name, x === undefined || z === undefined ? { volume, group: 'effects' } : { at: this.at.set(x, 1.4, z), volume, group: 'effects', ref: 4, reverb: 0.15 })
  }

  /** Each frame: the listener, a groan now and then from the nearest dead, and the music fade. */
  update(dt: number, cam: THREE.Camera, s: MusicState, nearest: { x: number; z: number; d: number } | null, rnd: () => number): void {
    this.audio.setListener(cam)
    this.groanT -= dt
    if (this.groanT <= 0) {
      const [a, b] = HOLDFAST_SOUND.groanEverySec
      this.groanT = a + rnd() * (b - a)
      if (nearest && nearest.d < HOLDFAST_SOUND.groanM) this.play(HOLDFAST_SOUND.groan, nearest.x, nearest.z, 0.8)
    }
    const want = musicTarget(s)
    this.level.calm = fadeToward(this.level.calm, want.calm, dt)
    this.level.fight = fadeToward(this.level.fight, want.fight, dt)
    if (!this.audio.ctx || this.audio.ctx.state !== 'running') return
    if (!this.calm) this.calm = this.audio.play(HOLDFAST_MUSIC.calm, { loop: true, group: 'music', volume: 0 })
    if (!this.fight) this.fight = this.audio.play(HOLDFAST_MUSIC.fight, { loop: true, group: 'music', volume: 0 })
    if (this.calm) this.calm.gain.gain.value = this.level.calm * HOLDFAST_MUSIC.calmMax
    if (this.fight) this.fight.gain.gain.value = this.level.fight * HOLDFAST_MUSIC.fightMax
  }

  /** Leaving Ridgeway: the music stops (the Audio stays for the next visit). */
  stop(): void {
    this.calm?.stop(); this.fight?.stop()
    this.calm = this.fight = null
    this.level = { calm: 0, fight: 0 }
  }

  /** The music levels now (0..1 of each layer's max), for the browser check. */
  get music(): { calm: number; fight: number } { return { ...this.level } }
}
