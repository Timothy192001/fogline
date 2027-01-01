// Pillar 9: procedural spatial audio, everything synthesized in audioSynth.ts.
//
// The chest-microphone foley module (modules/foley.ts) already plays the
// pistol, boots, reload and nearby zombie throats, partly from recordings.
// When it is running this module adds only what it lacks, so nothing is
// heard twice: the radio, the building (hum, settling boards, cries from
// other floors), kit rattle on each step, and the long tail of every shot
// rolling through the far wings. With foley skipped (&skip=foley) or absent,
// this module plays the whole soundscape itself from code-made sounds.
import * as THREE from 'three'
import { listenForRise, riseSound } from '../riseFoley.ts'
import type { MixVolumes } from '../../../engine/mix.ts'
import { softClip } from '../../../engine/mix.ts'
import {
  drip, footfalls, hearZombie, makeThroat, reloadCues, rustle, type ReloadCue, type Throat, type ThroatCue,
} from '../foley.ts'
import { swipeNoise, swipeRate, type SwipePass } from '../swipeFoley.ts'
import { modulePaths } from '../lifecycle.ts'
import {
  CORRIDOR, FAR_WING, RADIO, aimedAt, bodyFall, distantDelay, distantSpot, fleshHit, floorCreak, footstepPlayback,
  gearJingle, hallImpulse, heavyBoot, mixLevels, occlusion, pistolReport, radioSchedule, reloadSound, roomTone,
  seeded, shellCasing, squelch, synthVoice, voiceParams, zombieFoot, type Levels, type VoiceKind,
} from '../audioSynth.ts'

// Structural subset of the trial registry, so this file builds without it.
interface AudioState {
  time: number
  player: { position: THREE.Vector3; yaw: number; speed: number; stride: number }
  weapon: { ammo: number; reloadTime: number; reloadRemaining: number }
  zombies: { root: THREE.Object3D; alive: boolean }[]
}

interface AudioHost {
  camera: THREE.PerspectiveCamera
  settings: MixVolumes & { quality: string }
  ui?: HTMLElement
  state: AudioState
  register(hooks: {
    order: number
    onInit(): void
    onShot(state: AudioState): void
    onReload(state: AudioState): void
    onUpdate(dt: number, state: AudioState): void
    dispose(): void
  }): void
}

declare global {
  interface Window {
    /** Read-only diagnostics for headless checks. */
    bodycamTrialAudio?: { mode: 'full' | 'layer'; state(): string; voices(): number; level(): number; ready(): number }
  }
}

/** Is the recorded foley module on this build and not skipped by the URL? */
const FOLEY_FILE = import.meta.glob('./foley.ts', { eager: true, import: 'registerBodycamModule' })
function foleyRuns(search: string) {
  const files = Object.fromEntries(Object.keys(FOLEY_FILE).map(path => [path.replace(/^\.\//, './modules/'), {}]))
  return modulePaths(files, search).length > 0
}

/** Synthesis rate for every buffer but the impulse responses, which must
 * match the context. Browsers resample the rest on playback. */
const SR = 48000
/** Throats and the radio carry nothing above 8 kHz: half the work. */
const VOICE_SR = 24000
const MAX_VOICES = 32
/** Impulse responses live only in the convolvers. */
const IMPULSE = /^(hall|far)[LR]$/
/** Longest radio murmur kept, in syllables. */
const MURMURS = 14
/** Milliseconds of synthesis per slice while the bank warms up. Slices run
 * between frames, so a slow renderer does not also slow the warm-up. */
const BUDGET = 4

const LEVEL = {
  shot: 2.6, shotEcho: 0.75, farShot: 0.55, blast: 0.5,
  boot: 1, cloth: 1, jingle: 1, creak: 1,
  tone: 0.11, toneLayered: 0.06, distant: 0.9, settle: 0.35,
  squelch: 0.7, murmur: 0.22, hiss: 0.05, radioRoom: 0.12,
}

/** Synthesized cue for each zombie sound the foley logic hears. */
const THROAT: Record<ThroatCue, [bank: string, volume: number, rate: number]> = {
  idle: ['gurgle', 0.45, 1], groan: ['groan', 0.8, 1], screech: ['screech', 1, 1], attack: ['attack', 1, 1],
  pain: ['pain', 0.9, 1], die: ['die', 0.9, 1], drag: ['zdrag', 0.45, 1], step: ['zstep', 0.4, 0.9],
  run: ['zstep', 0.75, 1.05], fall: ['fall', 1, 1],
}

type Group = 'effects' | 'ambience' | 'voice'
interface Out { dry: AudioNode; wet: AudioNode; far: AudioNode; release?: () => void }
interface Playing { stop(): void }
interface Mouth { mind: Throat; out: Out; panner: PannerNode; cry?: Playing }
interface Bus { dry: GainNode; wet: GainNode; far: GainNode }

const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3()
const vary = (n: number) => 1 - n + 2 * n * Math.random()

export function registerBodycamModule(api: AudioHost): void {
  const { camera, state, settings } = api
  const mode: 'full' | 'layer' = foleyRuns(typeof location === 'undefined' ? '' : location.search) ? 'layer' : 'full'
  const full = mode === 'full'
  const off = new AbortController()
  const pcm = new Map<string, Float32Array[]>()
  const rates = new Map<string, number>()
  const bank = new Map<string, AudioBuffer[]>()
  const jobs: (() => void)[] = []
  const mouths = new Map<AudioState['zombies'][number], Mouth>()
  const heard = new Map<string, number>() // radio lines already keyed up, by text
  let ctx: AudioContext | undefined
  let buses: Record<Group, Bus> | undefined
  let pistol: Out | undefined
  let hiss: GainNode | undefined
  let analyser: AnalyserNode | undefined
  let levelNodes: GainNode[] = []
  let levels: Levels = mixLevels(settings)
  let wanted = false, ambienceStarted = false, voices = 0, total = 0
  let stride = 0, yaw = 0, twist = 0, reload = 0, dry = false
  let distant = 6, settle = 4, drop = 5, lastRadio = -Infinity
  let diagnostics: Window['bodycamTrialAudio']
  let pumping: ReturnType<typeof setTimeout> | undefined

  // ---- Bank ---------------------------------------------------------------

  function define(name: string, count: number, make: (seed: number) => Float32Array, rate = SR) {
    total += count
    rates.set(name, rate)
    const salt = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    for (let i = 0; i < count; i++) {
      jobs.push(() => {
        const data = make((salt + 977 * i) >>> 0)
        pcm.set(name, [...pcm.get(name) ?? [], data])
        if (ctx) bank.set(name, [...bank.get(name) ?? [], toBuffer(data, rate)])
      })
    }
  }

  function toBuffer(data: Float32Array, rate = SR) {
    const buffer = ctx!.createBuffer(1, data.length, rate)
    buffer.getChannelData(0).set(data)
    return buffer
  }

  function warm() {
    pumping = undefined
    const until = performance.now() + BUDGET
    while (jobs.length && performance.now() < until) jobs.shift()!()
    if (jobs.length && !off.signal.aborted) pumping = setTimeout(warm, 0)
  }

  /** A cry, or the radio's murmur for a line of `syllables`. */
  const voice = (kind: VoiceKind, syllables = 0) => (seed: number) =>
    synthVoice(VOICE_SR, voiceParams(kind, seeded(seed ^ 0x5bd1e995), syllables), seed)
  const speech = (count: number) => voice('radio', count)

  /** Soonest needed first: a shot can come with the first click. */
  function prepare() {
    define('report', 3, seed => pistolReport(SR, seed))
    // Impulse responses at the rate the context is asked for (see wake).
    for (const [name, shape, seed] of [['hall', CORRIDOR, 23], ['far', FAR_WING, 41]] as const) {
      total++
      jobs.push(() => {
        const [left, right] = hallImpulse(SR, seed, shape)
        pcm.set(`${name}L`, [left])
        pcm.set(`${name}R`, [right])
      })
    }
    if (full) {
      for (const sound of ['palmBrace', 'bootPlant'] as const) define(sound, 2, seed => riseSound(SR, seed, sound))
      define('boot', 8, seed => heavyBoot(SR, seed))
      define('cloth', 5, seed => rustle(SR, seed))
      for (const kind of ['release', 'clatter', 'seat', 'slide', 'reach'] as ReloadCue[]) define(kind, 2, seed => reloadSound(SR, kind, seed))
      define('shell', 3, seed => shellCasing(SR, seed))
      define('flesh', 3, seed => fleshHit(SR, seed))
    }
    define('open', 3, seed => squelch(SR, 'open', seed))
    define('close', 3, seed => squelch(SR, 'close', seed))
    define('swipe', 4, seed => swipeNoise(VOICE_SR, seed), VOICE_SR)
    define('jingle', 6, seed => gearJingle(SR, seed))
    define('creak', 5, seed => floorCreak(SR, seed))
    define('tone', 1, seed => roomTone(SR, 8, seed))
    for (let n = 2; n <= MURMURS; n++) define(`radio${n}`, 1, speech(n), VOICE_SR)
    define('howl', 4, voice('howl'), VOICE_SR)
    if (full) {
      define('pain', 4, voice('pain'), VOICE_SR)
      define('screech', 3, voice('screech'), VOICE_SR)
      define('attack', 3, voice('attack'), VOICE_SR)
      define('groan', 5, voice('groan'), VOICE_SR)
      define('die', 3, voice('die'), VOICE_SR)
      define('gurgle', 3, voice('gurgle'), VOICE_SR)
      define('fall', 3, seed => bodyFall(SR, seed))
      define('zstep', 4, seed => zombieFoot(SR, seed, false))
      define('zdrag', 3, seed => zombieFoot(SR, seed, true))
      define('drip', 4, seed => drip(SR, seed))
    } else {
      define('groan', 3, voice('groan'), VOICE_SR)
      define('fall', 2, seed => bodyFall(SR, seed))
    }
  }

  // ---- Graph --------------------------------------------------------------

  /** Everything ends in what the vest microphone makes of it: tinny top,
   * no deep bass, automatic gain that a shot slams shut, and a capsule that
   * clips. The radio speaker sits on the same vest. */
  function build(c: AudioContext) {
    const filter = (type: BiquadFilterType, frequency: number, q: number, gain = 0) => {
      const f = c.createBiquadFilter()
      f.type = type
      f.frequency.value = frequency
      f.Q.value = q
      f.gain.value = gain
      return f
    }
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -4
    limiter.knee.value = 2
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.15
    analyser = c.createAnalyser()
    analyser.fftSize = 2048
    limiter.connect(analyser)
    limiter.connect(c.destination)

    const agc = c.createDynamicsCompressor()
    agc.threshold.value = -24
    agc.knee.value = 10
    agc.ratio.value = 4
    agc.attack.value = 0.004
    agc.release.value = 0.5
    const trim = c.createGain()
    trim.gain.value = 0.62
    const clip = c.createWaveShaper()
    clip.curve = Float32Array.from({ length: 2049 }, (_, i) => softClip(i / 1024 - 1))
    const mic = filter('highpass', 90, 0.6)
    mic.connect(filter('peaking', 2600, 0.8, 3.5)).connect(filter('lowpass', 8800, 0.5)).connect(agc).connect(trim).connect(clip).connect(limiter)

    const convolver = (name: string, shape: typeof CORRIDOR, seed: number, level: number) => {
      const node = c.createConvolver()
      node.normalize = false
      // A convolver's buffer must match the context's rate.
      const ready = c.sampleRate === SR && pcm.get(`${name}L`)?.[0] && pcm.get(`${name}R`)?.[0]
      const [left, right] = ready ? [pcm.get(`${name}L`)![0], pcm.get(`${name}R`)![0]] : hallImpulse(c.sampleRate, seed, shape)
      const buffer = c.createBuffer(2, left.length, c.sampleRate)
      buffer.getChannelData(0).set(left)
      buffer.getChannelData(1).set(right)
      node.buffer = buffer
      const gain = c.createGain()
      gain.gain.value = level
      node.connect(gain).connect(mic)
      return node
    }
    // Unit-energy responses: these levels are the echo's loudness.
    const hall = convolver('hall', CORRIDOR, 23, 3.2), far = convolver('far', FAR_WING, 41, 2.4)

    const radio = filter('highpass', 380, 0.7)
    const shaper = c.createWaveShaper()
    shaper.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(3 * (i / 512 - 1)) / Math.tanh(3))
    const speaker = c.createGain()
    speaker.gain.value = 0.9
    radio.connect(filter('peaking', 1800, 1.1, 6)).connect(filter('lowpass', 3300, 0.9)).connect(shaper).connect(speaker).connect(mic)
    const room = c.createGain()
    room.gain.value = LEVEL.radioRoom
    speaker.connect(room).connect(hall)

    const bus = (group: Group, into: AudioNode): Bus => {
      const make = (to: AudioNode) => {
        const node = c.createGain()
        node.gain.value = levels[group]
        node.connect(to)
        return node
      }
      return { dry: make(into), wet: make(hall), far: make(far) }
    }
    buses = { effects: bus('effects', mic), ambience: bus('ambience', mic), voice: bus('voice', radio) }

    // A shot overloads the capsule before the gain can react, so the pistol
    // also goes straight into the clipping stage.
    const blast = c.createGain(), straight = c.createGain()
    straight.gain.value = levels.effects * LEVEL.blast
    blast.connect(buses.effects.dry)
    blast.connect(straight).connect(clip)
    pistol = { dry: blast, wet: buses.effects.wet, far: buses.effects.far }
    levelNodes = [straight]

    // The radio's carrier: hiss that sits under a transmission.
    hiss = c.createGain()
    hiss.gain.value = 0
    const noise = c.createBuffer(1, SR, SR), data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const loop = c.createBufferSource()
    loop.buffer = noise
    loop.loop = true
    loop.connect(filter('bandpass', 2200, 0.6)).connect(hiss).connect(buses.voice.dry)
    loop.start()
  }

  /** Sounds leave the page only after a tap or key, never from a hidden tab.
   * The context is made inside the gesture so every browser lets it run. */
  function wake() {
    if (document.hidden) return
    wanted = true
    if (!ctx) {
      try {
        ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: SR })
      } catch {
        try {
          ctx = new AudioContext({ latencyHint: 'interactive' })
        } catch (error) {
          console.warn('Bodycam Trial audio unavailable', error)
          return
        }
      }
      for (const [name, list] of pcm) if (!IMPULSE.test(name)) bank.set(name, list.map(data => toBuffer(data, rates.get(name))))
      build(ctx)
      ambience()
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  /** The building's hum, always on under everything. */
  function ambience() {
    const list = bank.get('tone')
    if (!ctx || !buses || !list || ambienceStarted) return
    ambienceStarted = true
    const source = ctx.createBufferSource()
    source.buffer = list[0]
    source.loop = true
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.gain.setTargetAtTime(full ? LEVEL.tone : LEVEL.toneLayered, ctx.currentTime, 2)
    source.connect(gain).connect(buses.ambience.dry)
    source.start()
  }

  function setLevels() {
    const next = mixLevels(settings)
    if (!ctx || !buses) return void (levels = next)
    if (next.effects === levels.effects && next.ambience === levels.ambience && next.voice === levels.voice) return
    levels = next
    const now = ctx.currentTime
    for (const group of ['effects', 'ambience', 'voice'] as Group[]) {
      for (const node of Object.values(buses[group])) node.gain.setTargetAtTime(levels[group], now, 0.05)
    }
    for (const node of levelNodes) node.gain.setTargetAtTime(levels.effects * LEVEL.blast, now, 0.05)
  }

  /** A point in the building. Far ones are dulled by walls and mostly echo. */
  function place(at: THREE.Vector3, group: Group = 'effects', muffled = false): Out & { panner: PannerNode } {
    const c = ctx!, b = buses![group]
    const panner = c.createPanner()
    panner.panningModel = settings.quality === 'low' ? 'equalpower' : 'HRTF'
    panner.distanceModel = 'inverse'
    panner.refDistance = 1.3
    panner.rolloffFactor = muffled ? 0.35 : 1.15
    move(panner, at)
    const wet = c.createGain(), far = c.createGain()
    const through = muffled ? occlusion(at.distanceTo(state.player.position)) : { gain: 1, cutoff: 20000, wet: 0.3 }
    wet.gain.value = through.wet * 0.6
    far.gain.value = muffled ? through.wet * 0.5 : 0.05
    let head: AudioNode = panner
    if (muffled) {
      const lowpass = c.createBiquadFilter()
      lowpass.type = 'lowpass'
      lowpass.frequency.value = through.cutoff
      const gain = c.createGain()
      gain.gain.value = through.gain
      panner.connect(lowpass).connect(gain)
      head = gain
    }
    head.connect(b.dry)
    wet.connect(b.wet)
    far.connect(b.far)
    return {
      dry: panner, wet, far, panner,
      release() { panner.disconnect(); head.disconnect(); wet.disconnect(); far.disconnect() },
    }
  }

  function move(panner: PannerNode, at: THREE.Vector3) {
    if (panner.positionX) {
      panner.positionX.value = at.x
      panner.positionY.value = at.y
      panner.positionZ.value = at.z
    } else panner.setPosition(at.x, at.y, at.z)
  }

  interface PlayOptions { volume?: number; rate?: number; echo?: number; far?: number; delay?: number; out?: Out; group?: Group }

  /** `echo` goes down this corridor, `far` rolls on through the rest of the building. */
  function play(name: string, o: PlayOptions = {}): Playing | undefined {
    const list = bank.get(name)
    if (!ctx || !buses || !wanted || ctx.state !== 'running' || !list?.length || voices >= MAX_VOICES) return
    const { volume = 1, rate = 1, echo = 0.25, far = 0, delay = 0, group = 'effects' } = o
    const out: Out = o.out ?? buses[group]
    const source = ctx.createBufferSource()
    source.buffer = list[Math.floor(Math.random() * list.length)]
    source.playbackRate.value = rate * vary(0.035)
    const gain = ctx.createGain()
    gain.gain.value = volume * vary(0.08)
    source.connect(gain).connect(out.dry)
    const sends: GainNode[] = []
    for (const [level, to] of [[echo, out.wet], [far, out.far]] as const) {
      if (level <= 0) continue
      const send = ctx.createGain()
      send.gain.value = level
      gain.connect(send).connect(to)
      sends.push(send)
    }
    voices++
    source.onended = () => {
      voices--
      gain.disconnect()
      for (const send of sends) send.disconnect()
      out.release?.()
    }
    source.start(ctx.currentTime + delay)
    return {
      stop() {
        if (!ctx) return
        const t = ctx.currentTime
        gain.gain.setTargetAtTime(0, t, 0.018)
        try { source.stop(t + 0.12) } catch { /* already stopped */ }
      },
    }
  }

  /** A one-off at a point; its place in the hall is released when it ends. */
  function playAt(at: THREE.Vector3, name: string, o: PlayOptions = {}, muffled = false) {
    if (!ctx || !buses || !bank.has(name) || voices >= MAX_VOICES) return
    const out = place(at, o.group, muffled)
    if (!play(name, { ...o, out })) out.release?.()
  }

  // Both audio modes share this cue. Keep the hand separate from the
  // zombie's voice so it can sweep past the mic without moving the cry.
  function swipe(event: Event) {
    if (!ctx || !buses || !wanted || ctx.state !== 'running') return
    const pass = (event as CustomEvent<SwipePass>).detail
    const { from, to, seconds, volume } = pass
    const out = place(v.set(from.x, from.y, from.z))
    const p = out.panner, now = ctx.currentTime
    if (p.positionX) {
      p.positionX.setValueAtTime(from.x, now).linearRampToValueAtTime(to.x, now + seconds)
      p.positionY.setValueAtTime(from.y, now).linearRampToValueAtTime(to.y, now + seconds)
      p.positionZ.setValueAtTime(from.z, now).linearRampToValueAtTime(to.z, now + seconds)
    }
    if (!play('swipe', { out, volume, rate: swipeRate(pass), echo: 0.08 })) out.release?.()
  }

  // ---- Radio --------------------------------------------------------------

  /** Murmured speech for one line. Lines longer than the bank's longest
   * murmur play it faster, then the carrier hiss carries the rest. */
  function murmur(count: number): AudioBuffer | undefined {
    const list = bank.get(`radio${Math.min(MURMURS, Math.max(2, count))}`)
    return list?.[Math.floor(Math.random() * list.length)]
  }

  /** Squelch open, a voice behind the hiss, squelch tail. One per line. */
  function transmit(text: string, duration?: number) {
    const now = state.time
    const lines = radioSchedule(text, duration).filter(line => {
      const key = line.text.toLowerCase()
      const last = heard.get(key)
      return last === undefined || now - last > 6
    })
    for (const line of lines) heard.set(line.text.toLowerCase(), now + line.start)
    if (!lines.length || !ctx || !buses || !wanted || ctx.state !== 'running') return
    const t0 = ctx.currentTime
    for (const line of lines) {
      const start = t0 + Math.max(0, line.start - RADIO.lead)
      play('open', { group: 'voice', volume: LEVEL.squelch, echo: 0, delay: start - t0 })
      const spoken = murmur(line.syllables)
      if (spoken) {
        const source = ctx.createBufferSource(), gain = ctx.createGain()
        source.buffer = spoken
        // Fit the murmur to the caption's time on screen.
        const room = Math.max(0.3, line.end - line.start - 0.15)
        source.playbackRate.value = Math.min(1.25, Math.max(0.8, spoken.duration / room))
        gain.gain.value = LEVEL.murmur
        source.connect(gain).connect(buses.voice.dry)
        source.onended = () => gain.disconnect()
        source.start(t0 + line.start + 0.03)
      }
      hiss!.gain.setTargetAtTime(LEVEL.hiss, start + 0.02, 0.01)
      hiss!.gain.setTargetAtTime(0, t0 + line.end + 0.18, 0.01)
      play('close', { group: 'voice', volume: LEVEL.squelch, echo: 0, delay: t0 + line.end - ctx.currentTime })
    }
    lastRadio = now
  }

  function onRadio(event: Event) {
    const detail = (event as CustomEvent).detail as unknown
    const text = typeof detail === 'string' ? detail : (detail as { text?: unknown } | null)?.text
    const duration = (detail as { duration?: unknown } | null)?.duration
    if (typeof text === 'string' && text.trim()) transmit(text, typeof duration === 'number' ? duration : undefined)
  }

  /** Captions a HUD shows without an event (its own opening exchange) still
   * key the radio. Lines already keyed by an event are skipped by text. */
  function watchCaptions() {
    if (!api.ui || typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(records => {
      if (state.time - lastRadio < 0.8) return
      for (const record of records) {
        for (const node of record.addedNodes) {
          const text = node.textContent?.trim() ?? ''
          if (!text.startsWith('>>')) continue
          const line = text.replace(/^>>\s*/, '').split('\n')[0]
          const known = [...heard.keys()].some(k => k.startsWith(line.toLowerCase()) || line.toLowerCase().startsWith(k))
          if (!known && line.length > 1) return transmit(line)
        }
      }
    })
    observer.observe(api.ui, { childList: true, subtree: true })
    off.signal.addEventListener('abort', () => observer.disconnect())
  }

  // ---- Body, pistol and zombies (only without the foley module) -----------

  function handleReload(cue: ReloadCue) {
    const { position } = state.player
    if (cue === 'clatter') playAt(v.set(position.x + 0.15, position.y + 0.02, position.z), 'clatter', { volume: 0.75, echo: 0.7 })
    else if (cue === 'reach') play('reach', { volume: 0.5, echo: 0.05 })
    else play(cue, { volume: cue === 'slide' ? 0.85 : 0.65, echo: 0.2 })
  }

  function mouth(entry: AudioState['zombies'][number]) {
    let found = mouths.get(entry)
    if (!found) {
      const out = place(entry.root.position)
      found = { mind: makeThroat(), out, panner: out.panner }
      mouths.set(entry, found)
    }
    return found
  }

  function zombies(dt: number, list: AudioState['zombies']) {
    for (const entry of list) {
      const m = mouth(entry), at = entry.root.position
      const cues = hearZombie(m.mind, { x: at.x, z: at.z, alive: entry.alive }, at.distanceTo(state.player.position), dt, Math.random)
      move(m.panner, v.set(at.x, at.y + (entry.alive ? 1.45 : 0.3), at.z))
      for (const cue of cues) {
        const [name, volume, rate] = THROAT[cue]
        const vocal = !['drag', 'step', 'run', 'fall'].includes(cue)
        if (vocal || (cue === 'fall' && !cues.includes('die'))) m.cry?.stop()
        const sound = play(name, { volume, rate, echo: vocal ? 0.8 : 0.5, far: vocal ? 0.25 : 0.1, delay: cue === 'fall' ? 0.42 : 0, out: { ...m.out, release: undefined } })
        if (vocal) m.cry = sound
      }
    }
    for (const [entry, m] of mouths) {
      if (list.includes(entry)) continue
      m.cry?.stop()
      m.out.release?.()
      mouths.delete(entry)
    }
  }

  function listen() {
    const l = ctx!.listener
    camera.updateWorldMatrix(true, false)
    camera.getWorldPosition(v)
    camera.getWorldDirection(w)
    up.set(0, 1, 0).transformDirection(camera.matrixWorld)
    if (l.positionX) {
      l.positionX.value = v.x; l.positionY.value = v.y; l.positionZ.value = v.z
      l.forwardX.value = w.x; l.forwardY.value = w.y; l.forwardZ.value = w.z
      l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z
    } else {
      l.setPosition(v.x, v.y, v.z)
      l.setOrientation(w.x, w.y, w.z, up.x, up.y, up.z)
    }
  }

  function building(dt: number, alive: number) {
    const { x, y, z } = state.player.position
    distant -= dt
    if (distant <= 0) {
      distant = distantDelay(Math.random, alive)
      const [sx, sy, sz] = distantSpot(Math.random, x, y + 1.4, z)
      // Mostly cries; now and then something heavy goes over a floor away.
      const name = Math.random() < 0.7 ? 'howl' : Math.random() < 0.6 ? 'groan' : 'fall'
      playAt(v.set(sx, sy, sz), name, { group: 'ambience', volume: LEVEL.distant, rate: 0.85 + 0.2 * Math.random(), echo: 1, far: 1 }, true)
    }
    settle -= dt
    if (settle <= 0) {
      settle = 5 + 11 * Math.random()
      const [sx, sy, sz] = distantSpot(Math.random, x, y, z)
      playAt(v.set(x + (sx - x) * 0.4, sy, z + (sz - z) * 0.4), 'creak', { group: 'ambience', volume: LEVEL.settle, rate: 0.8 + 0.3 * Math.random(), echo: 0.8, far: 0.3 }, true)
    }
    if (!full) return
    drop -= dt
    if (drop <= 0) {
      drop = 3.5 + 8 * Math.random()
      playAt(v.set(x + 3 * (Math.random() - 0.5), y, z + (3 + 5 * Math.random()) * (Math.random() < 0.5 ? -1 : 1)),
        'drip', { group: 'ambience', volume: 0.45, echo: 1.2 })
    }
  }

  api.register({
    order: 31, // after the camera, the zombies and the foley module
    onInit() {
      const { signal } = off
      if (full) listenForRise(signal, playAt)
      prepare()
      warm()
      for (const type of ['pointerdown', 'mousedown', 'touchend', 'keydown']) {
        window.addEventListener(type, wake, { signal, capture: true, passive: true })
      }
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return
        if (document.hidden) void ctx.suspend().catch(() => {})
        else if (wanted) void ctx.resume().catch(() => {})
      }, { signal })
      window.addEventListener('bodycam:swipe', swipe, { signal })
      window.addEventListener('bodycam:radio', onRadio, { signal })
      watchCaptions()
      // The click that opened the trial already counts as a gesture.
      const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
      if (activation?.hasBeenActive) wake()
      stride = state.player.stride
      yaw = state.player.yaw
      window.bodycamTrialAudio = diagnostics = {
        mode,
        state: () => ctx?.state ?? 'asleep',
        voices: () => voices,
        ready: () => (total ? 1 - jobs.length / total : 1),
        level() {
          if (!analyser) return 0
          const data = new Float32Array(analyser.fftSize)
          analyser.getFloatTimeDomainData(data)
          return Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length)
        },
      }
    },
    onShot({ player }) {
      if (!ctx || !buses) return
      if (full) {
        play('report', { volume: LEVEL.shot, echo: LEVEL.shotEcho, far: LEVEL.farShot, out: pistol })
        camera.getWorldDirection(w)
        const { x, y, z } = player.position
        playAt(v.set(x - w.z * 0.9, y + 0.02, z + w.x * 0.9), 'shell', { volume: 0.5, echo: 0.6, delay: 0.36 + 0.15 * Math.random() })
        camera.getWorldPosition(v)
        const living = state.zombies.filter(z => z.alive)
        const hit = aimedAt(v.toArray(), w.toArray(), living.map(z => z.root.position.toArray()))
        if (hit >= 0) {
          const m = mouth(living[hit])
          m.mind.hit = 'body'
          play('flesh', { volume: 0.8, delay: 0.03, out: { ...m.out, release: undefined } })
        }
      } else {
        // Foley plays the report and its corridor echo. This adds the rest
        // of the building answering, a beat later and much darker.
        const far = buses.effects.far
        play('report', { volume: LEVEL.farShot * 1.4, echo: 0, out: { dry: far, wet: far, far } })
      }
    },
    onReload({ weapon }) {
      dry = weapon.ammo === 0
      reload = 0
    },
    onUpdate(dt, { player, weapon, zombies: list }) {
      if (!ctx) return
      if (!ambienceStarted) ambience()
      setLevels()
      listen()

      for (const foot of footfalls(stride, player.stride)) {
        const step = footstepPlayback(player.speed, foot, Math.random)
        if (full) {
          play('boot', { volume: LEVEL.boot * step.gain, rate: step.rate, echo: 0.35, far: 0.04 })
          play('cloth', { volume: LEVEL.cloth * step.cloth, echo: 0.03, delay: 0.03 })
        }
        if (step.jingle) play('jingle', { volume: LEVEL.jingle * step.jingle, echo: 0.05, delay: 0.015 + 0.02 * Math.random() })
        if (step.creak) {
          const { x, y, z } = player.position
          playAt(v.set(x, y, z), 'creak', { volume: LEVEL.creak * step.creak, rate: 0.9 + 0.2 * Math.random(), echo: 0.3, delay: 0.04 })
        }
      }
      stride = player.stride

      if (full) {
        const turned = Math.abs(Math.atan2(Math.sin(player.yaw - yaw), Math.cos(player.yaw - yaw)))
        twist = Math.max(0, twist + turned - 0.9 * dt)
        if (twist > 0.7) {
          twist = 0
          play('cloth', { volume: 0.4, rate: 0.85, echo: 0.04 })
        }
        const done = weapon.reloadRemaining > 0 ? 1 - weapon.reloadRemaining / weapon.reloadTime : reload > 0 ? 1 : 0
        reloadCues(reload, done, dry).forEach(handleReload)
        reload = weapon.reloadRemaining > 0 ? done : 0
        zombies(dt, list)
      }
      yaw = player.yaw

      building(dt, list.reduce((n, z) => n + (z.alive ? 1 : 0), 0))
    },
    dispose() {
      off.abort()
      clearTimeout(pumping)
      wanted = false
      for (const m of mouths.values()) m.out.release?.()
      mouths.clear()
      bank.clear()
      pcm.clear()
      jobs.length = 0
      void ctx?.close().catch(() => {})
      ctx = undefined
      buses = undefined
      if (diagnostics && window.bodycamTrialAudio === diagnostics) delete window.bodycamTrialAudio
    },
  })
}
