// Sounds made by code (no files needed), plus the list of real CC0 recordings in public/audio/ that
// replace them once downloaded (see RECORDED below and CREDITS.md). The code-made ones stay as the
// fallback: if a file is missing or can't be decoded, the game simply keeps the code-made sound.
// Each maker returns a few variants so repeats don't sound identical.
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

/** A bullet glancing off iron: a crack, then a falling "pee-oww" whine (noise through a resonator that
 *  sweeps down, plus a thin tone), with a little wobble from the tumbling bullet. */
function ricochet(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.75, (d, sr) => {
    const n = noise(d.length, seed + 60)
    const f0 = 2600 + (seed % 3) * 600, f1 = f0 * (0.42 + (seed % 2) * 0.1)
    let y1 = 0, y2 = 0, ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const f = f1 + (f0 - f1) * Math.exp(-t / 0.22) + Math.sin(t * (38 + seed * 7)) * 60
      const w = (2 * Math.PI * f) / sr, r = 0.997
      const y = 2 * r * Math.cos(w) * y1 - r * r * y2 + n[i] * 0.02
      y2 = y1; y1 = y
      ph += w
      const env = (1 - Math.exp(-t / 0.012)) * Math.exp(-t / 0.2)
      d[i] = (y * 0.8 + Math.sin(ph) * 0.35) * env + n[i] * Math.exp(-t / 0.006) * 0.9
    }
  })
}

/** A bullet striking iron (picket, sheet): a hard click and a short inharmonic ring. */
function ping(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.4, (d, sr) => {
    const n = noise(d.length, seed + 70)
    highpass(n, sr, 2000)
    const f = 1500 + seed * 330
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * Math.exp(-t / 0.004) * 1.2
        + (Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.09) + 0.6 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t / 0.05)
          + 0.35 * Math.sin(2 * Math.PI * f * 5.4 * t) * Math.exp(-t / 0.03)) * 0.5
    }
  })
}

/** A foot dragged through mud (wet: low, swelling noise) or scraped on boards (dry: brighter, grainy). */
function drag(ctx: BaseAudioContext, seed: number, wet: boolean): AudioBuffer {
  return buf(ctx, 0.6, (d, sr) => {
    const n = noise(d.length, seed + 80)
    lowpass(n, sr, wet ? 700 : 2200)
    if (!wet) highpass(n, sr, 300)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const env = Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 1.5 * (wet ? 1 + 0.5 * Math.sin(t * 60 + seed) : 0.8 + 0.4 * Math.random())
      d[i] = n[i] * env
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

/** The player's own heart when badly hurt: lub-dub, deep with a bit of 110 Hz so phone speakers carry it. */
function heartbeat(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 0.75, (d, sr) => {
    const beat = (at: number, k: number) => {
      const n = noise(Math.floor(sr * 0.2), 77 + k)
      lowpass(n, sr, 160)
      let ph = 0
      for (let i = 0; i < n.length; i++) {
        const t = i / sr, f = 62 - 22 * Math.min(1, t / 0.1)
        ph += (2 * Math.PI * f) / sr
        const env = Math.min(1, t / 0.008) * Math.exp(-t / 0.055)
        n[i] = (Math.sin(ph) + 0.35 * Math.sin(ph * 1.9) + n[i] * 2) * env * k
      }
      mixInto(d, n, Math.floor(at * sr), 1)
    }
    beat(0, 1)
    beat(0.27, 0.7)
  })
}

/** Heavy breathing when hurt: a ragged in-breath and a longer, darker out-breath. */
function breath(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.7, (d, sr) => {
    const inn = noise(Math.floor(sr * 0.55), seed + 90), out = noise(Math.floor(sr * 0.8), seed + 95)
    highpass(inn, sr, 700); lowpass(inn, sr, 3200)
    highpass(out, sr, 250); lowpass(out, sr, 1300)
    const shape = (n: Float32Array, rough: number) => {
      for (let i = 0; i < n.length; i++) {
        const u = i / n.length
        n[i] *= Math.sin(Math.PI * Math.min(1, u * 1.4)) ** 1.5 * (1 + rough * Math.sin(i / sr * 2 * Math.PI * (9 + seed)))
      }
    }
    shape(inn, 0.4); shape(out, 0.25)
    mixInto(d, inn, 0, 0.7)
    mixInto(d, out, Math.floor(sr * (0.7 + seed * 0.05)), 1)
  })
}

/** A cough (Step 51, gas): two or three harsh barks, each a burst of throat noise with a short buzz under it. */
function cough(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.1, (d, sr) => {
    const barks = 2 + (seed % 2)
    let at = 0
    for (let b = 0; b < barks; b++) {
      const len = Math.floor(sr * (0.16 + 0.05 * ((seed + b) % 3)))
      const n = noise(len, seed * 7 + b)
      highpass(n, sr, 380); lowpass(n, sr, 2400 - b * 300)
      let ph = 0
      for (let i = 0; i < len; i++) {
        const u = i / len, t = i / sr
        ph += (115 - u * 30 + seed * 6) / sr; ph -= Math.floor(ph)
        const env = Math.min(1, u * 25) * Math.pow(1 - u, 1.6)
        n[i] = (n[i] * 0.85 + (ph < 0.2 ? 0.35 : -0.08) * (1 - u)) * env * (1 + 0.3 * Math.sin(t * 2 * Math.PI * 47))
      }
      mixInto(d, n, Math.floor(at), 1 - b * 0.15)
      at += len + sr * (0.08 + 0.04 * ((seed + b) % 2))
    }
    normalise(d, 0.85)
  })
}

/** The gas alarm (Step 52): a hand-cranked siren, winding up, wailing, winding down, twice; a rough, reedy tone. */
function siren(ctx: BaseAudioContext): AudioBuffer {
  const dur = 5.2
  return buf(ctx, dur, (d, sr) => {
    let ph = 0
    const n = noise(d.length, 77)
    lowpass(n, sr, 900)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, c = (t % 2.6) / 2.6 // one crank cycle
      const wind = c < 0.45 ? Math.sin((c / 0.45) * Math.PI / 2) : c < 0.7 ? 1 : 1 - ((c - 0.7) / 0.3) ** 1.3
      const f = 180 + 560 * wind * (1 + 0.01 * Math.sin(t * 37))
      ph += f / sr; ph -= Math.floor(ph)
      const tone = Math.sin(2 * Math.PI * ph) * 0.55 + (ph < 0.5 ? 0.3 : -0.3) + Math.sin(4 * Math.PI * ph) * 0.2
      const env = Math.min(1, t / 0.2) * Math.min(1, (dur - t) / 0.4) * (0.35 + 0.65 * wind)
      d[i] = (tone + n[i] * 0.4) * env
    }
    lowpass(d, sr, 3800)
    normalise(d, 0.8)
  })
}

/** A struck shell-case gong (Step 52): a few clangorous, inharmonic partials that ring and beat, struck three times. */
function gong(ctx: BaseAudioContext): AudioBuffer {
  const dur = 4.5
  return buf(ctx, dur, (d, sr) => {
    const parts: [number, number, number][] = [[310, 1, 1.6], [537, 0.7, 1.2], [806, 0.5, 0.9], [1167, 0.35, 0.6], [1623, 0.2, 0.4], [311.8, 0.6, 1.6]]
    const strikes = [0, 0.75, 1.5]
    for (const st of strikes) {
      const o = Math.floor(st * sr)
      for (let i = o; i < d.length; i++) {
        const t = (i - o) / sr
        let x = 0
        for (const [f, a, tau] of parts) x += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / tau)
        d[i] += x * Math.min(1, t * 400) * 0.5
      }
      const click = noise(Math.floor(sr * 0.02), 5 + o)
      mixInto(d, click, o, 0.6)
    }
    normalise(d, 0.85)
  })
}

/** The Mudborn's wire lash (Step 55): a whip-crack, then barbed wire rattling and singing as it pulls taut. */
function wirelash(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.1, (d, sr) => {
    const crack = noise(Math.floor(sr * 0.03), seed + 600)
    highpass(crack, sr, 1800)
    for (let i = 0; i < crack.length; i++) crack[i] *= Math.exp(-i / (sr * 0.006))
    mixInto(d, crack, 0, 1)
    const n = noise(d.length, seed + 610)
    highpass(n, sr, 2500)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      // rattling: noise in short bursts; singing: a thin metal whine that falls away
      const rattle = n[i] * (0.5 + 0.5 * Math.sign(Math.sin(2 * Math.PI * (28 + seed * 3) * t))) * Math.exp(-t / 0.35) * 0.45
      const sing = Math.sin(2 * Math.PI * (2300 - 600 * t) * t) * Math.exp(-t / 0.25) * 0.15
      d[i] += (rattle + sing) * Math.min(1, t * 60)
    }
    normalise(d, 0.8)
  })
}

/** A melee swing through the air (Step 11): a short band of noise that rises and falls. */
function swoosh(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.32, (d, sr) => {
    const n = noise(d.length, seed + 400)
    highpass(n, sr, 500 + seed * 60); lowpass(n, sr, 2600 + seed * 200)
    for (let i = 0; i < d.length; i++) { const u = i / d.length; d[i] = n[i] * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 2.2 }
    normalise(d, 0.6)
  })
}

/** A bayonet thrust (Step 42): a short, thin rush of air with a faint ring of steel. */
function stab(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.2, (d, sr) => {
    const n = noise(d.length, seed + 520)
    highpass(n, sr, 1400); lowpass(n, sr, 5200)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, u = i / d.length
      d[i] = n[i] * Math.sin(Math.PI * Math.min(1, u * 1.6)) ** 3 + Math.sin(2 * Math.PI * (3150 + seed * 140) * t) * Math.exp(-t / 0.06) * 0.08
    }
    normalise(d, 0.55)
  })
}

/** The entrenching tool's blade biting in (Step 42): a wet thunk with a short clang of the steel. */
function chop(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.3, (d, sr) => {
    const n = noise(d.length, seed + 610)
    lowpass(n, sr, 1700)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * Math.exp(-t / 0.04) * 1.4 + Math.sin(2 * Math.PI * (95 - t * 90) * t) * Math.exp(-t / 0.06) * 0.7 +
        (Math.sin(2 * Math.PI * (1870 + seed * 90) * t) + 0.6 * Math.sin(2 * Math.PI * (2930 + seed * 70) * t)) * Math.exp(-t / 0.05) * 0.12
    }
    normalise(d, 0.8)
  })
}

/**
 * An officer's trench whistle (a pea whistle): a shrill ~3 kHz note with the pea's fast, uneven trill,
 * a little breath, and the blasts given (seconds, gap between). seed varies the pitch and trill.
 */
function whistle(ctx: BaseAudioContext, seed: number, blasts: number[]): AudioBuffer {
  const gap = 0.16
  const len = blasts.reduce((a, b) => a + b + gap, 0) + 0.15
  return buf(ctx, len, (d, sr) => {
    const f0 = 2750 + seed * 110
    const air = noise(d.length, seed + 300)
    highpass(air, sr, 1800); lowpass(air, sr, 5200)
    let r = seed * 7919 + 13
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    let at = 0
    for (const dur of blasts) {
      const i0 = Math.floor(at * sr), n = Math.floor(dur * sr)
      let ph = 0, tph = 0, rate = 26 + rnd() * 8
      for (let i = 0; i < n && i0 + i < d.length; i++) {
        const t = i / sr
        if (i % 512 === 0) rate += (28 + seed * 2 - rate) * 0.2 + (rnd() - 0.5) * 6 // the pea never spins evenly
        tph += (2 * Math.PI * rate) / sr
        const trill = Math.sin(tph)
        const blow = Math.min(1, t / 0.025) * Math.min(1, (dur - t) / 0.06) * (1 - 0.15 * Math.exp(-t / 0.08)) // a puff, held, cut off
        const f = f0 * (0.97 + 0.03 * Math.min(1, t / 0.05)) + trill * 110 // scoops up to pitch, warbles
        ph += (2 * Math.PI * f) / sr
        const tone = Math.sin(ph) + 0.18 * Math.sin(2 * ph) + 0.05 * Math.sin(3 * ph)
        d[i0 + i] += blow * (tone * (0.62 + 0.38 * trill) + air[i0 + i] * 0.35)
      }
      at += dur + gap
    }
  })
}

/**
 * A small petrol generator. `run`: one second of a single-cylinder engine at ~13 firings a second (a loop:
 * the firings fit the second exactly), each a dull thump of low noise and a 50 Hz knock, with the valve tick and
 * a steady mechanical hum under it. Otherwise a cough: a few uneven firings that catch and die.
 */
function engine(ctx: BaseAudioContext, seed: number, run: boolean): AudioBuffer {
  return buf(ctx, run ? 1 : 1.3, (d, sr) => {
    const n = noise(d.length, seed + 700)
    lowpass(n, sr, 380)
    let r = seed * 2731 + 5
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    const fires = run ? Array.from({ length: 13 }, (_, k) => k / 13) : [0.05, 0.31, 0.44, 0.52, 0.71, 0.95]
    for (const [k, at] of fires.entries()) {
      const i0 = Math.floor(at * sr), g = run ? 0.85 + rnd() * 0.3 : 0.5 + rnd() * 0.7 * (k < 4 ? 1 : 0.6)
      for (let i = 0; i < sr * 0.07; i++) {
        const j = (i0 + i) % d.length
        if (!run && i0 + i >= d.length) break
        const t = i / sr, env = Math.exp(-t / 0.018)
        d[j] += g * env * (n[j] * 1.6 + Math.sin(2 * Math.PI * 52 * t) * 0.8)
        if (i < sr * 0.004) d[j] += g * 0.12 * (rnd() * 2 - 1) // the valve's tick
      }
    }
    if (run) for (let i = 0; i < d.length; i++) d[i] += Math.sin((2 * Math.PI * 104 * i) / sr) * 0.05
    normalise(d, run ? 0.5 : 0.6)
  })
}

/** A cork pulled from a bottle: a short hollow pop (a tone that drops as the neck lets go) and a breath of air. */
function cork(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.25, (d, sr) => {
    const n = noise(d.length, seed + 900)
    highpass(n, sr, 900)
    let ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const f = 620 + seed * 40 - t * 1400
      ph += (2 * Math.PI * Math.max(200, f)) / sr
      d[i] = Math.sin(ph) * Math.exp(-t / 0.035) * 0.9 + n[i] * Math.exp(-t / 0.012) * 0.6 + n[i] * 0.04 * Math.exp(-t / 0.12)
    }
    normalise(d, 0.6)
  })
}

/** Gulps: two or three swallows, each a low wet thump with a glug of bubbles. */
function gulp(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.1, (d, sr) => {
    const n = noise(d.length, seed + 950)
    lowpass(n, sr, 700)
    const at = seed % 2 ? [0.05, 0.38, 0.7] : [0.08, 0.45]
    for (const a of at) {
      const i0 = Math.floor(a * sr)
      let ph = 0
      for (let i = 0; i < sr * 0.22 && i0 + i < d.length; i++) {
        const t = i / sr
        const f = 140 + 160 * Math.exp(-t / 0.05) + Math.sin(t * 90) * 30
        ph += (2 * Math.PI * f) / sr
        const env = Math.min(1, t / 0.01) * Math.exp(-t / 0.07)
        d[i0 + i] += env * (Math.sin(ph) * 0.8 + n[i0 + i] * 0.5)
      }
    }
    normalise(d, 0.55)
  })
}

/** The electrified wire (Step 32, a loop): a mains hum with its buzz, and sharp crackles as it arcs. */
function zap(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 2, (d, sr) => {
    const n = noise(d.length, 1201)
    highpass(n, sr, 2200)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = Math.sin(2 * Math.PI * 100 * t) * 0.16 + Math.sign(Math.sin(2 * Math.PI * 50 * t)) * 0.06 + n[i] * 0.05
    }
    let r = 77
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    for (let k = 0; k < 22; k++) {
      const i0 = Math.floor(rnd() * (d.length - sr * 0.05)), len = Math.floor(sr * (0.005 + rnd() * 0.03)), g = 0.4 + rnd() * 0.8
      for (let i = 0; i < len; i++) d[i0 + i] += n[(i0 + i * 3) % d.length] * g * 4 * Math.exp(-i / (len * 0.4))
    }
    normalise(d, 0.6)
  })
}

/** Burning petrol (Step 32, a loop): a low roar of flame with pops and crackles. */
function blaze(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 2.5, (d, sr) => {
    const n = noise(d.length, 1301)
    const roar = Float32Array.from(n)
    lowpass(roar, sr, 300); lowpass(roar, sr, 300)
    highpass(n, sr, 1800)
    for (let i = 0; i < d.length; i++) d[i] = roar[i] * 3 * (0.8 + 0.2 * Math.sin(i / sr * 7))
    let r = 31
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    for (let k = 0; k < 40; k++) {
      const i0 = Math.floor(rnd() * (d.length - sr * 0.02)), len = Math.floor(sr * (0.002 + rnd() * 0.01)), g = 0.3 + rnd()
      for (let i = 0; i < len; i++) d[i0 + i] += n[i0 + i] * g * 3 * Math.exp(-i / (len * 0.3))
    }
    normalise(d, 0.6)
  })
}

/** Petrol catching (Step 32): a rising whoomph of air. */
function whoosh(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.4, (d, sr) => {
    const n = noise(d.length, seed + 1400)
    lowpass(n, sr, 900)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.12) / 0.4) + Math.sin(2 * Math.PI * (45 + t * 30) * t) * 0.3 * Math.exp(-t / 0.3)
    }
    normalise(d, 0.8)
  })
}

/** A spring mine jumping out of the mud (Step 32): a sharp click and a metal twang. */
function spring(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.45, (d, sr) => {
    const n = noise(d.length, seed + 1500)
    highpass(n, sr, 2500)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * Math.exp(-t / 0.006) + Math.sin(2 * Math.PI * (880 + seed * 30) * t) * Math.exp(-t / 0.09) * 0.5 + Math.sin(2 * Math.PI * 1760 * t) * Math.exp(-t / 0.04) * 0.2
    }
    normalise(d, 0.7)
  })
}

/** A field message form being unfolded: a soft slide of paper and a scatter of crisp crackles. */
function paper(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.75, (d, sr) => {
    const n = noise(d.length, seed + 500)
    highpass(n, sr, 1500); highpass(n, sr, 1500)
    let r = seed * 4931 + 7
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    // the slide: two swells as the sheet opens
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * 0.18 * (Math.exp(-(((t - 0.12) / 0.07) ** 2)) + 0.7 * Math.exp(-(((t - 0.38) / 0.09) ** 2)))
    }
    // crackles: short sharp ticks clustered where the paper flexes
    for (let k = 0; k < 38; k++) {
      const at = (rnd() < 0.55 ? 0.05 + rnd() * 0.18 : 0.28 + rnd() * 0.25) * sr
      const len = Math.floor(sr * (0.002 + rnd() * 0.008)), g = 0.25 + rnd() * 0.75
      for (let i = 0; i < len && at + i < d.length; i++) d[Math.floor(at) + i] += n[(Math.floor(at) * 7 + i) % n.length] * g * Math.exp(-i / (len * 0.3))
    }
  })
}

/** Ears ringing after a blow or a blast: a thin high tone with a slow beat, swelling in and dying away. */
function ring(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 4.5, (d, sr) => {
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const env = Math.min(1, t / 0.35) * Math.exp(-t / 1.6)
      d[i] = env * (Math.sin(2 * Math.PI * 3900 * t) + 0.8 * Math.sin(2 * Math.PI * 3905.5 * t) + 0.15 * Math.sin(2 * Math.PI * 7420 * t))
    }
  })
}

/**
 * Steam from an overheated water-cooled machine gun: a breathy hiss from the vent with the water
 * bubbling and spitting in the jacket. 3 s, loops (its swells repeat a whole number of times).
 */
function steam(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 3, (d, sr) => {
    const hiss = noise(d.length, 61), boil = noise(d.length, 67)
    highpass(hiss, sr, 1600); lowpass(hiss, sr, 7000)
    lowpass(boil, sr, 600); highpass(boil, sr, 120)
    let r = 5
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    const pops = new Float32Array(d.length)
    for (let k = 0; k < 40; k++) {
      const at = Math.floor(rnd() * d.length), len = Math.floor(sr * (0.01 + rnd() * 0.03)), g = 0.5 + rnd()
      for (let i = 0; i < len; i++) pops[(at + i) % d.length] += boil[(at + i) % d.length] * g * Math.sin((Math.PI * i) / len)
    }
    for (let i = 0; i < d.length; i++) {
      const u = i / d.length
      const swell = 0.75 + 0.15 * Math.sin(u * Math.PI * 2 * 3) + 0.1 * Math.sin(u * Math.PI * 2 * 7 + 1)
      d[i] = hiss[i] * swell * 0.6 + pops[i] * 1.6
    }
  })
}

/** Bullet into planks / crates: a hollow knock with a splintery edge. */
function wood(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.22, (d, sr) => {
    const n = noise(d.length, seed + 40)
    highpass(n, sr, 900)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, f = 330 + seed * 45
      d[i] = n[i] * Math.exp(-t / 0.012) * 0.8 + (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2.7 * t)) * Math.exp(-t / 0.035) * 0.7
    }
  })
}

/** Barbed wire shaken on its pickets: a tangle of small metal ticks. */
function rattle(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.45, (d, sr) => {
    const r = noise(60, seed + 50)
    for (let k = 0; k < 30; k++) {
      const at = Math.floor(((r[k] + 1) / 2) * 0.35 * sr), f = 2800 + ((r[k + 30] + 1) / 2) * 3500
      const g = 0.3 + 0.7 * (1 - at / (0.35 * sr))
      for (let i = 0; i < sr * 0.02 && at + i < d.length; i++) d[at + i] += Math.sin(2 * Math.PI * f * i / sr) * Math.exp(-i / (sr * 0.004)) * g
    }
  })
}

/** Make a buffer loop without a click: fade the tail over the head. */
function loopify(d: Float32Array, sr: number, fade = 0.4): void {
  const n = Math.floor(sr * fade)
  for (let i = 0; i < n; i++) {
    const k = i / n
    d[i] = d[i] * k + d[d.length - n + i] * (1 - k)
  }
  // the tail is now duplicated at the head: shorten by moving the end in (callers ignore the last n)
}

/**
 * A dead throat: a low buzzing pulse (the voice) through two moving resonances (the mouth), wobbling
 * pitch, breath noise and a rattle. pitch Hz, dur s, rasp 0..1.
 */
function voice(ctx: BaseAudioContext, seed: number, pitch: number, dur: number, rasp: number, rise = 0): AudioBuffer {
  return buf(ctx, dur, (d, sr) => {
    const n = d.length
    const nz = noise(n, seed)
    let ph = 0
    // two-pole resonators (formants)
    const res = (f: number, q: number) => {
      const w = (2 * Math.PI * f) / sr, r = Math.exp(-w / (2 * q))
      return { a1: 2 * r * Math.cos(w), a2: -r * r, y1: 0, y2: 0 }
    }
    const f1 = res(420 + (seed % 3) * 60, 4), f2 = res(980 + (seed % 4) * 90, 6)
    for (let i = 0; i < n; i++) {
      const t = i / sr, u = t / dur
      const env = Math.min(1, t / 0.12) * Math.pow(1 - u, 0.6) * (0.8 + 0.2 * Math.sin(t * 9 + seed))
      const f = pitch * (1 + rise * u) * (1 + 0.05 * Math.sin(t * 5.3 + seed) + 0.04 * Math.sin(t * 13.1)) * (1 + (Math.random() - 0.5) * 0.03 * rasp)
      ph += f / sr
      ph -= Math.floor(ph)
      // buzzy pulse + rattle (amplitude flutter)
      let x = (ph < 0.18 ? 1 : -0.22) * (1 - rasp * 0.5 + rasp * 0.5 * Math.sin(t * 2 * Math.PI * 31))
      x += nz[i] * (0.25 + rasp * 0.5)
      // mouth: formants drift slowly
      const y1 = f1.a1 * f1.y1 + f1.a2 * f1.y2 + x * 0.12
      f1.y2 = f1.y1; f1.y1 = y1
      const y2 = f2.a1 * f2.y1 + f2.a2 * f2.y2 + x * 0.08
      f2.y2 = f2.y1; f2.y1 = y2
      d[i] = (y1 + y2 * 0.7 + x * 0.05) * env
    }
    lowpass(d, sr, 2600)
  })
}

/** The Howler's scream (Step 50): a wail that climbs, wavers and cracks; two ragged voices a little apart,
 *  through an open, torn mouth (formants that drift as the jaw swings). */
function howl(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 2.4
  return buf(ctx, dur, (d, sr) => {
    const n = d.length
    const nz = noise(n, seed + 40)
    const res = (f: number, q: number) => {
      const w = (2 * Math.PI * f) / sr, r = Math.exp(-w / (2 * q))
      return { a1: 2 * r * Math.cos(w), a2: -r * r, y1: 0, y2: 0, f, q }
    }
    const f1 = res(780, 3), f2 = res(1250, 5), f3 = res(2600, 7)
    let pa = 0, pb = 0
    for (let i = 0; i < n; i++) {
      const t = i / sr, u = t / dur
      // pitch: a climb over 0.5 s, a shaking hold, then the voice breaks downward
      const climb = Math.min(1, t / 0.5)
      let f = 230 + 330 * climb * climb * (3 - 2 * climb)
      f *= 1 + 0.06 * Math.sin(t * 2 * Math.PI * 6.5 + seed) + 0.03 * Math.sin(t * 2 * Math.PI * 17)
      if (u > 0.72) f *= 1 - 0.55 * ((u - 0.72) / 0.28) ** 1.5
      pa += f / sr; pa -= Math.floor(pa)
      pb += (f * 1.013 + 3) / sr; pb -= Math.floor(pb)
      const env = Math.min(1, t / 0.08) * (u < 0.8 ? 1 : Math.pow(1 - (u - 0.8) / 0.2, 1.4)) * (0.85 + 0.15 * Math.sin(t * 23 + seed))
      // two buzzy pulses, a rattle, and breath
      const crack = Math.random() < 0.004 + u * 0.01 ? (Math.random() - 0.5) * 2 : 0
      let x = (pa < 0.15 ? 1 : -0.18) + (pb < 0.2 ? 0.7 : -0.17)
      x *= 0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 43)
      x += nz[i] * 0.55 + crack
      // the jaw swings: formants drift
      const sway = 1 + 0.12 * Math.sin(t * 3.1 + seed)
      for (const r of [f1, f2]) {
        const w = (2 * Math.PI * r.f * sway) / sr, rr = Math.exp(-w / (2 * r.q))
        r.a1 = 2 * rr * Math.cos(w); r.a2 = -rr * rr
      }
      const y1 = f1.a1 * f1.y1 + f1.a2 * f1.y2 + x * 0.12; f1.y2 = f1.y1; f1.y1 = y1
      const y2 = f2.a1 * f2.y1 + f2.a2 * f2.y2 + x * 0.1; f2.y2 = f2.y1; f2.y1 = y2
      const y3 = f3.a1 * f3.y1 + f3.a2 * f3.y2 + x * 0.05; f3.y2 = f3.y1; f3.y1 = y3
      d[i] = (y1 + y2 * 0.9 + y3 * 0.6 + x * 0.04) * env
    }
    lowpass(d, sr, 5200)
    normalise(d, 0.95)
  })
}

/** Soft looping bed: low wind, gusting. */
function wind(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 10, (d, sr) => {
    const n = noise(d.length, 3)
    lowpass(n, sr, 380)
    lowpass(n, sr, 500)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * (0.55 + 0.3 * Math.sin(t * 0.63) + 0.15 * Math.sin(t * 1.7 + 1))
    }
    loopify(d, sr, 1)
  }, true)
}

/** Rain: fine hiss plus random drops on mud and helmets. */
function rain(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 8, (d, sr) => {
    const n = noise(d.length, 5)
    highpass(n, sr, 1200)
    lowpass(n, sr, 7000)
    for (let i = 0; i < d.length; i++) d[i] = n[i] * 0.25
    for (let k = 0; k < 900; k++) {
      const at = Math.floor(Math.random() * d.length), f = 1800 + Math.random() * 3000, g = Math.random() * 0.4
      for (let i = 0; i < sr * 0.01 && at + i < d.length; i++) d[at + i] += Math.sin(2 * Math.PI * f * i / sr) * Math.exp(-i / (sr * 0.002)) * g
    }
    loopify(d, sr, 0.8)
  }, true)
}

/** A far-off shell: a deep thump that rolls around the valley. */
function boom(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 4, (d, sr) => {
    const n = noise(d.length, seed)
    lowpass(n, sr, 160)
    lowpass(n, sr, 200)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * (1 - Math.exp(-t / 0.03)) * Math.exp(-t / 0.9) * (1 + 0.5 * Math.sin(t * 3 + seed)) + Math.sin(2 * Math.PI * 38 * t) * Math.exp(-t / 0.4) * 0.3
    }
  }, true)
}

/** Boots on boards / mud. */
function step(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.18, (d, sr) => {
    const n = noise(d.length, seed)
    lowpass(n, sr, 700 + (seed % 3) * 250)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = n[i] * Math.exp(-t / 0.03) + Math.sin(2 * Math.PI * (110 + seed * 9) * t) * Math.exp(-t / 0.025) * 0.5
    }
  })
}

/** Music: a slow dark pad, detuned low strings moving between minor chords. Loops. */
function pad(ctx: BaseAudioContext): AudioBuffer {
  const sec = 32
  return buf(ctx, sec, (d, sr) => {
    // chords (Hz of roots): D minor, B-flat, G minor, A (lifts back)
    const chords = [[73.4, 87.3, 110], [58.3, 73.4, 87.3], [49, 58.3, 73.4], [55, 69.3, 82.4]]
    const per = sec / chords.length
    const phases = new Float64Array(12)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const c = Math.floor(t / per) % chords.length
      const nx = (c + 1) % chords.length
      const fade = THREE_smooth(((t % per) - (per - 2)) / 2)
      let x = 0
      for (let k = 0; k < 3; k++) {
        const f = chords[c][k] * (1 - fade) + chords[nx][k] * fade
        for (let det = 0; det < 2; det++) {
          const idx = k * 2 + det
          phases[idx] += (f * (det ? 1.004 : 0.997) * 2) / sr
          phases[idx] -= Math.floor(phases[idx])
          x += (phases[idx] * 2 - 1) * 0.12 // saw
        }
      }
      d[i] = x * (0.7 + 0.3 * Math.sin(t * 0.4))
    }
    lowpass(d, sr, 600)
    lowpass(d, sr, 900)
    loopify(d, sr, 1.5)
  }, true)
}
// ---- Step 94: sounds for the new systems (all made here, no files) ----

/** A seeded 0..1 random. */
function rng(seed: number): () => number {
  let r = seed * 7919 + 17
  return () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
}

/** Add one struck bell (a few inharmonic partials) into d from time t0 (s). */
function bellInto(d: Float32Array, sr: number, t0: number, f: number, decay: number, gain: number, parts: number[] = [1, 2.41, 3.98, 5.2]): void {
  const at = Math.floor(t0 * sr)
  for (let i = 0; at + i < d.length; i++) {
    const t = i / sr
    let x = 0
    for (let k = 0; k < parts.length; k++) x += Math.sin(2 * Math.PI * f * parts[k] * t) * Math.exp((-t * (1 + k * 1.6)) / decay) / (1 + k * 0.9)
    d[at + i] += x * gain * Math.min(1, t / 0.002)
  }
}

/** Buy chime: a small brass counter bell struck once, a couple of coins chinking against it. */
function chime(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.0, (d, sr) => {
    bellInto(d, sr, 0, 1480 + seed * 37, 0.45, 1)
    const n = noise(d.length, seed + 1200)
    highpass(n, sr, 4000)
    for (const [t0, g] of [[0.05, 0.5], [0.11, 0.35], [0.17, 0.25]]) {
      const at = Math.floor(t0 * sr)
      for (let i = 0; i < sr * 0.03 && at + i < d.length; i++) {
        const t = i / sr
        d[at + i] += (n[at + i] * 0.6 + Math.sin(2 * Math.PI * (5200 + seed * 300) * t)) * Math.exp(-t / 0.006) * g
      }
    }
  })
}

/** Not enough Pay: two short, dull, low buzzes (a refusing rasp, nothing like a shot or a click). */
function buzz(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.42, (d, sr) => {
    let ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const on = (t < 0.13 ? Math.min(1, t / 0.008) * Math.min(1, (0.13 - t) / 0.02) : 0) + (t > 0.19 && t < 0.36 ? Math.min(1, (t - 0.19) / 0.008) * Math.min(1, (0.36 - t) / 0.03) : 0)
      ph += (118 + seed * 6 - (t > 0.19 ? 10 : 0)) / sr
      ph -= Math.floor(ph)
      d[i] = (ph < 0.5 ? 1 : -1) * 0.6 * on + (ph * 2 - 1) * 0.4 * on
    }
    lowpass(d, sr, 1400)
  })
}

/** Sacking torn open: a dry tear of fibres snapping, quick and rough. */
function rip(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 0.5
  return buf(ctx, dur, (d, sr) => {
    const n = noise(d.length, seed + 1300), rnd = rng(seed + 13)
    highpass(n, sr, 700); lowpass(n, sr, 6500)
    // fibres: dense tiny bursts, thickest in the middle of the tear
    const env = new Float32Array(d.length)
    for (let k = 0; k < 160; k++) {
      const u = rnd(), at = Math.floor(u * d.length * 0.9), len = Math.floor(sr * (0.002 + rnd() * 0.006)), g = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.4 + rnd() * 0.6)
      for (let i = 0; i < len && at + i < env.length; i++) env[at + i] = Math.max(env[at + i], g * (1 - i / len))
    }
    for (let i = 0; i < d.length; i++) d[i] = n[i] * (env[i] + 0.12 * Math.sin(Math.PI * Math.min(1, i / d.length * 1.1)))
  })
}

/** The armourer's treadle grinding wheel with a blade on it: a ringing metallic hiss that swells with each
 *  turn of the wheel, sparks ticking off. */
function grind(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 0.65
  return buf(ctx, dur, (d, sr) => {
    const n = noise(d.length, seed + 1400), rnd = rng(seed + 29)
    highpass(n, sr, 2200); lowpass(n, sr, 8000)
    const sparks = new Float32Array(d.length)
    for (let k = 0; k < 14; k++) { const at = Math.floor(rnd() * d.length); for (let i = 0; i < sr * 0.004 && at + i < d.length; i++) sparks[at + i] += (rnd() * 2 - 1) * (1 - i / (sr * 0.004)) }
    highpass(sparks, sr, 5000)
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, u = t / dur
      const env = Math.sin(Math.PI * u) ** 0.7
      const turn = 0.7 + 0.3 * Math.sin(2 * Math.PI * 7 * t + seed)
      d[i] = (n[i] * turn + Math.sin(2 * Math.PI * (3150 + seed * 90) * t) * 0.06 + sparks[i] * 0.5) * env
    }
  })
}

/** A drop picked up: a quick bright double clink, the second a step higher (kit and brass in the hand). */
function pickup(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 0.7, (d, sr) => {
    const f = 1175 + seed * 40
    bellInto(d, sr, 0, f, 0.12, 0.8, [1, 2.76, 5.4])
    bellInto(d, sr, 0.085, f * 1.335, 0.22, 1, [1, 2.76, 5.4])
    const n = noise(d.length, seed + 1500)
    highpass(n, sr, 3000)
    for (let i = 0; i < d.length; i++) d[i] += n[i] * Math.exp(-(i / sr) / 0.01) * 0.4
  })
}

/** A Gasbag bursting: a wet, heavy pop, then gas hissing out of the torn sacks. */
function burst(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 1.6
  return buf(ctx, dur, (d, sr) => {
    const wet = noise(d.length, seed + 1600), hiss = noise(d.length, seed + 1650)
    lowpass(wet, sr, 900)
    highpass(hiss, sr, 1500); lowpass(hiss, sr, 7000)
    let ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      ph += (2 * Math.PI * (95 - t * 60)) / sr
      const pop = Math.sin(ph) * Math.exp(-t / 0.08) + wet[i] * Math.exp(-t / 0.05) * 1.4
      const hs = hiss[i] * Math.min(1, t / 0.06) * Math.exp(-t / 0.5) * 0.55
      d[i] = pop + hs
    }
  })
}

/** A Gasbag's voice: a wet, bubbling wheeze through a throat full of gas. */
function gasbagVoice(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 1.5
  return buf(ctx, dur, (d, sr) => {
    const breath = noise(d.length, seed + 1700), boil = noise(d.length, seed + 1750), rnd = rng(seed + 41)
    highpass(breath, sr, 350); lowpass(breath, sr, 1800)
    lowpass(boil, sr, 500)
    const pops = new Float32Array(d.length)
    for (let k = 0; k < 26; k++) {
      const at = Math.floor(rnd() * d.length), len = Math.floor(sr * (0.015 + rnd() * 0.04)), g = 0.6 + rnd()
      for (let i = 0; i < len && at + i < d.length; i++) pops[at + i] += boil[at + i] * g * Math.sin((Math.PI * i) / len)
    }
    let ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, u = t / dur
      const env = Math.min(1, t / 0.2) * (1 - u) ** 0.5
      ph += (68 + seed * 5 + 8 * Math.sin(t * 3)) / sr
      ph -= Math.floor(ph)
      const croak = (ph < 0.15 ? 1 : -0.18) * 0.25
      d[i] = (breath[i] * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 2.2)) + croak + pops[i] * 2.2) * env
    }
  })
}

/** Field-wireless static: a hiss band with crackles and a faint whistling carrier that wanders. */
function radioStatic(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 1.6
  return buf(ctx, dur, (d, sr) => {
    const n = noise(d.length, seed + 1800), rnd = rng(seed + 53)
    highpass(n, sr, 350); lowpass(n, sr, 3800)
    const crack = new Float32Array(d.length)
    for (let k = 0; k < 40; k++) { const at = Math.floor(rnd() * d.length), g = rnd() * 2 - 1; for (let i = 0; i < sr * 0.003 && at + i < d.length; i++) crack[at + i] += g * (1 - i / (sr * 0.003)) }
    let ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, u = t / dur
      const env = Math.min(1, t / 0.08) * Math.min(1, (dur - t) / 0.25)
      ph += (2 * Math.PI * (1020 + 160 * Math.sin(t * 2.1 + seed))) / sr
      const fade = 0.55 + 0.45 * Math.sin(t * 2 * Math.PI * (1.3 + seed * 0.4))
      d[i] = (n[i] * fade * 0.7 + crack[i] * 1.2 + Math.sin(ph) * 0.05 * u) * env
    }
  })
}

/** A demolition charge's fuse lit: a scratch and a pop, then a hot spitting fizz. */
function fuse(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const dur = 1.8
  return buf(ctx, dur, (d, sr) => {
    const n = noise(d.length, seed + 1900), rnd = rng(seed + 67)
    highpass(n, sr, 2500)
    const spit = new Float32Array(d.length)
    for (let k = 0; k < 60; k++) { const at = Math.floor(rnd() * d.length), len = Math.floor(sr * 0.006); for (let i = 0; i < len && at + i < d.length; i++) spit[at + i] += (1 - i / len) * (0.5 + rnd()) }
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      const strike = t < 0.08 ? Math.exp(-t / 0.02) * 1.5 : 0
      const fizz = t > 0.06 ? Math.min(1, (t - 0.06) / 0.1) * Math.min(1, (dur - t) / 0.3) * (0.35 + spit[i] * 0.7) : 0
      d[i] = n[i] * (strike + fizz)
    }
  })
}

/** Building work at dawn: a few hammer blows on a post, a nail ringing a little at each. */
function build(ctx: BaseAudioContext, seed: number): AudioBuffer {
  return buf(ctx, 1.1, (d, sr) => {
    const n = noise(d.length, seed + 2000)
    lowpass(n, sr, 2500)
    const at = seed % 2 ? [0, 0.3, 0.58] : [0, 0.26, 0.5, 0.72]
    for (let b = 0; b < at.length; b++) {
      const s = Math.floor(at[b] * sr), g = b === at.length - 1 ? 1 : 0.8
      for (let i = 0; s + i < d.length && i < sr * 0.25; i++) {
        const t = i / sr
        d[s + i] += (n[s + i] * Math.exp(-t / 0.01) + Math.sin(2 * Math.PI * (170 + seed * 10) * t) * Math.exp(-t / 0.05) + Math.sin(2 * Math.PI * (2350 + b * 120) * t) * Math.exp(-t / 0.06) * 0.25) * g
      }
    }
  })
}

/** A medal earned: three soft bells climbing (a small proud flourish, not a fanfare). */
function medal(ctx: BaseAudioContext): AudioBuffer {
  return buf(ctx, 2.0, (d, sr) => {
    bellInto(d, sr, 0, 659, 0.7, 0.7, [1, 2, 3.01, 4.2])
    bellInto(d, sr, 0.16, 831, 0.7, 0.75, [1, 2, 3.01, 4.2])
    bellInto(d, sr, 0.32, 988, 1.0, 1, [1, 2, 3.01, 4.2])
  })
}

function THREE_smooth(x: number): number { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }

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
  ricochet: (c) => variants(3, (s) => ricochet(c, s)),
  drag: (c) => variants(2, (s) => drag(c, s, true)),
  scrape: (c) => variants(2, (s) => drag(c, s + 5, false)),
  ping: (c) => variants(3, (s) => ping(c, s)),
  // pump shotgun stand-ins until the recordings load: a big, low shot and loose, scrapey slide clacks
  shotgun: (c) => variants(2, (s) => gunshot(c, s + 40, 1.4)),
  // Step 38: the self-loading pistol (smaller, sharper than the revolver), the submachine gun, magazines and slides
  semi: (c) => variants(3, (s) => gunshot(c, s + 60, 0.22)),
  smg: (c) => variants(4, (s) => gunshot(c, s + 70, 0.45)),
  mag_out: (c) => variants(2, (s) => click(c, s + 80, 1300, 0.06, 0.05)),
  mag_in: (c) => variants(2, (s) => click(c, s + 84, 1700, 0.07, 0.06)),
  slide_back: (c) => variants(2, (s) => click(c, s + 88, 2000, 0.05, 0.05)),
  slide_fwd: (c) => variants(2, (s) => click(c, s + 92, 2600, 0.05)),
  pump_back: (c) => variants(2, (s) => click(c, s + 44, 900, 0.07, 0.09)),
  pump_fwd: (c) => variants(2, (s) => click(c, s + 48, 1200, 0.08, 0.08)),
  shell_in: (c) => variants(2, (s) => click(c, s + 52, 1400, 0.05, 0.12)),
  hit: (c) => [tick(c, 2200, 0.05, 0)],
  kill: (c) => [tick(c, 1500, 0.09, 0.8)],
  headshot: (c) => [tick(c, 3100, 0.12, 1.0)],
  flesh: (c) => variants(3, (s) => flesh(c, s)),
  groan: (c) => variants(5, (s) => voice(c, s, 78 + s * 9, 1.4 + (s % 3) * 0.4, 0.5, -0.15)),
  screech: (c) => variants(3, (s) => voice(c, s + 7, 190 + s * 25, 0.9, 0.9, 0.35)),
  roar: (c) => variants(2, (s) => voice(c, s + 13, 55 + s * 6, 2.2, 0.75, -0.2)),
  gurgle: (c) => variants(3, (s) => voice(c, s + 17, 95 + s * 8, 1.0, 1.0, 0.1)),
  zpain: (c) => variants(3, (s) => voice(c, s + 21, 130 + s * 12, 0.4, 0.8, 0.15)),
  zattack: (c) => variants(3, (s) => voice(c, s + 25, 150 + s * 15, 0.5, 0.9, 0.25)),
  zdie: (c) => variants(3, (s) => voice(c, s + 29, 105 + s * 10, 0.8, 0.7, -0.45)),
  wind: (c) => [wind(c)],
  rain: (c) => [rain(c)],
  boom: (c) => variants(3, (s) => boom(c, s)),
  step: (c) => variants(4, (s) => step(c, s)),
  step_wood: (c) => variants(3, (s) => wood(c, s + 9)),
  music: (c) => [pad(c)],
  thud: (c) => variants(3, (s) => thud(c, s)),
  thud_wood: (c) => variants(3, (s) => wood(c, s)),
  wire: (c) => variants(3, (s) => rattle(c, s)),
  heartbeat: (c) => [heartbeat(c)],
  whistle: (c) => variants(3, (s) => whistle(c, s, s === 2 ? [0.4, 1.0] : [0.55, 1.15])),
  ring: (c) => [ring(c)],
  steam: (c) => [steam(c)],
  paper: (c) => variants(2, (s) => paper(c, s)),
  whistle_short: (c) => variants(2, (s) => whistle(c, s + 3, [0.45])),
  breath: (c) => variants(3, (s) => breath(c, s)),
  swing: (c) => variants(3, (s) => swoosh(c, s)),
  stab: (c) => variants(3, (s) => stab(c, s)),
  chop: (c) => variants(3, (s) => chop(c, s)),
  engine: (c) => [engine(c, 1, true)],
  cork: (c) => variants(2, (s) => cork(c, s)),
  gulp: (c) => variants(2, (s) => gulp(c, s)),
  engine_cough: (c) => variants(2, (s) => engine(c, s + 1, false)),
  zap: (c) => [zap(c)],
  blaze: (c) => [blaze(c)],
  whoosh: (c) => variants(2, (s) => whoosh(c, s)),
  spring: (c) => variants(2, (s) => spring(c, s)),
  howl: (c) => variants(2, (s) => howl(c, s)),
  cough: (c) => variants(3, (s) => cough(c, s)),
  siren: (c) => [siren(c)],
  gong: (c) => [gong(c)],
  // the Stalker's warning (Step 53): low, rough, rising a little
  growl: (c) => variants(2, (s) => voice(c, s + 41, 62 + s * 7, 1.2, 1.0, 0.18)),
  // the Mudborn's wire lash (Step 55)
  wirelash: (c) => variants(2, (s) => wirelash(c, s)),
  // Step 94: the new systems' own sounds (src/game/cues.ts plays most of them)
  chime: (c) => variants(2, (s) => chime(c, s)),
  buzz: (c) => variants(2, (s) => buzz(c, s)),
  rip: (c) => variants(3, (s) => rip(c, s)),
  grind: (c) => variants(3, (s) => grind(c, s)),
  pickup: (c) => variants(2, (s) => pickup(c, s)),
  burst: (c) => variants(2, (s) => burst(c, s)),
  gasbag: (c) => variants(3, (s) => gasbagVoice(c, s)),
  static: (c) => variants(3, (s) => radioStatic(c, s)),
  fuse: (c) => variants(1, (s) => fuse(c, s)),
  build: (c) => variants(2, (s) => build(c, s)),
  medal: (c) => [medal(c)],
}

/**
 * Real recordings in public/audio/: name -> number of variants (files name_1.mp3 .. name_n.mp3), in the
 * order they download after the first tap (guns first). `gain` trims a recording against the code-made
 * level; `wait` (s) is how long the code-made stand-in waits for it (default 4). A name ending in `_far` is used automatically for a 3D sound more than 12 m away.
 * All mono MP3 (plays on every phone, old iPhones included). Sources: CREDITS.md, "Real sound recordings".
 */
export const RECORDED: Record<string, { n: number; gain?: number; wait?: number }> = {
  rifle: { n: 5 },
  rifle_far: { n: 5 },
  pistol: { n: 3 },
  mg: { n: 4, gain: 0.8 },
  mg_far: { n: 4 },
  bolt_up: { n: 2 },
  bolt_back: { n: 2 },
  bolt_fwd: { n: 2 },
  bolt_down: { n: 2 },
  clip: { n: 2 },
  hammer: { n: 2 },
  dry: { n: 1 },
  revolver_open: { n: 1 },
  revolver_close: { n: 1 },
  shotgun: { n: 3 },
  pump_back: { n: 2 },
  pump_fwd: { n: 2 },
  shell_in: { n: 3 },
  drag: { n: 3 },
  scrape: { n: 3 },
  groan: { n: 9 },
  screech: { n: 7 },
  roar: { n: 4 },
  gurgle: { n: 6 },
  zpain: { n: 6 },
  zattack: { n: 6 },
  zdie: { n: 5 },
  boom: { n: 5 },
  rain: { n: 1 },
  wind: { n: 1 },
  flesh: { n: 5 },
  thud: { n: 6 },
  thud_wood: { n: 6 },
  step: { n: 8 },
  step_wood: { n: 6 },
  wire: { n: 5 },
  shell: { n: 3, gain: 0.7 },
  // the squad's voices: recordings only (a code-made voice would sound like a zombie), silent if missing
  shout: { n: 10 },
  sdie: { n: 6 },
  shurt: { n: 6 },
  // the burning shell holes and the flares (no code-made stand-ins: silent until the file arrives)
  fire: { n: 1 },
  flare_up: { n: 2 },
  flare_burn: { n: 1 },
  // bodies hitting the mud, the player's landings (no code-made stand-ins)
  bodyfall: { n: 4 },
  land: { n: 4 },
  // last: the biggest file (0.44 MB). The music fades in slowly, so its heavy code-made stand-in waits 15 s
  music: { n: 1, wait: 15 },
}

/** Loop points (s) for recorded loops, per file: [loopStart, loopEnd] (the files carry a little wrap-around). */
export const LOOPS: Record<string, [number, number]> = {
  wind_1: [0.25, 24.25],
  rain_1: [0.25, 20.25],
  music_1: [0.25, 90.25],
  fire_1: [0.25, 8.25],
  flare_burn_1: [0.25, 4.25],
}

type Bank = {
  define(name: string, make: Maker): void
  useFiles?(files: typeof RECORDED, loops: typeof LOOPS): void
}

/** Register every code-made sound with the audio manager, and the recordings that replace them. */
export function defineAll(audio: Bank): void {
  for (const [name, make] of Object.entries(SFX)) audio.define(name, make)
  audio.useFiles?.(RECORDED, LOOPS)
}
