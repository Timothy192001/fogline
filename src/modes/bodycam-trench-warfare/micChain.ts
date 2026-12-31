// The chest microphone as a Web Audio graph (numbers in micModel.ts). Every
// sound the mode plays in the effects, ambience and voice groups comes through
// here instead of the engine mixer's own buses: it overloads on the rifle,
// sounds small and muffled, pumps as its automatic gain clamps and lets go,
// and goes deaf for a moment after a shell lands close.
import type { MixGroup, MixVolumes } from '../../engine/mix.ts'
import { MIC, MIC_GROUPS, deafness, fieldReturns, micLevels, overloadCurve } from './micModel.ts'

export type Mic = ReturnType<typeof createMic>

/** The open-air tail: a few hard returns, then a long dark wash. */
function fieldTail(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.ceil(sr * MIC.tail.seconds)
  const b = ctx.createBuffer(2, n, sr)
  const returns = fieldReturns()
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    let lp = 0
    for (let i = 0; i < n; i++) {
      const t = i / sr
      const k = 0.72 + 0.25 * (i / n)
      lp = lp * k + (Math.random() * 2 - 1) * (1 - k)
      d[i] = 0.5 * lp * Math.exp(-t / 0.55) * Math.min(1, t / 0.05)
    }
    for (const r of returns) {
      const at = Math.floor(r.time * sr)
      const width = Math.floor(sr * 0.004)
      const g = r.side === c ? r.gain : r.gain * 0.45
      for (let i = 0; i < width && at + i < n; i++) d[at + i] += g * (Math.random() * 2 - 1) * (1 - i / width)
    }
  }
  return b
}

export function createMic(ctx: AudioContext, volumes: MixVolumes) {
  const now = ctx.currentTime
  const sum = ctx.createGain()
  const overload = ctx.createWaveShaper()
  overload.curve = overloadCurve() as Float32Array<ArrayBuffer>
  overload.oversample = '2x'
  const biquad = (type: BiquadFilterType, frequency: number, q: number, gain = 0) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(frequency, now)
    f.Q.setValueAtTime(q, now)
    f.gain.setValueAtTime(gain, now)
    return f
  }
  const low = biquad('highpass', MIC.highpass, 0.7)
  const boxy = biquad('peaking', MIC.boxy.frequency, MIC.boxy.q, MIC.boxy.gain)
  const presence = biquad('peaking', MIC.presence.frequency, MIC.presence.q, MIC.presence.gain)
  const capsule = biquad('lowpass', MIC.lowpass, 0.6)
  const compressor = (o: typeof MIC.agc) => {
    const c = ctx.createDynamicsCompressor()
    c.threshold.setValueAtTime(o.threshold, now)
    c.knee.setValueAtTime(o.knee, now)
    c.ratio.setValueAtTime(o.ratio, now)
    c.attack.setValueAtTime(o.attack, now)
    c.release.setValueAtTime(o.release, now)
    return c
  }
  const agc = compressor(MIC.agc)
  const trim = ctx.createGain()
  trim.gain.setValueAtTime(MIC.trim, now)
  const limit = compressor(MIC.limit)
  sum.connect(overload).connect(low).connect(boxy).connect(presence).connect(capsule).connect(agc).connect(trim).connect(limit)
  limit.connect(ctx.destination)

  // The tail rings back into the mic, so it is coloured and pumped too.
  const tail = ctx.createGain()
  const verb = ctx.createConvolver()
  verb.buffer = fieldTail(ctx)
  const back = ctx.createGain()
  back.gain.setValueAtTime(MIC.tail.level, now)
  tail.connect(verb).connect(back).connect(sum)

  const groups = new Map<MixGroup, GainNode>()
  const levels = micLevels(volumes)
  for (const g of MIC_GROUPS) {
    const bus = ctx.createGain()
    bus.gain.setValueAtTime(levels[g], now)
    bus.connect(sum)
    groups.set(g, bus)
  }

  return {
    /** Does this group go through the mic? */
    has: (group: MixGroup) => groups.has(group),
    input: (group: MixGroup): AudioNode => groups.get(group) ?? sum,
    /** Where sounds send their share of the open-air tail. */
    tail: tail as AudioNode,
    setLevels(v: MixVolumes) {
      const l = micLevels(v), t = ctx.currentTime
      for (const [g, bus] of groups) bus.gain.setTargetAtTime(l[g], t, 0.05)
    },
    /** A near shell: the capsule's top end drops away and comes back. */
    deafen(amount: number, recover: number) {
      const t = ctx.currentTime
      const f = capsule.frequency
      f.cancelScheduledValues(t)
      f.setValueAtTime(f.value, t)
      f.exponentialRampToValueAtTime(deafness(amount, 0, recover), t + 0.03)
      f.setTargetAtTime(MIC.lowpass, t + 0.12, Math.max(0.1, recover / 3))
    },
    /** How hard the automatic gain is clamping now (dB, 0 = open). */
    reduction: () => agc.reduction,
    dispose() {
      for (const n of [sum, overload, low, boxy, presence, capsule, agc, trim, limit, tail, verb, back, ...groups.values()]) n.disconnect()
    },
  }
}
