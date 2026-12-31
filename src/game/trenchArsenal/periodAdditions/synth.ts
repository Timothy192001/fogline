// The period gun sounds, made by code: mono PCM in seconds and Hz, deterministic per seed. No Web
// Audio, no three, so node tests them. Built on the shared arsenal's sound pieces (band noise and the
// peak normalising of src/shared/arsenal/audio.ts, its seeded random) and in the manner of the
// trench game's own sfx.ts: noise and sine partials shaped by envelopes.
//
// The reports are dry: a hard crack, the body of the blast, the low push and the action working, as
// the shooter hears them, and nothing after ~0.35 s. Where the shot is fired from adds the echo
// (echo.ts, and the two echo tails at the bottom of this file).
import { bandNoise, normalize, type Random } from '../../../shared/arsenal/audio.ts'
import { rng } from '../../../shared/arsenal/handling.ts'

const TAU = 2 * Math.PI
const seconds = (sr: number, t: number) => new Float32Array(Math.max(1, Math.ceil(sr * t)))

/** Struck steel, wood or brass: decaying partials [Hz, decay s, level], each with its own phase. */
type Mode = readonly [number, number, number]
export function ring(d: Float32Array, sr: number, at: number, modes: readonly Mode[], random: Random, gain = 1): void {
  const start = Math.max(0, Math.floor(at * sr))
  for (const [freq, decay, level] of modes) {
    const f = freq * (1 + 0.03 * (random() - 0.5)), phase = TAU * random()
    const end = Math.min(d.length, start + Math.ceil(decay * 7 * sr))
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      d[i] += gain * level * Math.exp(-t / decay) * Math.sin(TAU * f * t + phase) * Math.min(1, t / 0.0004)
    }
  }
}

/** A burst of band noise: quick attack, exponential decay. */
export function burst(d: Float32Array, sr: number, random: Random, o: {
  at: number; length: number; decay: number; low: number; high: number; gain: number; attack?: number
}): void {
  const noise = bandNoise(random, sr, o.low, o.high), start = Math.max(0, Math.floor(o.at * sr))
  const end = Math.min(d.length, start + Math.ceil(o.length * sr)), attack = o.attack ?? 0.0006
  for (let i = start; i < end; i++) {
    const t = (i - start) / sr
    d[i] += o.gain * noise() * Math.exp(-t / o.decay) * Math.min(1, t / attack)
  }
}

/** A falling sine thump: the low half of every blast and every heavy part slamming home. */
export function thump(d: Float32Array, sr: number, at: number, from: number, to: number, decay: number, gain: number): void {
  const start = Math.max(0, Math.floor(at * sr)), end = Math.min(d.length, start + Math.ceil(decay * 6 * sr))
  let phase = 0
  for (let i = start; i < end; i++) {
    const t = (i - start) / sr
    phase += TAU * (to + (from - to) * Math.exp(-t / (decay * 0.6))) / sr
    d[i] += gain * Math.sin(phase) * Math.exp(-t / decay) * Math.min(1, t / 0.0015)
  }
}

/** Steel sliding on steel (a bolt drawn, a pump racked): band noise under a swelling then cut envelope. */
export function rasp(d: Float32Array, sr: number, random: Random, at: number, length: number, low: number, high: number, gain: number, grit = 0.35): void {
  const noise = bandNoise(random, sr, low, high), start = Math.max(0, Math.floor(at * sr)), n = Math.ceil(length * sr)
  for (let i = 0; i < n && start + i < d.length; i++) {
    const u = i / n
    // the parts snag on their way: a little roughness in the envelope
    const snag = 1 + grit * (random() < 0.04 ? random() * 2 : 0)
    d[start + i] += gain * noise() * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.7 * snag
  }
}

/** A supersonic crack: the N-wave as the bullet leaves, up then a deeper down, then a bright burst. */
function crack(d: Float32Array, sr: number, random: Random, width: number, gain: number): void {
  const edge = Math.max(2, Math.round(sr * width))
  for (let i = 0; i < edge * 3 && i < d.length; i++) d[i] += gain * (i < edge ? 1.6 : i < edge * 2.2 ? -1.3 : 0.4)
  burst(d, sr, random, { at: 0, length: 0.03, decay: 0.0024, low: 2200, high: 12000, gain: gain * 1.6, attack: 0.00005 })
}

/** One-pole low-pass in place (Hz). */
export function lowpass(d: Float32Array, sr: number, f: number): void {
  const a = 1 - Math.exp((-TAU * f) / sr)
  let y = 0
  for (let i = 0; i < d.length; i++) { y += a * (d[i] - y); d[i] = y }
}

// ---------------------------------------------------------------------------- the reports

/** The cavalry carbine: a full rifle round from a short barrel. Harder and louder than the service
 *  rifle at the shooter's ear: more of the powder burns outside the muzzle, so the blast is broader
 *  and lower, with a ringing short barrel. The bolt stays shut (the hand works it, the view model's
 *  cues play that). */
export function carbineReport(sr: number, seed: number): Float32Array {
  const random = rng(1000 + seed), d = seconds(sr, 0.42)
  crack(d, sr, random, 0.00036, 1.15)
  // the blast: broad, its body lower than a pistol's
  burst(d, sr, random, { at: 0, length: 0.22, decay: 0.034, low: 120, high: 3400, gain: 2.1, attack: 0.00015 })
  burst(d, sr, random, { at: 0.0008, length: 0.3, decay: 0.07, low: 90, high: 900, gain: 0.55, attack: 0.003 })
  // the low push into the shoulder
  thump(d, sr, 0, 110 + 20 * random(), 36, 0.085, 1.7)
  // the short barrel and the receiver ring for a moment
  ring(d, sr, 0.0015, [[2150, 0.018, 0.12], [3420, 0.012, 0.09], [5250, 0.007, 0.05]], random)
  // the butt plate knocking the shoulder
  thump(d, sr, 0.012, 220, 130, 0.012, 0.25)
  return normalize(d, 0.98)
}

/** The long officer's pistol: a pistol round with more barrel behind it. A cleaner, fuller crack than
 *  the trench's self-loader, a tight body, then the breech block running back and home (two quick
 *  steel clacks, the second heavier), all dry. */
export function officerReport(sr: number, seed: number): Float32Array {
  const random = rng(2000 + seed), d = seconds(sr, 0.36)
  crack(d, sr, random, 0.00028, 0.9)
  burst(d, sr, random, { at: 0, length: 0.17, decay: 0.024, low: 200, high: 3000, gain: 1.65, attack: 0.0002 })
  burst(d, sr, random, { at: 0.001, length: 0.22, decay: 0.05, low: 220, high: 1200, gain: 0.25, attack: 0.004 })
  thump(d, sr, 0, 150 + 25 * random(), 50, 0.06, 1.25)
  // the breech block back (lighter), then home (heavier)
  ring(d, sr, 0.022 + 0.004 * random(), [[2500, 0.006, 0.17], [3900, 0.004, 0.12], [6100, 0.003, 0.08]], random)
  ring(d, sr, 0.052 + 0.006 * random(), [[1750, 0.009, 0.22], [2950, 0.006, 0.17], [4600, 0.004, 0.1]], random)
  burst(d, sr, random, { at: 0.052, length: 0.012, decay: 0.002, low: 2500, high: 9000, gain: 0.18 })
  return normalize(d, 0.95)
}

// ---------------------------------------------------------------------------- the actions

export type Mechanism =
  | 'bolt_lift' | 'bolt_draw' | 'bolt_push' | 'bolt_turn'
  | 'cyl_open' | 'cyl_spin' | 'cyl_eject' | 'cyl_close'
  | 'pump_back' | 'pump_fwd'
  | 'pan_latch' | 'pan_lift' | 'pan_seat' | 'pan_advance'
  | 'stock_clip'

/** The small sounds of each period action, close and dry. */
export function mechanism(sr: number, kind: Mechanism, seed: number): Float32Array {
  const random = rng(3000 + seed * 17 + kind.length * 131)
  switch (kind) {
    // ---- the turning bolt: lift the handle (cocking cam), draw it (long rasp, the case flicks out), push
    // it (the round stripped from the clip), turn it down (the lugs lock)
    case 'bolt_lift': {
      const d = seconds(sr, 0.16)
      ring(d, sr, 0, [[3100, 0.005, 0.5], [4700, 0.003, 0.35], [1900, 0.006, 0.3]], random)
      rasp(d, sr, random, 0.006, 0.05, 1800, 6500, 0.22)
      ring(d, sr, 0.055, [[2600, 0.004, 0.35]], random)
      return normalize(d, 0.7)
    }
    case 'bolt_draw': {
      const d = seconds(sr, 0.26)
      rasp(d, sr, random, 0, 0.13, 1300, 5200, 0.42, 0.5)
      // the extractor pulls the case, the bolt hits its stop
      ring(d, sr, 0.135, [[2200, 0.008, 0.6], [3500, 0.006, 0.45], [5600, 0.003, 0.3]], random)
      thump(d, sr, 0.135, 260, 150, 0.01, 0.35)
      return normalize(d, 0.78)
    }
    case 'bolt_push': {
      const d = seconds(sr, 0.24)
      rasp(d, sr, random, 0, 0.11, 1200, 4800, 0.38, 0.5)
      // the round leaves the clip and goes up the feed ramp
      ring(d, sr, 0.04, [[4200, 0.004, 0.25], [6900, 0.002, 0.18]], random)
      ring(d, sr, 0.115, [[1900, 0.01, 0.55], [3100, 0.007, 0.4]], random)
      thump(d, sr, 0.115, 240, 140, 0.012, 0.4)
      return normalize(d, 0.78)
    }
    case 'bolt_turn': {
      const d = seconds(sr, 0.12)
      ring(d, sr, 0, [[3400, 0.004, 0.6], [5200, 0.003, 0.4], [2300, 0.005, 0.35]], random)
      thump(d, sr, 0, 300, 180, 0.008, 0.3)
      return normalize(d, 0.72)
    }
    // ---- the top-break revolver: the latch thumbed and the barrel swung down, the extractor star
    // throwing six cases together, the cylinder spun on its pawl, the frame snapped shut
    case 'cyl_open': {
      const d = seconds(sr, 0.22)
      ring(d, sr, 0, [[2900, 0.004, 0.5], [4600, 0.003, 0.3]], random)
      rasp(d, sr, random, 0.01, 0.07, 700, 2600, 0.2, 0.2)
      thump(d, sr, 0.08, 200, 120, 0.02, 0.45)
      ring(d, sr, 0.08, [[1250, 0.02, 0.3], [2100, 0.012, 0.2]], random)
      return normalize(d, 0.72)
    }
    case 'cyl_eject': {
      const d = seconds(sr, 0.5)
      // the star springs back, then six brass cases jostle out and clink off each other
      ring(d, sr, 0, [[2400, 0.006, 0.4], [3800, 0.004, 0.3]], random)
      for (let n = 0; n < 6; n++) {
        const at = 0.02 + 0.012 * n + 0.01 * random()
        ring(d, sr, at, [[3600 + 900 * random(), 0.03, 0.35], [6100 + 800 * random(), 0.018, 0.25], [8800, 0.008, 0.12]], random, 0.6 + 0.4 * random())
      }
      return normalize(d, 0.7)
    }
    case 'cyl_spin': {
      const d = seconds(sr, 0.5)
      // the hand on the ratchet: six clicks, each a little later than the last as the spin slows
      let t = 0
      for (let n = 0; n < 6; n++) {
        ring(d, sr, t, [[4300, 0.0025, 0.5], [6400, 0.0018, 0.32], [2700, 0.003, 0.2]], random, 1 - n * 0.09)
        t += 0.045 * 1.22 ** n
      }
      return normalize(d, 0.55)
    }
    case 'cyl_close': {
      const d = seconds(sr, 0.16)
      ring(d, sr, 0, [[2300, 0.008, 0.6], [3700, 0.006, 0.45], [5900, 0.003, 0.3]], random)
      thump(d, sr, 0, 280, 150, 0.012, 0.55)
      burst(d, sr, random, { at: 0, length: 0.01, decay: 0.002, low: 2500, high: 9000, gain: 0.3 })
      return normalize(d, 0.8)
    }
    // ---- the pump: the wooden slide back (it knocks, the hull flips out), then forward to lock
    case 'pump_back': {
      const d = seconds(sr, 0.3)
      thump(d, sr, 0, 190, 110, 0.02, 0.45)
      ring(d, sr, 0, [[620, 0.018, 0.25], [1180, 0.01, 0.15]], random) // the walnut slide
      rasp(d, sr, random, 0.008, 0.11, 900, 4200, 0.4, 0.45)
      ring(d, sr, 0.12, [[1700, 0.012, 0.5], [2750, 0.008, 0.35], [4400, 0.005, 0.2]], random)
      return normalize(d, 0.8)
    }
    case 'pump_fwd': {
      const d = seconds(sr, 0.28)
      rasp(d, sr, random, 0, 0.1, 1000, 4600, 0.38, 0.45)
      ring(d, sr, 0.1, [[1500, 0.014, 0.6], [2450, 0.01, 0.45], [3900, 0.006, 0.3]], random)
      thump(d, sr, 0.1, 230, 120, 0.016, 0.6)
      return normalize(d, 0.85)
    }
    // ---- the pan magazine: a big thin steel disc full of rounds. The latch, the pan lifting off (it
    // rattles and rings low), seated on the post (a clank and a long thin ring), and the per-shot
    // advance (a light ratchet with the rounds shifting)
    case 'pan_latch': {
      const d = seconds(sr, 0.12)
      ring(d, sr, 0, [[3300, 0.004, 0.55], [5100, 0.003, 0.35]], random)
      ring(d, sr, 0.03, [[2400, 0.005, 0.3]], random)
      return normalize(d, 0.62)
    }
    case 'pan_lift': {
      const d = seconds(sr, 0.45)
      rasp(d, sr, random, 0, 0.06, 700, 3000, 0.25, 0.2)
      // the disc's own low modes, struck as it comes free
      ring(d, sr, 0.04, [[410, 0.12, 0.3], [960, 0.09, 0.25], [1630, 0.06, 0.2], [2680, 0.035, 0.12]], random)
      // loose rounds shifting inside
      for (let n = 0; n < 9; n++) ring(d, sr, 0.05 + 0.03 * n * random(), [[3900 + 1200 * random(), 0.006, 0.12]], random)
      return normalize(d, 0.72)
    }
    case 'pan_seat': {
      const d = seconds(sr, 0.55)
      thump(d, sr, 0, 210, 110, 0.025, 0.7)
      ring(d, sr, 0, [[440, 0.16, 0.35], [1010, 0.11, 0.28], [1710, 0.07, 0.22], [2800, 0.04, 0.15]], random)
      burst(d, sr, random, { at: 0, length: 0.02, decay: 0.003, low: 1500, high: 8000, gain: 0.35 })
      // the latch snaps over it
      ring(d, sr, 0.07, [[3400, 0.004, 0.45], [5300, 0.003, 0.3]], random)
      return normalize(d, 0.82)
    }
    case 'pan_advance': {
      const d = seconds(sr, 0.1)
      ring(d, sr, 0.004 * random(), [[3700, 0.003, 0.4], [5600, 0.002, 0.25]], random)
      ring(d, sr, 0.008, [[960, 0.03, 0.12], [1630, 0.02, 0.08]], random)
      return normalize(d, 0.4)
    }
    // ---- the officer's pistol's wooden stock: the lug sliding into the grip's channel, the latch
    case 'stock_clip': {
      const d = seconds(sr, 0.3)
      ring(d, sr, 0, [[540, 0.02, 0.3], [1120, 0.012, 0.2]], random) // the walnut knocks the grip
      rasp(d, sr, random, 0.01, 0.09, 1100, 4200, 0.3, 0.3)
      ring(d, sr, 0.105, [[3200, 0.004, 0.6], [4900, 0.003, 0.4], [2100, 0.006, 0.3]], random)
      thump(d, sr, 0.105, 230, 140, 0.012, 0.35)
      return normalize(d, 0.75)
    }
  }
}

// ---------------------------------------------------------------------------- the echoes

/** The open-trench echo: nothing for the first `pre` seconds (the engine's wall slaps, echo.ts), then
 *  the return off the traverses and parados, then the long roll off no-man's-land and the far tree
 *  line, low and soft, with one or two late slaps off the ruin and the woods. */
export function trenchEcho(sr: number, seed: number, pre = 0.24): Float32Array {
  const random = rng(4000 + seed), d = seconds(sr, 2.3)
  // the near returns: a traverse a few metres along, the parados behind
  for (const [at, g] of [[pre + 0.004, 0.55], [pre + 0.05 + 0.02 * random(), 0.4], [pre + 0.11 + 0.03 * random(), 0.3]] as const) {
    burst(d, sr, random, { at, length: 0.09, decay: 0.022, low: 160, high: 2200, gain: g, attack: 0.002 })
    thump(d, sr, at, 90, 50, 0.04, g * 0.6)
  }
  // the roll: low noise that swells and dies over a second and a half
  const roll = bandNoise(random, sr, 70, 750), r0 = Math.floor((pre + 0.08) * sr)
  for (let i = r0; i < d.length; i++) {
    const t = (i - r0) / sr
    d[i] += 0.5 * roll() * (1 - Math.exp(-t / 0.14)) * Math.exp(-t / 0.55)
  }
  // the far slaps
  for (const [at, g] of [[0.85 + 0.12 * random(), 0.22], [1.3 + 0.2 * random(), 0.12]] as const) {
    burst(d, sr, random, { at, length: 0.16, decay: 0.05, low: 120, high: 900, gain: g, attack: 0.006 })
  }
  lowpass(d, sr, 2600)
  return normalize(d, 0.9)
}

/** The dugout echo: the timber room's low modes and the planks' buzz (dull: under `low` Hz while the
 *  engine's bright slaps play), then the shot leaking back down the stair passage, muffled. */
export function dugoutEcho(sr: number, seed: number, low = 500): Float32Array {
  const random = rng(5000 + seed), d = seconds(sr, 1.2)
  // a room about 9 x 6 x 2.2 m of boards and earth: its first axial modes, slow to die
  for (const [f, decay, g] of [[57, 0.2, 0.9], [78, 0.16, 0.75], [38, 0.22, 0.6], [115, 0.1, 0.4]] as const) {
    const ph = TAU * random(), hz = f * (1 + 0.02 * (random() - 0.5))
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] += g * Math.sin(TAU * hz * t + ph) * Math.exp(-t / decay) * Math.min(1, t / 0.012)
    }
  }
  // the planks buzzing, dull
  burst(d, sr, random, { at: 0.004, length: 0.3, decay: 0.07, low: 160, high: low * 0.8, gain: 0.5, attack: 0.004 })
  // down the stairs and back: a late, muffled return through the doorway
  burst(d, sr, random, { at: 0.3 + 0.05 * random(), length: 0.5, decay: 0.12, low: 90, high: 420, gain: 0.35, attack: 0.02 })
  lowpass(d, sr, low)
  lowpass(d, sr, low * 1.6)
  return normalize(d, 0.85)
}

// ---------------------------------------------------------------------------- measuring (tests)

/** RMS of `d` between two times (s). */
export function rms(d: Float32Array, sr: number, from = 0, to = d.length / sr): number {
  const a = Math.max(0, Math.floor(from * sr)), b = Math.min(d.length, Math.ceil(to * sr))
  if (b <= a) return 0
  let s = 0
  for (let i = a; i < b; i++) s += d[i] * d[i]
  return Math.sqrt(s / (b - a))
}

/** The share of `d`'s energy above `f` Hz between two times (a one-pole split: rough but monotone). */
export function brightShare(d: Float32Array, sr: number, f: number, from = 0, to = d.length / sr): number {
  const a = Math.max(0, Math.floor(from * sr)), b = Math.min(d.length, Math.ceil(to * sr))
  const k = 1 - Math.exp((-TAU * f) / sr)
  let y = 0, hi = 0, all = 0
  for (let i = 0; i < b; i++) {
    y += k * (d[i] - y)
    if (i < a) continue
    const h = d[i] - y
    hi += h * h
    all += d[i] * d[i]
  }
  return all > 0 ? hi / all : 0
}
