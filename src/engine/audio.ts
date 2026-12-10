// Audio manager: Elemental Bastions' mixer (mix.ts / mixer.ts: groups, ducking, limiter, a short room
// tail) plus 3D positional sounds and a small sound bank. Sounds are loaded from files when present
// (public/sounds/*.ogg|mp3, CC0, listed in CREDITS.md) or made by code (sfx.ts) as a stand-in.
import * as THREE from 'three'
import { Mixer } from './mixer.ts'
import type { MixGroup } from './mix.ts'
import { settings, onSettings } from './settings.ts'

export interface PlayOpts {
  group?: MixGroup
  volume?: number
  /** Playback rate (1 = normal). */
  rate?: number
  /** World position for a 3D sound; leave out for a flat (2D) sound. */
  at?: THREE.Vector3
  /** Send share into the short room tail (0..1). */
  reverb?: number
  loop?: boolean
  /** Distance where the sound starts to fall off (m). */
  ref?: number
}

const FIRST = ['rifle', 'pistol', 'hit', 'kill', 'headshot', 'bolt_up', 'bolt_back', 'bolt_fwd', 'bolt_down', 'flesh', 'thud', 'dry']

export class Audio {
  ctx: AudioContext | null = null
  mixer: Mixer | null = null
  private bank = new Map<string, AudioBuffer[]>()
  private makers = new Map<string, (ctx: BaseAudioContext) => AudioBuffer[]>()
  private listenerPos = new THREE.Vector3()

  constructor() {
    const unlock = () => {
      this.start()
      if (this.ctx?.state === 'suspended') void this.ctx.resume()
    }
    addEventListener('pointerdown', unlock)
    addEventListener('keydown', unlock)
    addEventListener('touchend', unlock)
    onSettings(() => this.levels())
  }

  /** Create the audio graph (needs a user gesture on phones). */
  start(): void {
    if (this.ctx) return
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    this.ctx = new Ctx({ latencyHint: 'interactive' })
    this.mixer = new Mixer(this.ctx)
    this.levels()
    // make the code-made sounds a few at a time (all at once would stutter the first tap on a phone);
    // gun and hit sounds first
    const ctx = this.ctx
    const todo = [...this.makers].filter(([n]) => !this.bank.has(n))
    todo.sort((a, b) => (FIRST.includes(b[0]) ? 1 : 0) - (FIRST.includes(a[0]) ? 1 : 0))
    const next = () => {
      const job = todo.shift()
      if (!job) return
      if (!this.bank.has(job[0])) this.bank.set(job[0], job[1](ctx))
      setTimeout(next, 16)
    }
    next()
  }

  private levels(): void {
    this.mixer?.setLevels(
      {
        masterVolume: settings.masterVolume,
        musicVolume: settings.musicVolume,
        sfxVolume: settings.sfxVolume,
        ambienceVolume: settings.ambienceVolume,
        voiceVolume: settings.voiceVolume,
      },
      false,
    )
  }

  /** Register a sound made by code; variants are picked at random when played. */
  define(name: string, make: (ctx: BaseAudioContext) => AudioBuffer[]): void {
    this.makers.set(name, make)
    if (this.ctx) this.bank.set(name, make(this.ctx))
  }

  /** Load a sound file (replaces a code-made one of the same name once it arrives). */
  async loadFile(name: string, urls: string[]): Promise<void> {
    if (!this.ctx) this.start()
    const ctx = this.ctx
    if (!ctx) return
    const bufs = await Promise.all(urls.map(async (u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer())))
    this.bank.set(name, bufs)
  }

  setListener(cam: THREE.Camera): void {
    const ctx = this.ctx
    if (!ctx) return
    cam.getWorldPosition(this.listenerPos)
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const l = ctx.listener
    if (l.positionX) {
      const t = ctx.currentTime
      l.positionX.setTargetAtTime(this.listenerPos.x, t, 0.02)
      l.positionY.setTargetAtTime(this.listenerPos.y, t, 0.02)
      l.positionZ.setTargetAtTime(this.listenerPos.z, t, 0.02)
      l.forwardX.setTargetAtTime(f.x, t, 0.02)
      l.forwardY.setTargetAtTime(f.y, t, 0.02)
      l.forwardZ.setTargetAtTime(f.z, t, 0.02)
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0
    } else {
      l.setPosition(this.listenerPos.x, this.listenerPos.y, this.listenerPos.z)
      l.setOrientation(f.x, f.y, f.z, 0, 1, 0)
    }
  }

  /** Play a sound; returns a handle to stop it (for loops) or null if audio isn't running. */
  play(name: string, o: PlayOpts = {}): { stop(): void; gain: GainNode } | null {
    const ctx = this.ctx, mix = this.mixer
    if (!ctx || !mix || ctx.state !== 'running') return null
    const list = this.bank.get(name)
    if (!list?.length) return null
    // skip far-away quiet sounds entirely
    if (o.at && o.at.distanceTo(this.listenerPos) > 160) return null
    const src = ctx.createBufferSource()
    src.buffer = list[(Math.random() * list.length) | 0]
    src.playbackRate.value = (o.rate ?? 1) * (0.96 + Math.random() * 0.08)
    src.loop = !!o.loop
    const g = ctx.createGain()
    g.gain.value = o.volume ?? 1
    let tail: AudioNode = g
    src.connect(g)
    if (o.at) {
      const p = ctx.createPanner()
      p.panningModel = 'HRTF'
      p.distanceModel = 'inverse'
      p.refDistance = o.ref ?? 3
      p.rolloffFactor = 1.1
      p.maxDistance = 200
      p.positionX.value = o.at.x
      p.positionY.value = o.at.y
      p.positionZ.value = o.at.z
      g.connect(p)
      tail = p
    }
    tail.connect(mix.input(o.group ?? 'effects'))
    if (o.reverb) {
      const s = ctx.createGain()
      s.gain.value = o.reverb
      tail.connect(s)
      s.connect(mix.reverbInput())
    }
    src.start()
    return { stop: () => { try { src.stop() } catch { /* already stopped */ } }, gain: g }
  }
}
