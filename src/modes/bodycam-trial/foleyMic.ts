import { groupLevel, softClip, type MixVolumes } from '../../engine/mix.ts'
import { hallEcho, seeded } from './foley.ts'
import { MIC_HISS, micHiss } from './micHiss.ts'
import { shotReflections } from './shotReflections.ts'

/** Loudness of the hall's echo against a sound sent to it at full. */
const ECHO = 0.55
const TRIM = 0.6
/** How hard the muzzle blast hits the clipping stage. */
const BLAST = 0.55

/** What is worn on the chest is not a studio microphone: a small capsule
 * behind a grille, with automatic gain that a gunshot slams shut. The room
 * drops away after each shot, then swells back. */
export function makeMic(ctx: BaseAudioContext, volumes: MixVolumes) {
  const chain: AudioNode[] = []
  const filter = (type: BiquadFilterType, frequency: number, q: number, gain = 0) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = frequency
    f.Q.value = q
    f.gain.value = gain
    chain.push(f)
  }
  filter('highpass', 95, 0.6)
  filter('peaking', 2700, 0.8, 4)
  filter('lowpass', 8200, 0.6)
  const agc = ctx.createDynamicsCompressor()
  agc.threshold.value = -26
  agc.knee.value = 10
  agc.ratio.value = 5
  agc.attack.value = 0.004
  agc.release.value = 0.55
  const overload = ctx.createWaveShaper()
  overload.curve = Float32Array.from({ length: 2049 }, (_, i) => softClip(i / 1024 - 1))
  // Browsers add make-up gain to a compressor. Take most of it back, or the
  // draught comes up as loud as the footsteps.
  const trim = ctx.createGain()
  trim.gain.value = TRIM
  chain.push(agc, trim, overload)
  chain.reduce((from, to) => from.connect(to))
  overload.connect(ctx.destination)
  // Its own noise goes through the same gain as the room, so a shot shuts it
  // off and it creeps back up in the quiet afterwards.
  selfNoise(ctx, groupLevel(volumes, 'ambience', false)).connect(chain[0])

  const echo = ctx.createConvolver()
  const response = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 1.7), ctx.sampleRate)
  for (const side of [0, 1]) response.getChannelData(side).set(hallEcho(ctx.sampleRate, 11 + side))
  echo.buffer = response
  const back = ctx.createGain()
  back.gain.value = ECHO
  echo.connect(back).connect(chain[0])

  // Each group follows its own slider, both direct and through the echo.
  const group = (name: 'effects' | 'ambience') => {
    const dry = ctx.createGain(), wet = ctx.createGain()
    dry.gain.value = wet.gain.value = groupLevel(volumes, name, false)
    dry.connect(chain[0])
    wet.connect(echo)
    return { dry, wet }
  }
  const effects = group('effects')
  // The gain cannot turn a gunshot down before it has already overloaded the
  // capsule, so the pistol also goes straight to the clipping stage.
  const blast = ctx.createGain(), clip = ctx.createGain()
  clip.gain.value = groupLevel(volumes, 'effects', false) * BLAST
  blast.connect(effects.dry)
  blast.connect(clip).connect(overload)
  const reflect = makeReflections(ctx, effects.dry)
  return { effects, ambience: group('ambience'), pistol: { dry: blast, wet: effects.wet }, reflect }
}

function selfNoise(ctx: BaseAudioContext, volume: number) {
  const data = micHiss(ctx.sampleRate, seeded(5))
  const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
  buffer.getChannelData(0).set(data)
  const source = ctx.createBufferSource(), level = ctx.createGain()
  source.buffer = buffer
  source.loop = true
  level.gain.value = MIC_HISS.level * volume
  source.start()
  return source.connect(level)
}

// One shared set of early returns into the effects bus. The latest return
// clears in 55 + 72 ms, before the pistol can fire again at 150 ms.
function makeReflections(ctx: BaseAudioContext, output: AudioNode) {
  const plaster = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 5100, Q: -3 })
  const taps = Array.from({ length: 4 }, () => {
    const delay = new DelayNode(ctx, { maxDelayTime: 0.08 })
    const level = ctx.createGain()
    const pan = ctx.createStereoPanner()
    plaster.connect(delay).connect(level).connect(pan).connect(output)
    return { delay, level, pan }
  })

  return (source: AudioNode, start: number, ...pose: Parameters<typeof shotReflections>) => {
    // Tap this shot alone. Leave the recording's own tail and older shots
    // out of the delay lines, even when firing as fast as possible.
    const attack = ctx.createGain()
    attack.gain.setValueAtTime(1, start + 0.018)
    attack.gain.linearRampToValueAtTime(0, start + 0.055)
    source.connect(attack).connect(plaster)
    shotReflections(...pose).forEach(({ delay, gain, pan }, i) => {
      const tap = taps[i]
      tap.delay.delayTime.setValueAtTime(delay, start)
      tap.level.gain.setValueAtTime(gain, start)
      tap.pan.pan.setValueAtTime(pan, start)
    })
    return attack
  }
}
