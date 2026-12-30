// The gun sound graph: cached buffers, a bounded set of voices, two room
// reverbs cross-faded as the wearer walks between rooms, a long tail through
// the rest of the building, and the vest microphone's colour, gain slam and
// limiter. Plain options in, no registry and no three, so the trench game
// can drive the same engine.
//
//   voice ─┬─ report bus ───────────────┐
//          ├─ body bus (gain slam) ─────┤
//          ├─ room send ─ slot A / B ───┼─ mic EQ ─ level ─ limiter ─ soft clip ─ out
//          └─ far send ── far wing ─────┘
import { softClip } from '../../../../engine/mix.ts'
import { FAR_WING, hallImpulse } from '../../audioSynth.ts'
import type { Scheduled } from './events.ts'
import { GUNS, GUN_IDS, shotVariation, variantCount, type CasingKind, type GunId } from './profiles.ts'
import {
  CASINGS, HANDLING_KINDS, ROOMS, ROOM_KINDS, SURFACES, casingSound, gunReport, handlingSound, magazineDrop, roomImpulse,
  type RoomKind, type Surface,
} from './synth.ts'
import { PRIORITY, VoicePool, voiceLimit, type VoiceClass } from './voices.ts'

export interface GunAudioOptions {
  /** Phones keep fewer buffers and voices, shorter reverbs and no far wing. */
  phone: boolean
  /** The player's effects level with mute applied, 0..1, read every update. */
  level(): number
  /** Pick a variant. Tests and replays may pass a seeded one. */
  random?: () => number
}

/** Synthesis rate for the one-shot buffers; browsers resample on playback. */
const SR = 48000
/** Milliseconds of synthesis per slice while the bank warms up. */
const BUDGET = 5

const MIX = {
  report: 0.5, handling: 0.55, casing: 0.5,
  /** Report sends into the room and on through the building. */
  room: 0.42, far: 0.3,
  /** Handling and cases colour the room a little too. */
  bodyRoom: 0.12, casingRoom: 0.3,
  trim: 0.92,
  /** Seconds for the reverb hand-over between rooms. */
  fade: 0.35,
}

type Point = readonly [number, number, number]
interface Slot { input: GainNode; convolver: ConvolverNode; room: RoomKind | null; freeAt: number }

export type GunAudio = ReturnType<typeof createGunAudio>

export function createGunAudio(options: GunAudioOptions) {
  const { phone } = options
  const random = options.random ?? Math.random
  const pcm = new Map<string, Float32Array[]>()
  const bank = new Map<string, AudioBuffer[]>()
  const impulses = new Map<string, AudioBuffer>()
  const jobs: { name: string; run(): void }[] = []
  const pool = new VoicePool(voiceLimit(phone))
  const stops = new Map<number, () => void>()
  const irScale = phone ? 0.72 : 1
  let total = 0, done = 0
  let ctx: AudioContext | undefined
  let slots: [Slot, Slot] | undefined
  let current = 0
  let reportBus: GainNode | undefined, bodyBus: GainNode | undefined, roomIn: GainNode | undefined, farIn: GainNode | undefined
  let master: GainNode | undefined, micIn: AudioNode | undefined, analyser: AnalyserNode | undefined
  let level = -1
  let room: RoomKind = 'corridor'
  let pumping: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  const played: Record<string, number> = {}
  let peak = 0
  let probe: Float32Array<ArrayBuffer> | undefined

  // ---- Bank -----------------------------------------------------------------

  function define(name: string, count: number, make: (seed: number) => Float32Array) {
    const salt = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 11)
    for (let i = 0; i < count; i++) {
      total++
      jobs.push({
        name,
        run() {
          const data = make((salt + 7919 * i) >>> 0)
          if (ctx) bank.set(name, [...bank.get(name) ?? [], toBuffer(data)])
          else pcm.set(name, [...pcm.get(name) ?? [], data])
        },
      })
    }
  }

  function toBuffer(data: Float32Array) {
    const buffer = ctx!.createBuffer(1, data.length, SR)
    buffer.getChannelData(0).set(data)
    return buffer
  }

  /** Impulse responses must be at the context's own rate, so they are made
   * once the context exists: the current room first. */
  function defineRooms(first: RoomKind) {
    const order = [first, ...ROOM_KINDS.filter(r => r !== first)]
    const wings = phone ? [] : ['far']
    for (const name of [...order, ...wings]) {
      total++
      jobs.splice(name === first ? 0 : jobs.length, 0, {
        name: `room:${name}`,
        run() {
          if (!ctx) return
          const rate = ctx.sampleRate
          const [left, right] = name === 'far'
            ? hallImpulse(rate, 41, FAR_WING)
            : roomImpulse(rate, 101 + ROOM_KINDS.indexOf(name as RoomKind), ROOMS[name as RoomKind], irScale)
          const buffer = ctx.createBuffer(2, left.length, rate)
          buffer.getChannelData(0).set(left)
          buffer.getChannelData(1).set(right)
          impulses.set(name, buffer)
          if (name === 'far' && farIn) attachFar(buffer)
        },
      })
    }
  }

  /** Soonest needed first: the pistol can fire with the first tap. */
  function prepare() {
    const order: GunId[] = ['pistol', ...GUN_IDS.filter(g => g !== 'pistol')]
    for (const gun of order) {
      const sound = GUNS[gun]
      define(`report:${gun}`, variantCount(sound, phone), seed => gunReport(SR, sound.report, seed))
      if (sound.casing) define(`casing:${sound.casing.kind}:tile`, phone ? 2 : 3, seed => casingSound(SR, sound.casing!.kind, 'tile', seed))
    }
    for (const kind of HANDLING_KINDS) define(`handling:${kind}`, phone ? 1 : 2, seed => handlingSound(SR, kind, seed))
    for (const surface of SURFACES) {
      for (const kind of Object.keys(CASINGS) as CasingKind[]) {
        if (surface === 'tile' && (kind === 'brass9' || kind === 'brassRifle')) continue // made above
        define(`casing:${kind}:${surface}`, phone ? 2 : 3, seed => casingSound(SR, kind, surface, seed))
      }
      for (const rifle of [false, true]) define(`mag:${rifle ? 'rifle' : 'pistol'}:${surface}`, phone ? 1 : 2, seed => magazineDrop(SR, rifle, surface, seed))
    }
    warm()
  }

  function warm() {
    pumping = undefined
    const until = performance.now() + BUDGET
    while (jobs.length && performance.now() < until) {
      jobs.shift()!.run()
      done++
    }
    if (jobs.length && !disposed) pumping = setTimeout(warm, 0)
  }

  // ---- Graph ----------------------------------------------------------------

  function build(c: AudioContext) {
    const filter = (type: BiquadFilterType, frequency: number, q: number, gain = 0) =>
      new BiquadFilterNode(c, { type, frequency, Q: q, gain })
    const limiter = new DynamicsCompressorNode(c, { threshold: -4, knee: 3, ratio: 20, attack: 0.001, release: 0.16 })
    const clip = new WaveShaperNode(c, { curve: Float32Array.from({ length: 2049 }, (_, i) => softClip(i / 1024 - 1)), oversample: phone ? 'none' : '2x' })
    analyser = new AnalyserNode(c, { fftSize: 1024 })
    master = new GainNode(c, { gain: 0 })
    const mic = filter('highpass', 85, 0.6)
    micIn = mic
    mic.connect(filter('peaking', 2700, 0.8, 3)).connect(filter('lowpass', phone ? 8500 : 9500, 0.55)).connect(master)
    master.connect(limiter).connect(clip)
    clip.connect(c.destination)
    clip.connect(analyser)

    reportBus = new GainNode(c, { gain: 1 })
    bodyBus = new GainNode(c, { gain: 1 })
    reportBus.connect(mic)
    bodyBus.connect(mic)

    roomIn = new GainNode(c, { gain: 1 })
    const wet = new GainNode(c, { gain: 1 })
    wet.connect(mic)
    const slot = (): Slot => {
      const input = new GainNode(c, { gain: 0 })
      const convolver = new ConvolverNode(c, { disableNormalization: true })
      roomIn!.connect(input).connect(convolver).connect(wet)
      return { input, convolver, room: null, freeAt: 0 }
    }
    slots = [slot(), slot()]
    if (!phone) {
      farIn = new GainNode(c, { gain: 1 })
      const far = impulses.get('far')
      if (far) attachFar(far)
    }
  }

  let farAttached = false
  function attachFar(buffer: AudioBuffer) {
    if (!ctx || !farIn || farAttached) return
    farAttached = true
    const convolver = new ConvolverNode(ctx, { disableNormalization: true, buffer })
    const back = new GainNode(ctx, { gain: 0.8 })
    // A long way off through doors: the top is gone.
    farIn.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2400, Q: 0.5 })).connect(convolver).connect(back)
    back.connect(micIn!)
  }

  /** Move the reverb to `kind`: load it into the idle slot and cross-fade.
   * A slot whose last tail is still ringing is not reloaded under it. */
  function applyRoom() {
    if (!ctx || !slots) return
    const live = slots[current]
    if (live.room === room) return
    const buffer = impulses.get(room)
    if (!buffer) return
    const now = ctx.currentTime
    if (live.room === null) {
      live.convolver.buffer = buffer
      live.room = room
      live.input.gain.setValueAtTime(ROOMS[room].send, now)
      return
    }
    const next = slots[1 - current]
    if (next.room !== room) {
      if (now < next.freeAt) return
      next.convolver.buffer = buffer
      next.room = room
    }
    live.input.gain.setTargetAtTime(0, now, MIX.fade / 3)
    live.freeAt = now + MIX.fade + (live.convolver.buffer?.duration ?? 0)
    next.input.gain.setTargetAtTime(ROOMS[room].send, now, MIX.fade / 3)
    current = 1 - current
  }

  // ---- Voices -----------------------------------------------------------------

  interface PlayOptions { volume: number; rate?: number; delay?: number; room?: number; far?: number; at?: Point; bus: 'report' | 'body' }

  function play(name: string, cls: VoiceClass, o: PlayOptions): boolean {
    const list = bank.get(name)
    if (!ctx || !slots || ctx.state !== 'running' || !list?.length || level <= 0) return false
    const now = ctx.currentTime, start = now + Math.max(0, o.delay ?? 0)
    const buffer = list[Math.floor(random() * list.length) % list.length]
    const rate = o.rate ?? 1
    const claim = pool.claim(PRIORITY[cls], start, start + buffer.duration / rate + 0.05, now)
    if (!claim) return false
    if (claim.steal !== undefined) stops.get(claim.steal)?.()

    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate })
    const gain = new GainNode(ctx, { gain: o.volume })
    const nodes: AudioNode[] = [source, gain]
    let head: AudioNode = gain
    if (o.at) {
      const panner = new PannerNode(ctx, {
        panningModel: phone ? 'equalpower' : 'HRTF', distanceModel: 'inverse', refDistance: 1, rolloffFactor: 1,
        positionX: o.at[0], positionY: o.at[1], positionZ: o.at[2],
      })
      gain.connect(panner)
      nodes.push(panner)
      head = panner
    }
    source.connect(gain)
    head.connect(o.bus === 'report' ? reportBus! : bodyBus!)
    for (const [amount, to] of [[o.room ?? 0, roomIn], [o.far ?? 0, farIn]] as const) {
      if (amount <= 0 || !to) continue
      const send = new GainNode(ctx, { gain: amount })
      head.connect(send).connect(to)
      nodes.push(send)
    }
    const id = claim.id
    let ended = false
    const end = () => {
      if (ended) return
      ended = true
      stops.delete(id)
      pool.release(id)
      for (const node of nodes) node.disconnect()
    }
    stops.set(id, () => {
      if (!ctx || ended) return
      const t = ctx.currentTime
      gain.gain.setTargetAtTime(0, t, 0.006)
      try { source.stop(t + 0.03) } catch { end() }
    })
    source.onended = end
    source.start(start)
    played[name] = (played[name] ?? 0) + 1
    return true
  }

  // ---- Public -------------------------------------------------------------------

  function syncLevel() {
    const next = Math.max(0, Math.min(1, options.level()))
    if (master && ctx && next !== level) master.gain.setTargetAtTime(next * MIX.trim, ctx.currentTime, 0.04)
    level = next
    return level
  }

  return {
    prepare,

    /** Make or resume the context. Call from inside a tap or key press. */
    wake(): AudioContext | undefined {
      if (disposed) return undefined
      if (!ctx) {
        try {
          ctx = new AudioContext({ latencyHint: 'interactive' })
        } catch (error) {
          console.warn('Bodycam Trial gun audio unavailable', error)
          return undefined
        }
        for (const [name, list] of pcm) bank.set(name, list.map(toBuffer))
        pcm.clear()
        build(ctx)
        level = -1
        syncLevel()
        defineRooms(room)
        if (!pumping) warm()
      }
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
      return ctx
    },

    suspend() { void ctx?.suspend().catch(() => {}) },
    resume() { if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {}) },

    context: () => ctx,

    syncLevel,
    /** Are the cues for a gun's reload ready (so the old ones may be gated)? */
    canHandle(): boolean {
      return !!ctx && ctx.state === 'running' && level > 0 && jobs.every(j => !j.name.startsWith('handling:') && !j.name.startsWith('mag:'))
    },

    /** One shot. The vest mic's gain closes on it and swells back. */
    report(gun: GunId): boolean {
      if (!slots?.[current].room) return false
      const sound = GUNS[gun]
      const { rate, gain } = shotVariation(sound, random(), random())
      const indoor = room !== 'outdoor'
      const ok = play(`report:${gun}`, 'report', {
        bus: 'report', volume: MIX.report * gain, rate,
        room: MIX.room * sound.tail, far: indoor ? MIX.far * sound.far : 0,
      })
      if (ok && ctx && bodyBus) {
        const t = ctx.currentTime
        bodyBus.gain.cancelScheduledValues(t)
        bodyBus.gain.setTargetAtTime(1 - 0.55 * sound.slam, t, 0.004)
        bodyBus.gain.setTargetAtTime(1, t + 0.09, 0.28)
      }
      return ok
    },

    /** A scheduled handling cue, `delay` seconds from now. Floor sounds take
     * the surface and a world position. */
    cue(s: Scheduled, delay: number, surface: Surface, at?: Point): boolean {
      const { cue } = s
      const vary = 0.94 + 0.12 * random()
      if (cue.type === 'handling') {
        return play(`handling:${cue.kind}`, 'handling', {
          bus: 'body', volume: MIX.handling * cue.volume * vary, rate: 0.97 + 0.06 * random(), delay, room: MIX.bodyRoom,
        })
      }
      if (cue.type === 'magazine') {
        return play(`mag:${cue.rifle ? 'rifle' : 'pistol'}:${surface}`, 'casing', {
          bus: 'body', volume: MIX.casing * cue.volume * vary, delay, room: MIX.casingRoom, at,
        })
      }
      let any = false
      for (let n = 0; n < cue.count; n++) {
        // A handful of cases land a few hundredths apart, not as one.
        const spread = n ? 0.02 + 0.05 * random() * n : 0
        const p = at && n ? ([at[0] + 0.12 * (random() - 0.5), at[1], at[2] + 0.12 * (random() - 0.5)] as const) : at
        any = play(`casing:${cue.kind}:${surface}`, 'casing', {
          bus: 'body', volume: MIX.casing * cue.volume * vary * (n ? 0.8 : 1), rate: 0.96 + 0.08 * random(),
          delay: delay + spread, room: MIX.casingRoom, at: p,
        }) || any
      }
      return any
    },

    setRoom(kind: RoomKind) {
      room = kind
      applyRoom()
    },
    room: () => room,

    /** The ear, for cases and magazines on the floor. */
    listener(at: Point, forward: Point, up: Point) {
      if (!ctx) return
      const l = ctx.listener
      if (l.positionX) {
        l.positionX.value = at[0]; l.positionY.value = at[1]; l.positionZ.value = at[2]
        l.forwardX.value = forward[0]; l.forwardY.value = forward[1]; l.forwardZ.value = forward[2]
        l.upX.value = up[0]; l.upY.value = up[1]; l.upZ.value = up[2]
      } else {
        l.setPosition(...at)
        l.setOrientation(...forward, ...up)
      }
    },

    /** Follow the player's sliders and finish a deferred room change. */
    update() {
      syncLevel()
      if (ctx) pool.reap(ctx.currentTime)
      applyRoom()
      if (analyser) {
        probe ??= new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(probe)
        for (let i = 0; i < probe.length; i++) peak = Math.max(peak, Math.abs(probe[i]))
      }
    },

    stats() {
      return {
        state: ctx?.state ?? 'asleep',
        voices: pool.size,
        limit: pool.limit,
        ready: total ? done / total : 0,
        room,
        played: { ...played },
      }
    },
    /** Loudest output sample since last asked (0..1). */
    takePeak() {
      const p = peak
      peak = 0
      return p
    },

    dispose() {
      disposed = true
      clearTimeout(pumping)
      for (const stop of [...stops.values()]) stop()
      stops.clear()
      pool.clear()
      jobs.length = 0
      bank.clear()
      pcm.clear()
      impulses.clear()
      void ctx?.close().catch(() => {})
      ctx = undefined
      slots = undefined
    },
  }
}
