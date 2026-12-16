// Audio manager: Elemental Bastions' mixer (mix.ts / mixer.ts: groups, ducking, limiter, a short room
// tail) plus 3D positional sounds and a small sound bank. Every sound is first made by code (sfx.ts);
// real CC0 recordings (public/audio/*.mp3, listed in sfx.ts RECORDED and CREDITS.md) are downloaded
// after the first tap, decoded one sound at a time, and replace the code-made ones as they arrive.
// If a file can't be fetched or decoded, the code-made sound is kept.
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

/** Most sounds playing at once (phones crackle and stutter past a few dozen 3D voices). */
const MAX_VOICES = 24
/** Most copies of one sound at once; a new one replaces the oldest (default 5). */
/** Sounds that are another sound played differently (no files of their own): the heavy water-cooled MG is the light gun's recording, slower and deeper. */
const ALIAS: Record<string, { of: string; rate: number; volume?: number }> = {
  hmg: { of: 'mg', rate: 0.84, volume: 1.1 },
  // shotgun extras: an empty paper hull is duller and lower than a brass case; small clicks borrow
  // the revolver hammer and the rifle clip
  shotshell: { of: 'shell', rate: 0.72, volume: 0.75 },
  cyl_click: { of: 'hammer', rate: 1.25, volume: 0.55 },
  pan_click: { of: 'clip', rate: 1.4, volume: 0.45 },
}
const PER_SOUND: Record<string, number> = { rifle: 4, mg: 6, mg_far: 6, groan: 6, screech: 4, roar: 3, gurgle: 4, step: 4, step_wood: 4, shell: 3, shotgun: 3, ping: 3, ricochet: 2, wire: 3, boom: 3 }

interface Voice { name: string; src: AudioBufferSourceNode; g: GainNode; prio: number; t: number; len: number; loop: boolean }

const FIRST = ['rifle', 'pistol', 'hit', 'kill', 'headshot', 'bolt_up', 'bolt_back', 'bolt_fwd', 'bolt_down', 'flesh', 'thud', 'dry']

export class Audio {
  ctx: AudioContext | null = null
  mixer: Mixer | null = null
  private bank = new Map<string, AudioBuffer[]>()
  private makers = new Map<string, (ctx: BaseAudioContext) => AudioBuffer[]>()
  private listenerPos = new THREE.Vector3()
  /** Recordings to fetch after the first tap: [name, urls]. */
  private files: [string, string[]][] = []
  /** Names whose recording is still on its way (their code-made stand-in waits a few seconds). */
  private pending = new Set<string>()
  private loopPoints = new Map<string, [number, number]>()
  private loopAt = new WeakMap<AudioBuffer, [number, number]>()
  /** Volume trim for a recorded sound (matches it to the code-made level); set once it has arrived. */
  private trim = new Map<string, number>()
  private wantTrim = new Map<string, number>()
  /** How long (ms) a code-made stand-in waits for its recording (default 4 s). */
  private waitMs = new Map<string, number>()
  private t0 = 0
  /**
   * 0..1: how boxed in the player is (head below the parapet, down in the trench). Set by the soundscape.
   * The player's own shots (flat sounds with a reverb send) then get a tight slap off the trench walls and
   * less of the open-air tail.
   */
  enclosed = 0
  private walls: ConvolverNode | null = null
  /**
   * 0..1: how much cover stands between the player and a sound at this spot (the parapet when the player is
   * down in the trench and the sound is out in the field). Set by the soundscape; muffles the sound.
   */
  occlusion: ((at: THREE.Vector3) => number) | null = null
  /** Sounds playing now, oldest first. */
  private voices: Voice[] = []
  /** Sounds whose real recording has arrived (the code-made one is no longer used). */
  readonly recorded = new Set<string>()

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

  /** Muffle everything (0 clear .. 1 heavily muffled), e.g. while downed. */
  muffle(k: number): void { this.mixer?.setMuffle(k) }

  /** Create the audio graph (needs a user gesture on phones). */
  start(): void {
    if (this.ctx) return
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    this.ctx = new Ctx({ latencyHint: 'interactive' })
    this.mixer = new Mixer(this.ctx)
    this.levels()
    this.t0 = performance.now()
    // make the code-made sounds a few at a time (all at once would stutter the first tap on a phone);
    // gun and hit sounds first. A sound with a recording on its way waits up to 4 s for it (saves the
    // phone the work); if the file fails or is slow, the code-made one is made as a stand-in.
    const ctx = this.ctx
    const todo = [...this.makers].filter(([n]) => !this.bank.has(n))
    todo.sort((a, b) => (FIRST.includes(b[0]) ? 1 : 0) - (FIRST.includes(a[0]) ? 1 : 0))
    const waiting = (n: string) => this.pending.has(n) && performance.now() - this.t0 < (this.waitMs.get(n) ?? 4000)
    const next = () => {
      const i = todo.findIndex(([n]) => !waiting(n))
      if (i < 0) {
        if (todo.length) setTimeout(next, 250)
        return
      }
      const [name, make] = todo.splice(i, 1)[0]
      // sfx.ts's own sounds go to the worker (it queues them; nothing to space out here), the rest are made here
      if (this.offloaded.has(name) && this.makerThread()) {
        if (!this.bank.has(name)) { this.inWorker.set(name, make); this.worker!.postMessage({ name, sampleRate: ctx.sampleRate }) }
        next()
        return
      }
      if (!this.bank.has(name)) this.bank.set(name, make(ctx))
      setTimeout(next, 16)
    }
    next()
    void this.loadFiles()
  }

  /** Sounds the worker (sfxworker.ts) can make: sfx.ts's own makers, by name (defineAll). */
  private offloaded = new Set<string>()
  private worker: Worker | null = null
  private workerFailed = false
  /** Sent to the worker, not back yet: made here instead if the worker fails. */
  private inWorker = new Map<string, (ctx: BaseAudioContext) => AudioBuffer[]>()
  offload(names: string[]): void { for (const n of names) this.offloaded.add(n) }

  /** The worker that makes sounds off the main thread (started with the first one; null if it can't be). */
  private makerThread(): Worker | null {
    if (this.worker || this.workerFailed) return this.worker
    try {
      const w = new Worker(new URL('./sfxworker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<{ name: string; bufs: { sampleRate: number; data: Float32Array[] }[] | null }>) => {
        const { name, bufs } = e.data
        const make = this.inWorker.get(name)
        this.inWorker.delete(name)
        const ctx = this.ctx
        if (!ctx || this.bank.has(name)) return // a recording got there first
        if (!bufs) { if (make) this.bank.set(name, make(ctx)); return }
        this.bank.set(name, bufs.map((b) => {
          const ab = ctx.createBuffer(b.data.length, b.data[0].length, b.sampleRate)
          b.data.forEach((d, i) => ab.getChannelData(i).set(d))
          return ab
        }))
      }
      w.onerror = (e) => {
        e.preventDefault()
        console.warn('sound worker failed; making sounds on the page', e.message)
        this.workerFailed = true
        this.worker = null
        w.terminate()
        // whatever it was making is made here
        const left = [...this.inWorker]
        this.inWorker.clear()
        left.forEach(([name, make], i) => setTimeout(() => { if (this.ctx && !this.bank.has(name)) this.bank.set(name, make(this.ctx)) }, 16 * (i + 1)))
      }
      this.worker = w
    } catch {
      this.workerFailed = true
    }
    return this.worker
  }

  /** List the recordings that replace code-made sounds (see sfx.ts RECORDED). Call before the first tap. */
  useFiles(files: Record<string, { n: number; gain?: number; wait?: number }>, loops: Record<string, [number, number]> = {}): void {
    const base = import.meta.env?.BASE_URL ?? './'
    for (const [name, f] of Object.entries(files)) {
      const urls = Array.from({ length: f.n }, (_, i) => `${base}audio/${name}_${i + 1}.mp3`)
      this.files.push([name, urls])
      this.pending.add(name)
      if (f.gain !== undefined) this.wantTrim.set(name, f.gain)
      if (f.wait !== undefined) this.waitMs.set(name, f.wait * 1000)
    }
    for (const [k, v] of Object.entries(loops)) this.loopPoints.set(k, v)
    if (this.ctx) void this.loadFiles()
  }

  /** Downloads of the recordings, by URL (started by prefetch() on the title screen, or at the first tap). */
  private fetched = new Map<string, Promise<ArrayBuffer | null>>()
  private fetchAll(): void {
    for (const [, urls] of this.files) for (const u of urls) {
      if (!this.fetched.has(u)) this.fetched.set(u, fetch(u).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null))
    }
  }

  /**
   * Start downloading every recording now (no tap needed: only decoding needs the AudioContext). Resolves
   * when they have all arrived or failed, except the sounds named in `skip` (e.g. the music, which can
   * keep coming in after Play). Never rejects.
   */
  prefetch(skip: string[] = []): Promise<void> {
    this.fetchAll()
    const wait = this.files.filter(([n]) => !skip.includes(n)).flatMap(([, urls]) => urls.map((u) => this.fetched.get(u)))
    return Promise.all(wait).then(() => undefined)
  }

  /** Fetch and decode the recordings, one sound (all its variants) at a time, with a breather between. */
  private loading = false
  private async loadFiles(): Promise<void> {
    const ctx = this.ctx
    if (!ctx || this.loading) return
    this.loading = true
    // downloads all start now (the browser queues them; no work for the phone's main thread), decoding
    // goes one sound at a time in the listed order
    this.fetchAll()
    const fetched = this.fetched
    while (this.files.length) {
      const [name, urls] = this.files.shift()!
      const got = await Promise.all(urls.map(async (u) => {
        try {
          const data = await (fetched.get(u) ?? Promise.resolve(null))
          fetched.delete(u) // decoding takes the bytes; don't keep them around
          if (!data) return null
          // callback form too: older iPhones don't return a promise from decodeAudioData
          const b = await new Promise<AudioBuffer>((res, rej) => {
            const p = ctx.decodeAudioData(data, res, rej) as Promise<AudioBuffer> | undefined
            p?.then(res, rej)
          })
          const lp = this.loopPoints.get(u.slice(u.lastIndexOf('/') + 1, -4))
          if (lp) this.loopAt.set(b, lp)
          return b
        } catch {
          return null
        }
      }))
      const ok = got.filter((b): b is AudioBuffer => !!b)
      if (ok.length) {
        this.bank.set(name, ok)
        this.recorded.add(name)
        const t = this.wantTrim.get(name)
        if (t !== undefined) this.trim.set(name, t)
      }
      this.pending.delete(name)
      await new Promise((r) => setTimeout(r, 30))
    }
    this.loading = false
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

  /** Early reflections between two plank walls ~2 m apart: dense slaps over 0.2 s, dulled (mud and sacking). */
  private trenchWalls(ctx: AudioContext, mix: Mixer): ConvolverNode {
    if (this.walls) return this.walls
    const sr = ctx.sampleRate, n = Math.floor(sr * 0.22)
    const b = ctx.createBuffer(2, n, sr)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      let t = 0.002 + c * 0.0013, amp = 1
      while (t < 0.2) {
        const at = Math.floor(t * sr)
        for (let i = 0; i < sr * 0.0015 && at + i < n; i++) d[at + i] += (Math.random() * 2 - 1) * amp * (1 - i / (sr * 0.0015))
        t += 0.004 + Math.random() * 0.007
        amp *= 0.86
      }
      // one-pole low-pass at ~2.5 kHz: the walls swallow the top end
      const a = 1 - Math.exp((-2 * Math.PI * 2500) / sr)
      let y = 0
      for (let i = 0; i < n; i++) { y += a * (d[i] - y); d[i] = y }
    }
    const cv = ctx.createConvolver()
    cv.buffer = b
    cv.connect(mix.input('effects'))
    this.walls = cv
    return cv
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
    const al = ALIAS[name]
    if (al) { name = al.of; o = { ...o, rate: (o.rate ?? 1) * al.rate, volume: (o.volume ?? 1) * (al.volume ?? 1) } }
    const ctx = this.ctx, mix = this.mixer
    if (!ctx || !mix || ctx.state !== 'running') return null
    let list = this.bank.get(name)
    const dist = o.at ? o.at.distanceTo(this.listenerPos) : 0
    // skip far-away quiet sounds entirely
    if (dist > 160) return null
    // a distant recording (name_far) for 3D sounds more than 12 m away, when there is one
    let trim = this.trim.get(name) ?? 1
    if (dist > 12 && this.bank.has(name + '_far')) {
      list = this.bank.get(name + '_far')
      trim = this.trim.get(name + '_far') ?? 1
    }
    if (!list?.length) return null
    // ---- voice limit: how loud will this be where the player is?
    const ref = o.ref ?? 3
    const heard = (o.volume ?? 1) * trim * (o.at && dist > ref ? ref / (ref + 1.1 * (dist - ref)) : 1)
    if (o.at && !o.loop && heard < 0.012) return null // too far / quiet to hear: don't spend the phone's time on it
    const prio = o.at ? heard : heard + 10 // the player's own sounds (flat) beat everything in the world
    if (!o.loop) {
      const same = this.voices.filter((v) => v.name === name && !v.loop)
      if (same.length >= (PER_SOUND[name] ?? 5)) this.release(same[0])
      if (this.voices.length >= MAX_VOICES) {
        // replace the quietest (fading) sound, or skip this one if it would be the quietest
        let low: Voice | null = null, lowP = Infinity
        for (const v of this.voices) {
          if (v.loop) continue
          const p = v.prio * (1 - Math.min(0.9, (ctx.currentTime - v.t) / v.len))
          if (p < lowP) { low = v; lowP = p }
        }
        if (!low || lowP >= prio) return null
        this.release(low)
      }
    }
    const src = ctx.createBufferSource()
    src.buffer = list[(Math.random() * list.length) | 0]
    src.playbackRate.value = (o.rate ?? 1) * (0.96 + Math.random() * 0.08)
    src.loop = !!o.loop
    const lp = o.loop ? this.loopAt.get(src.buffer) : undefined
    if (lp) { src.loopStart = lp[0]; src.loopEnd = lp[1] }
    const g = ctx.createGain()
    g.gain.value = (o.volume ?? 1) * trim
    let tail: AudioNode = g
    src.connect(g)
    if (o.at) {
      // air takes the top end off far sounds; cover (the parapet) muffles them more and turns them down a little
      const occ = this.occlusion?.(o.at) ?? 0
      const cutoff = Math.max(900, 20000 * Math.exp(-dist / 60)) * (1 - 0.75 * occ)
      if (cutoff < 15000) {
        const f = ctx.createBiquadFilter()
        f.type = 'lowpass'
        f.frequency.value = cutoff
        f.Q.value = 0.5
        tail.connect(f)
        tail = f
      }
      g.gain.value *= 1 - 0.3 * occ
      const p = ctx.createPanner()
      // full 3D (HRTF) only near by: it is the costliest part on a phone and can't be heard far off
      p.panningModel = dist < 25 ? 'HRTF' : 'equalpower'
      p.distanceModel = 'inverse'
      p.refDistance = o.ref ?? 3
      p.rolloffFactor = 1.1
      p.maxDistance = 200
      p.positionX.value = o.at.x
      p.positionY.value = o.at.y
      p.positionZ.value = o.at.z
      tail.connect(p)
      tail = p
    }
    tail.connect(mix.input(o.group ?? 'effects'))
    let reverb = o.reverb ?? 0
    if (!o.at && reverb > 0 && this.enclosed > 0.01) {
      const k = this.enclosed
      const w = ctx.createGain()
      w.gain.value = 0.9 * k
      tail.connect(w)
      w.connect(this.trenchWalls(ctx, mix))
      g.gain.value *= 1 - 0.25 * k
      reverb *= 1 - 0.6 * k
    }
    if (reverb) {
      const s = ctx.createGain()
      s.gain.value = reverb
      tail.connect(s)
      s.connect(mix.reverbInput())
    }
    src.start(0, lp ? lp[0] : 0)
    const voice: Voice = { name, src, g, prio, t: ctx.currentTime, len: src.buffer.duration / src.playbackRate.value, loop: !!o.loop }
    this.voices.push(voice)
    src.onended = () => this.forget(voice)
    return { stop: () => { this.forget(voice); try { src.stop() } catch { /* already stopped */ } }, gain: g }
  }

  /** How many sounds are playing now (for tests and the debug overlay). */
  get voiceCount(): number { return this.voices.length }

  private forget(v: Voice): void {
    const i = this.voices.indexOf(v)
    if (i >= 0) this.voices.splice(i, 1)
  }

  /** Stop a sound early with a very short fade (no click). */
  private release(v: Voice): void {
    this.forget(v)
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    v.g.gain.cancelScheduledValues(t)
    v.g.gain.setValueAtTime(v.g.gain.value, t)
    v.g.gain.linearRampToValueAtTime(0, t + 0.04)
    try { v.src.stop(t + 0.05) } catch { /* already stopped */ }
  }
}
