// Music that follows the fight (plan Step 95): the sound of the layers that rules/music.ts decides on.
// All made by code with Web Audio (original: drones, pulses and drum patterns, no melodies from anywhere else), plus
// the recorded ambience loop the soundscape already plays (its level is the `bed` layer). Everything goes into the
// mixer's music group, so the Music slider, Master and mute cover it, and suspending the AudioContext (tab hidden)
// silences it like everything else.
//
//   calm   a soft low pad of detuned triangles, the chord drifting every few bars
//   tense  a slow heartbeat thump and a thin, beating high hum
//   fight  muted drums on an eighth-note grid: a small timpani and a damped snare
//   boss   a deep detuned saw drone under a slow great drum
// Stingers: a short timpani roll into a swelling low chord when a round starts; a soft falling figure when it ends.
import type { Audio } from '../engine/audio.ts'
import { MusicMind, tempo, MUSIC, type Layer, type MusicInputs } from './rules/music.ts'

/** Tim: change these. How loud each code-made layer is at level 1 (before the Music slider). */
export const MUSIC_MIX = {
  calm: 0.16,
  tense: 0.22,
  fight: 0.5,
  boss: 0.42,
  stinger: 0.5,
  /** The pad's chords (MIDI note numbers, low to high); it drifts to the next every `padBars` bars of 8 eighths. */
  pad: [[38, 45, 53, 57], [34, 46, 50, 53], [36, 43, 52, 55], [33, 45, 52, 57]] as number[][],
  padBars: 4,
  /** Fight pattern, eight eighths: 't' timpani, 'T' accented timpani, 's' snare, 'g' ghost snare, '.' rest. */
  drums: ['T.t.s..t', 'T.t.s.gs'],
  /** Boss great drum on these eighths. */
  bossHits: [0, 5],
}

const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12)
type Code = Exclude<Layer, 'bed'>
const CODE: readonly Code[] = ['calm', 'tense', 'fight', 'boss']

export class Music {
  readonly mind = new MusicMind()
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private g = {} as Record<Code, GainNode>
  private noise: AudioBuffer | null = null
  private pad: OscillatorNode[] = []
  private next = 0
  private step = 0
  private padChord = 0
  /** Set by the game: the soundscape's recorded bed follows the `bed` layer through this. */
  onBed: ((level: number) => void) | null = null
  /** Last stinger played (for ?debug and the headless check). */
  lastSting: { kind: 'start' | 'end'; at: number } | null = null
  /** Last frame's inputs (for ?debug and the headless check). */
  last: MusicInputs | null = null

  constructor(private audio: Audio) {}

  /** Each frame: decide the levels, follow them with the layer gains, keep the drums going. */
  update(dt: number, i: MusicInputs): void {
    const sting = this.mind.update(dt, i)
    this.last = i
    this.onBed?.(this.mind.levels.bed)
    const ctx = this.audio.ctx
    if (!ctx || ctx.state !== 'running' || !this.audio.mixer) return
    if (!this.ctx) this.build(ctx)
    const t = ctx.currentTime
    // the levels are already rate-capped; the short time constant only rounds off the frame steps
    for (const k of CODE) this.g[k].gain.setTargetAtTime(this.mind.levels[k] * MUSIC_MIX[k], t, 0.08)
    if (sting) this.sting(sting, t + 0.05)
    this.schedule(t)
  }

  /** The layer gains as they are now (0..1 of each layer's full level), for the headless check. */
  gains(): Record<Layer, number> {
    const r = { bed: this.mind.levels.bed } as Record<Layer, number>
    for (const k of CODE) r[k] = this.ctx ? this.g[k].gain.value / MUSIC_MIX[k] : 0
    return r
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.connect(this.audio.mixer!.input('music'))
    for (const k of CODE) {
      const g = ctx.createGain()
      g.gain.value = 0
      g.connect(this.out)
      this.g[k] = g
    }
    // white noise for the snare and rumbles
    const n = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate)
    const d = n.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = n
    // calm: a pad of detuned triangles through a slowly breathing low-pass
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 0.7
    f.connect(this.g.calm)
    this.lfo(ctx, 0.045, 180, f.frequency)
    for (const m of MUSIC_MIX.pad[0]) for (const det of [-6, 5]) {
      const o = ctx.createOscillator()
      o.type = 'triangle'; o.frequency.value = hz(m); o.detune.value = det
      const og = ctx.createGain(); og.gain.value = 0.22
      o.connect(og); og.connect(f); o.start()
      this.pad.push(o)
    }
    // tense: the thin high hum (two close tones beating), breathing in and out
    const hum = ctx.createGain(); hum.gain.value = 0.05
    this.lfo(ctx, 0.11, 0.035, hum.gain)
    hum.connect(this.g.tense)
    for (const m of [86, 87]) {
      const o = ctx.createOscillator()
      o.type = 'sine'; o.frequency.value = hz(m)
      o.connect(hum); o.start()
    }
    // boss: deep detuned saws and a low tritone, through a dark resonant low-pass that slowly opens and shuts
    const bf = ctx.createBiquadFilter()
    bf.type = 'lowpass'; bf.frequency.value = 210; bf.Q.value = 3
    this.lfo(ctx, 0.07, 90, bf.frequency)
    bf.connect(this.g.boss)
    for (const [m, det, type, v] of [[26, -8, 'sawtooth', 0.3], [26, 7, 'sawtooth', 0.3], [32, 0, 'square', 0.12], [38, 3, 'sawtooth', 0.12]] as [number, number, OscillatorType, number][]) {
      const o = ctx.createOscillator()
      o.type = type; o.frequency.value = hz(m); o.detune.value = det
      const og = ctx.createGain(); og.gain.value = v
      o.connect(og); og.connect(bf); o.start()
    }
    this.next = ctx.currentTime + 0.1
  }

  /** A slow sine wobble of `depth` added to a parameter. */
  private lfo(ctx: AudioContext, rate: number, depth: number, p: AudioParam): void {
    const o = ctx.createOscillator()
    o.frequency.value = rate
    const g = ctx.createGain(); g.gain.value = depth
    o.connect(g); g.connect(p); o.start()
  }

  /** The eighth-note grid, a quarter second ahead of the clock: heartbeat, drums, great drum, pad chord changes. */
  private schedule(now: number): void {
    const L = this.mind.levels
    if (this.next < now) this.next = now + 0.05 // back from a suspend: don't rush to catch up
    while (this.next < now + 0.25) {
      const t = this.next, s = this.step % 8
      if (L.tense > 0.02 && (s === 0 || s === 1)) this.thump(t, s === 0 ? 1 : 0.6)
      if (L.fight > 0.02) {
        const bar = MUSIC_MIX.drums[Math.floor(this.step / 8) % MUSIC_MIX.drums.length]
        const c = bar[s]
        if (c === 't' || c === 'T') this.timpani(t, c === 'T' ? 1 : 0.65)
        else if (c === 's' || c === 'g') this.snare(t, c === 's' ? 0.8 : 0.3)
      }
      if (L.boss > 0.02 && MUSIC_MIX.bossHits.includes(s)) this.greatDrum(t, s === 0 ? 1 : 0.7)
      if (this.step % (8 * MUSIC_MIX.padBars) === 0) this.padNext(t)
      this.step++
      this.next += 60 / tempo(L) / 2
    }
  }

  private padNext(t: number): void {
    const ch = MUSIC_MIX.pad[this.padChord = (this.padChord + 1) % MUSIC_MIX.pad.length]
    this.pad.forEach((o, i) => o.frequency.setTargetAtTime(hz(ch[i >> 1]), t, 1.2))
  }

  /** A pitched drum hit: a sine falling from `f0` to `f1`, with a short noise thud. */
  private hit(dest: AudioNode, t: number, f0: number, f1: number, decay: number, vol: number, thud = 0.3, thudHz = 400): void {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.4)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.006)
    g.gain.setTargetAtTime(0, t + 0.01, decay / 4)
    o.connect(g); g.connect(dest)
    o.start(t); o.stop(t + decay + 0.1)
    if (thud > 0 && this.noise) {
      const n = ctx.createBufferSource(); n.buffer = this.noise
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = thudHz
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(vol * thud, t)
      ng.gain.setTargetAtTime(0, t + 0.005, 0.03)
      n.connect(f); f.connect(ng); ng.connect(dest)
      n.start(t); n.stop(t + 0.25)
    }
  }

  private thump(t: number, k: number): void { this.hit(this.g.tense, t, 70, 46, 0.5, 0.9 * k, 0.15, 200) }
  private timpani(t: number, k: number): void { this.hit(this.g.fight, t, 98, 73, 0.7, 0.75 * k, 0.35, 500) }
  private greatDrum(t: number, k: number): void { this.hit(this.g.boss, t, 62, 33, 1.6, 1.1 * k, 0.6, 180) }

  /** A damped snare: band-passed noise, cut short (as if a cloth lay over the head). */
  private snare(t: number, k: number, dest: AudioNode = this.g.fight): void {
    const ctx = this.ctx!
    if (!this.noise) return
    const n = ctx.createBufferSource(); n.buffer = this.noise
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.9
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.5 * k, t + 0.003)
    g.gain.setTargetAtTime(0, t + 0.004, 0.035)
    n.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest)
    n.start(t, Math.random() * 0.3); n.stop(t + 0.2)
    this.hit(dest, t, 190, 160, 0.12, 0.25 * k, 0)
  }

  /** Round start / round end stingers (straight into the music bus, over the layers). */
  private sting(kind: 'start' | 'end', t: number): void {
    const ctx = this.ctx!
    this.lastSting = { kind, at: t }
    const bus = ctx.createGain()
    bus.gain.value = MUSIC_MIX.stinger * (kind === 'start' ? MUSIC.stinger.start : MUSIC.stinger.end)
    bus.connect(this.out!)
    setTimeout(() => bus.disconnect(), 7000)
    if (kind === 'start') {
      // a timpani roll that speeds up and swells, then a hit under a low open chord that blooms and fades
      let at = t, gap = 0.16
      for (let i = 0; i < 9; i++) { this.hit(bus, at, 90, 70, 0.5, 0.25 + 0.06 * i, 0.3, 500); at += gap; gap *= 0.88 }
      this.hit(bus, at, 110, 55, 1.4, 1.1, 0.6, 300)
      this.chord(bus, at, [38, 45, 50, 57], 'sawtooth', 0.6, 2.8, 300, 1600)
    } else {
      // one soft low hit, then a slow falling figure on a muted pad
      this.hit(bus, t, 80, 52, 1.6, 0.7, 0.25, 250)
      ;[69, 65, 62].forEach((m, i) => this.chord(bus, t + 0.25 + i * 0.75, [m - 12, m], 'triangle', 0.45, 2.2, 700, 900))
    }
  }

  /** Notes swelling in over `rise`.. and dying away over `len` s, through a low-pass that opens from `f0` to `f1`. */
  private chord(dest: AudioNode, t: number, notes: number[], type: OscillatorType, vol: number, len: number, f0: number, f1: number): void {
    const ctx = this.ctx!
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(f0, t)
    f.frequency.exponentialRampToValueAtTime(f1, t + len * 0.35)
    f.frequency.exponentialRampToValueAtTime(f0, t + len)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol / notes.length, t + Math.min(0.5, len * 0.2))
    g.gain.setTargetAtTime(0, t + len * 0.4, len / 5)
    f.connect(g); g.connect(dest)
    for (const m of notes) for (const det of [-5, 6]) {
      const o = ctx.createOscillator()
      o.type = type; o.frequency.value = hz(m); o.detune.value = det
      o.connect(f); o.start(t); o.stop(t + len + 0.5)
    }
  }
}
