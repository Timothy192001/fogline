// Sounds made by code (no files needed). They stand in until real CC0 recordings are dropped into
// public/sounds/ (see CREDITS.md); each maker returns a few variants so repeats don't sound identical.
//
// Everything here is plain sample maths: noise and sine waves shaped by envelopes and simple filters.

type Maker = (ctx: BaseAudioContext) => AudioBuffer[]

function buf(ctx: BaseAudioContext, seconds: number, fill: (d: Float32Array, sr: number) => void, stereo = false): AudioBuffer {
  const sr = ctx.sampleRate
  const b = ctx.createBuffer(stereo ? 2 : 1, Math.max(1, Math.floor(seconds * sr)), sr)
  const d = b.getChannelData(0)
  fill(d, sr)
  if (stereo) {
    // a slightly different copy on the right gives width to echoes
    const r = b.getChannelData(1)
    const off = Math.floor(sr * 0.011)
    for (let i = 0; i < r.length; i++) r[i] = d[Math.max(0, i - off)] * 0.9
  }
  normalise(d, 0.95)
  if (stereo) normalise(b.getChannelData(1), 0.9)
  return b
}

function normalise(d: Float32Array, peak: number): void {
  let m = 0
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]))
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m
}

/** One-pole low-pass, in place. f = cutoff Hz. */
function lowpass(d: Float32Array, sr: number, f: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * f) / sr)
  let y = 0
  for (let i = 0; i < d.length; i++) { y += a * (d[i] - y); d[i] = y }
}
function highpass(d: Float32Array, sr: number, f: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * f) / sr)
  let y = 0
  for (let i = 0; i < d.length; i++) { y += a * (d[i] - y); d[i] = d[i] - y }
}

function noise(n: number, seed: number): Float32Array {
  const d = new Float32Array(n)
  let s = seed * 9301 + 49297
  for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x7fffffff) * 2 - 1 }
  return d
}

function mixInto(dst: Float32Array, src: Float32Array, at: number, gain: number): void {
  for (let i = 0; i < src.length && at + i < dst.length; i++) if (at + i >= 0) dst[at + i] += src[i] * gain
}

/** A gunshot: sharp crack, a thump, and a rolling echo off the land. big = rifle (1) .. pistol (0). */
function gunshot(ctx: BaseAudioContext, seed: number, big: number): AudioBuffer {
  const len = 1.2 + big * 1.4
  return buf(ctx, len, (d, sr) => {
    const n = d.length
    // crack: bright noise, very fast decay
    const crack = noise(Math.floor(sr * 0.06), seed)
    highpass(crack, sr, 1800)
    for (let i = 0; i < crack.length; i++) crack[i] *= Math.exp(-i / (sr * (0.006 + big * 0.004)))
    mixInto(d, crack, 0, 1.0)
    // thump: low noise + falling sine
    const body = noise(Math.floor(sr * 0.4), seed + 1)
    lowpass(body, sr, 380 + big * 120)
    lowpass(body, sr, 600)
    for (let i = 0; i < body.length; i++) {
      const t = i / sr
      body[i] = body[i] * 3.2 * Math.exp(-t / (0.05 + big * 0.05)) + Math.sin(2 * Math.PI * (70 + 60 * Math.exp(-t * 30)) * t) * Math.exp(-t / 0.09) * 0.6
    }
    mixInto(d, body, 0, 0.9)
    // rolling echo: soft low noise that swells and dies, plus two late slaps
    const tail = noise(n, seed + 2)
    lowpass(tail, sr, 900)
    lowpass(tail, sr, 700)
    for (let i = 0; i < n; i++) {
      const t = i / sr
      const env = (1 - Math.exp(-t / 0.05)) * Math.exp(-t / (0.35 + big * 0.45))
      tail[i] *= env * (0.9 + 0.4 * Math.sin(t * 7.0 + seed))
    }
    mixInto(d, tail, Math.floor(sr * 0.03), 0.55 + big * 0.3)
    for (const [dt, g] of [[0.28 + (seed % 3) * 0.04, 0.22], [0.71 + (seed % 2) * 0.07, 0.12]] as const) {
      const slap = noise(Math.floor(sr * 0.25), seed + 7)
      lowpass(slap, sr, 600)
      for (let i = 0; i < slap.length; i++) slap[i] *= Math.exp(-i / (sr * 0.06))
      mixInto(d, slap, Math.floor(sr * dt * (0.6 + big * 0.4)), g * (0.5 + big))
    }
  }, true)
}

/** A short metal click (bolt, hammer, catch). pitch in Hz, dur seconds. */
function click(ctx: BaseAudioContext, seed: number, pitch: number, dur: number, scrape = 0): AudioBuffer {
  return buf(ctx, dur + scrape + 0.05, (d, sr) => {
    if (scrape > 0) {
      const s = noise(Math.floor(sr * scrape), seed + 3)
      highpass(s, sr, 2500)
      lowpass(s, sr, 7000)
      for (let i = 0; i < s.length; i++) { const t = i / s.length; s[i] *= Math.sin(Math.PI * t) * 0.35 }
      mixInto(d, s, 0, 1)
    }
    const at = Math.floor(sr * scrape)
    const k = noise(Math.floor(sr * dur), seed)
    highpass(k, sr, 1500)
    for (let i = 0; i < k.length; i++) {
      const t = i / sr
      const e = Math.exp(-t / (dur * 0.25))
      k[i] = k[i] * e * 0.8 + (Math.sin(2 * Math.PI * pitch * t) + 0.6 * Math.sin(2 * Math.PI * pitch * 2.31 * t)) * e * 0.5
    }
    mixInto(d, k, at, 1)
  })
}

/** Brass case bouncing on wood/mud. */
function shell(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.6, (d, sr) => {
    const hits = [[0, 1], [0.13 + (seed % 3) * 0.02, 0.55], [0.24 + (seed % 2) * 0.03, 0.3], [0.31, 0.15]]
    for (const [t0, g] of hits) {
      const f = 3900 + seed * 230 + Math.random() * 300
      const at = Math.floor(sr * t0)
      for (let i = 0; i < sr * 0.08 && at + i < d.length; i++) {
        const t = i / sr
        d[at + i] += g * Math.exp(-t / 0.018) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.47 * t))
      }
    }
  })
}

/** Hit marker sounds: tick for a hit, a heavier knock for a kill, a crack for a headshot. */
function tick(ctx: BaseAudioContext, f: number, dur: number, thump: number): AudioBuffer {
  return buf(ctx, dur + 0.02, (d, sr) => {
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (dur * 0.3)) * 0.7
        + Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t / 0.04) * thump
    }
  })
}

/** Wet hit on a body (used by gore later too). */
function flesh(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.25, (d, sr) => {
    const n = noise(d.length, seed)
    lowpass(n, sr, 1400)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * Math.exp(-t / 0.035) * 1.5 + Math.sin(2 * Math.PI * (140 - t * 200) * t) * Math.exp(-t / 0.05) * 0.6
    }
  })
}

/** Bullet into mud / sandbag: dull thud with a bit of spray. */
function thud(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.3, (d, sr) => {
    const n = noise(d.length, seed)
    lowpass(n, sr, 900)
    for (let i = 0; i < d.length; i++) d[i] = n[i] * Math.exp(-i / (sr * 0.03))
  })
}

const variants = (k: number, f: (seed: number) => AudioBuffer): AudioBuffer[] => Array.from({ length: k }, (_, i) => f(i + 1))

export const SFX: Record<string, Maker> = {
  rifle: (c) => variants(3, (s) => gunshot(c, s, 1)),
  pistol: (c) => variants(3, (s) => gunshot(c, s + 10, 0.35)),
  mg: (c) => variants(4, (s) => gunshot(c, s + 20, 0.8)),
  bolt_up: (c) => variants(2, (s) => click(c, s, 2600, 0.05)),
  bolt_back: (c) => variants(2, (s) => click(c, s + 4, 1900, 0.06, 0.07)),
  bolt_fwd: (c) => variants(2, (s) => click(c, s + 8, 2100, 0.07, 0.06)),
  bolt_down: (c) => variants(2, (s) => click(c, s + 12, 3000, 0.04)),
  clip: (c) => variants(2, (s) => click(c, s + 16, 1500, 0.1, 0.22)),
  revolver_open: (c) => variants(1, (s) => click(c, s + 20, 1700, 0.08, 0.04)),
  revolver_close: (c) => variants(1, (s) => click(c, s + 24, 2400, 0.06)),
  hammer: (c) => variants(2, (s) => click(c, s + 28, 3200, 0.03)),
  dry: (c) => variants(1, (s) => click(c, s + 30, 3600, 0.03)),
  shell: (c) => variants(3, (s) => shell(c, s)),
  hit: (c) => [tick(c, 2200, 0.05, 0)],
  kill: (c) => [tick(c, 1500, 0.09, 0.8)],
  headshot: (c) => [tick(c, 3100, 0.12, 1.0)],
  flesh: (c) => variants(3, (s) => flesh(c, s)),
  thud: (c) => variants(3, (s) => thud(c, s)),
}

/** Register every code-made sound with the audio manager. */
export function defineAll(audio: { define(name: string, make: Maker): void }): void {
  for (const [name, make] of Object.entries(SFX)) audio.define(name, make)
}
