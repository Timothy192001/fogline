import * as THREE from 'three'
import { listenForRise, riseSound } from '../riseFoley.ts'
import type { MixVolumes } from '../../../engine/mix.ts'
import { STRIKES, strikeSound, surfaceStrike } from '../surfaceFoley.ts'
import { LOOPS, SFX } from '../../../engine/sfx.ts'
import { CLOSE_MIC, closeVoice } from '../closeMic.ts'
import type { PartnerStep } from '../partnerSteps.ts'
import {
  BREATH_LENGTH, bootStep, drip, footfalls, gasp, hearZombie, makeThroat, pistolBurst, rayNear, reloadCues, rustle,
  type ReloadCue, type Throat, type ThroatCue, type Vec,
  bodyLanding,
} from '../foley.ts'
import type { Gasp } from '../breath.ts'
import { makeMic } from '../foleyMic.ts'
import { BRASS } from '../discharge.ts'

// Structural subset of the trial registry, so this file builds without it.
interface FoleyState {
  player: { position: THREE.Vector3; yaw: number; speed: number; stride: number }
  weapon: { ammo: number; reloadTime: number; reloadRemaining: number }
  zombies: { root: THREE.Object3D; alive: boolean }[]
}

interface FoleyHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  settings: MixVolumes & { quality: string }
  state: FoleyState
  register(hooks: {
    order: number
    onInit(): void
    onShot(state: FoleyState): void
    onReload(state: FoleyState): void
    onUpdate(dt: number, state: FoleyState): void
    dispose(): void
  }): void
}

/** Recordings already in public/audio (CREDITS.md), soonest needed first. */
const RECORDINGS: Record<string, number> = {
  pistol: 3, shell: 3, clip: 2, flesh: 5, screech: 7, zattack: 6, zpain: 6, zdie: 5,
  bodyfall: 4, drag: 3, groan: 9, gurgle: 6, wind: 1,
}

/** What each zombie cue plays, how loud, and how fast. */
const THROAT: Record<ThroatCue, [sound: string, volume: number, rate: number]> = {
  idle: ['gurgle', 0.45, 0.85], groan: ['groan', 0.8, 0.92], screech: ['screech', 1, 1], attack: ['zattack', 1, 0.95],
  pain: ['zpain', 0.9, 0.95], die: ['zdie', 0.9, 0.92], drag: ['drag', 0.5, 1.05], step: ['boot', 0.4, 0.82],
  run: ['boot', 0.75, 0.95], fall: ['bodyfall', 1, 0.95],
}

/** Bones at the ends of each part a bullet can strike, as the zombies' own. */
const BODY: [from: string, to: string, radius: number, part: 'head' | 'body'][] = [
  ['neck_01', 'Head', 0.13, 'head'], ['pelvis', 'spine_03', 0.165, 'body'],
  ...['l', 'r'].flatMap((s): [string, string, number, 'body'][] => [
    [`upperarm_${s}`, `lowerarm_${s}`, 0.06, 'body'], [`lowerarm_${s}`, `hand_${s}`, 0.055, 'body'],
    [`thigh_${s}`, `calf_${s}`, 0.095, 'body'], [`calf_${s}`, `foot_${s}`, 0.07, 'body'],
  ]),
]

const MAX_SOUNDS = 28
const SHOT = 3.2
const DRAUGHT = 0.07
/** Turning this far (radians) drags the harness across the microphone. */
const TWIST = 0.7

type Group = 'effects' | 'ambience'
interface Out { dry: AudioNode; wet: AudioNode; panner?: PannerNode }
interface Playing { stop(): void }
/** A voice on its way to the microphone, and how close it is. */
interface Voice { out: Out; hear(distance: number): void; dispose(): void }
interface Mouth { mind: Throat; out: Out; voice: Voice; cry?: Playing; bones: Map<string, THREE.Object3D> }

const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3()
const vary = (n: number) => 1 - n + 2 * n * Math.random()

export function registerBodycamModule(api: FoleyHost): void {
  const { camera, state, settings } = api
  const off = new AbortController()
  const bank = new Map<string, AudioBuffer[]>()
  const mouths = new Map<FoleyState['zombies'][number], Mouth>()
  let ctx: AudioContext | undefined
  let mic: ReturnType<typeof makeMic>
  let awake = false, sounding = 0
  let stride = 0, yaw = 0, twist = 0
  let reload = 0, dry = false
  let drop = 3

  /** Sounds only leave the page after a tap or key, and not from a hidden tab.
   * Resuming takes a moment, so a first shot is queued rather than lost. */
  function wake() {
    if (!ctx || document.hidden) return
    awake = true
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  function define(name: string, count: number, make: (sr: number, seed: number) => Float32Array) {
    bank.set(name, Array.from({ length: count }, (_, i) => {
      const data = make(ctx!.sampleRate, 31 + 17 * i)
      const buffer = ctx!.createBuffer(1, data.length, ctx!.sampleRate)
      buffer.getChannelData(0).set(data)
      return buffer
    }))
  }

  async function load(name: string, count: number) {
    const got = await Promise.allSettled(Array.from({ length: count }, async (_, i) => {
      const reply = await fetch(`${import.meta.env.BASE_URL}audio/${name}_${i + 1}.mp3`, { signal: off.signal })
      if (!reply.ok) throw new Error(`${reply.status} ${name}_${i + 1}`)
      return ctx!.decodeAudioData(await reply.arrayBuffer())
    }))
    if (off.signal.aborted) return
    const buffers = got.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
    if (buffers.length) bank.set(name, buffers)
    if (buffers.length < count) console.warn('Bodycam Trial sound did not load', name, `${buffers.length}/${count}`)
    if (name === 'wind' && buffers.length) draught()
  }

  /** A point in the hall. The further off it is, the more of it is echo. */
  function place(at?: THREE.Vector3, group: Group = 'effects'): Out & { panner: PannerNode } {
    const panner = new PannerNode(ctx!, {
      panningModel: settings.quality === 'low' ? 'equalpower' : 'HRTF', distanceModel: 'inverse',
      refDistance: CLOSE_MIC.field, rolloffFactor: 1.15,
    })
    // The echo fills the hall, so it falls away far more slowly than the sound itself.
    const wet = new GainNode(ctx!, { gain: 0.3 })
    panner.connect(mic[group].dry)
    wet.connect(mic[group].wet)
    if (at) move(panner, at)
    return { dry: panner, wet, panner }
  }

  function move(panner: PannerNode, at: THREE.Vector3) {
    panner.positionX.value = at.x
    panner.positionY.value = at.y
    panner.positionZ.value = at.z
  }

  /** Swells and booms as the mouth comes up to the lens.
   * Only the voice: the feet under it are no nearer than they ever were. */
  function speak(into: Out): Voice {
    const boom = new BiquadFilterNode(ctx!, { type: 'lowshelf', frequency: CLOSE_MIC.boomBelow, gain: 0 })
    const near = new GainNode(ctx!), direct = new GainNode(ctx!, { gain: 0 })
    boom.connect(near).connect(into.dry)
    near.connect(direct).connect(mic.capsule)
    let heard = 1
    return {
      out: { dry: boom, wet: into.wet },
      hear(distance) {
        const voice = closeVoice(distance), t = ctx!.currentTime
        // A sleeping clock would pile every frame's change onto one moment.
        if (!awake || voice.gain === heard) return
        heard = voice.gain
        for (const [param, to] of [[near.gain, voice.gain], [boom.gain, voice.boom], [direct.gain, voice.direct]] as const) {
          param.setTargetAtTime(to, t, 0.025)
        }
      },
      dispose() { for (const node of [boom, near, direct]) node.disconnect() },
    }
  }

  /** `echo` is how much goes down the hall. Sounds on the body have no place. */
  function play(name: string, o: { volume?: number; rate?: number; echo?: number; delay?: number; out?: Out } = {}): Playing | undefined {
    const list = bank.get(name)
    if (!ctx || !awake || !list || sounding >= MAX_SOUNDS) return
    const { volume = 1, rate = 1, echo = 0.25, delay = 0, out = mic.effects } = o
    const source = new AudioBufferSourceNode(ctx, { buffer: list[Math.floor(Math.random() * list.length)], playbackRate: rate * vary(0.04) })
    const gain = new GainNode(ctx, { gain: volume * vary(0.08) })
    const send = new GainNode(ctx, { gain: echo })
    source.connect(gain)
    gain.connect(out.dry)
    gain.connect(send).connect(out.wet)
    const start = ctx.currentTime + delay
    let attack: GainNode | undefined
    if (out === mic.pistol) {
      camera.getWorldPosition(v)
      w.setFromMatrixColumn(camera.matrixWorld, 0)
      attack = mic.reflect(gain, start, v, w, api.scene.children.some(o => o.name === 'Asylum corridor'))
    }
    sounding++
    source.onended = () => {
      sounding--
      gain.disconnect()
      send.disconnect()
      attack?.disconnect()
    }
    source.start(start)
    return {
      stop() {
        const t = ctx!.currentTime
        gain.gain.setTargetAtTime(0, t, 0.018)
        source.stop(t + 0.12)
      },
    }
  }

  /** One-off sound at a point, whose place in the hall is dropped with it. */
  function playAt(at: THREE.Vector3, name: string, o: Parameters<typeof play>[1] = {}, group: Group = 'effects') {
    if (!ctx || !awake || !bank.has(name) || sounding >= MAX_SOUNDS) return
    const out = place(at, group)
    play(name, { ...o, out })
    setTimeout(() => {
      out.panner.disconnect()
      out.wet.disconnect()
    }, 4000)
  }

  // A lighter heel than the wearer's. Leave the sound on the tile as the
  // partner moves on, so a passing step stays on the correct side.
  function partnerStep(event: Event) {
    const { at, speed } = (event as CustomEvent<PartnerStep>).detail
    const pace = Math.min(1, speed / 4.15)
    playAt(at, 'boot', { volume: 0.32 + 0.43 * pace, rate: 1.1, echo: 0.55 })
  }

  /** Cold air moving through the wing, under everything else. */
  function draught() {
    const [start, end] = LOOPS.wind_1
    const source = new AudioBufferSourceNode(ctx!, { buffer: bank.get('wind')![0], loop: true, loopStart: start, loopEnd: end, playbackRate: 0.62 })
    const dull = new BiquadFilterNode(ctx!, { type: 'lowpass', frequency: 520 })
    const gain = new GainNode(ctx!, { gain: 0 })
    gain.gain.setTargetAtTime(DRAUGHT, ctx!.currentTime, 1.5)
    source.connect(dull).connect(gain).connect(mic.ambience.dry)
    source.start(0, start)
  }

  function handle(cue: ReloadCue) {
    const { position } = state.player
    if (cue === 'reach') play('rustle', { volume: 0.5, echo: 0.05 })
    else if (cue === 'release') play('mag_out', { volume: 0.5 })
    else if (cue === 'clatter') playAt(v.set(position.x, position.y + 0.02, position.z), 'clip', { volume: 0.7, rate: 0.8, echo: 0.8 })
    else if (cue === 'seat') play('mag_in', { volume: 0.7, rate: 0.85 })
    else {
      play('slide_back', { volume: 0.4, rate: 0.9 })
      play('slide_fwd', { volume: 0.75, rate: 0.85, delay: 0.035 })
    }
  }

  function mouth(entry: FoleyState['zombies'][number]) {
    let found = mouths.get(entry)
    if (!found) {
      const bones = new Map<string, THREE.Object3D>()
      entry.root.traverse(o => { if ((o as THREE.Bone).isBone) bones.set(o.name, o) })
      const out = place()
      found = { mind: makeThroat(), out, voice: speak(out), bones }
      mouths.set(entry, found)
    }
    return found
  }

  /** Nearest living body part under the centre of the lens. */
  function struck() {
    camera.updateWorldMatrix(true, false)
    const from = camera.getWorldPosition(v).toArray() as unknown as Vec
    const way = camera.getWorldDirection(v).toArray() as unknown as Vec
    let best: { mouth: Mouth; part: 'head' | 'body'; distance: number } | undefined
    for (const m of mouths.values()) {
      if (!m.mind.alive) continue // still true for one this shot has just killed
      for (const [a, b, radius, part] of BODY) {
        const start = m.bones.get(a), end = m.bones.get(b)
        if (!start || !end) continue
        start.getWorldPosition(v)
        end.getWorldPosition(w)
        if (part === 'head') w.addScaledVector(up.subVectors(w, v).normalize(), 0.09)
        const distance = rayNear(from, way, v.toArray(), w.toArray(), radius)
        if (distance !== null && (!best || distance < best.distance)) best = { mouth: m, part, distance }
      }
    }
    return best
  }

  // Trace only a missed shot, using the same pre-recoil aim as struck().
  // Only the active corridor can answer, never a hand, actor or light cone.
  function hitHall(firedAt: number) {
    if (!ctx || !awake || sounding >= MAX_SOUNDS) return
    const hall = api.scene.children.find(o => o.visible && o.name === 'Asylum corridor')
      ?? api.scene.children.find(o => o.visible && o.name === 'Trial corridor')
    if (!hall) return
    const ray = new THREE.Raycaster(camera.getWorldPosition(v), camera.getWorldDirection(w))
    const hit = ray.intersectObjects(hall.children, false)[0]
    if (!hit) return
    const { sound, volume, delay } = surfaceStrike(hit.object.name, hit.distance)
    playAt(hit.point, sound, { delay: Math.max(0, firedAt + delay - ctx.currentTime), volume, echo: 0.65 })
  }

  function listen() {
    const l = ctx!.listener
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

  /** Barely there at rest, close and ragged after a run. */
  function pant(event: Event) {
    const { way, effort, seconds } = (event as CustomEvent<Gasp>).detail
    play(`breath_${way}`, {
      volume: (0.07 + 0.5 * effort) * (way === 'in' ? 0.75 : 1), echo: 0.04 + 0.1 * effort,
      rate: Math.min(1.35, Math.max(0.65, BREATH_LENGTH / seconds)),
    })
  }

  api.register({
    order: 30, // after the camera has settled and the zombies have moved
    onInit() {
      const { signal } = off
      ctx = new AudioContext({ latencyHint: 'interactive' })
      mic = makeMic(ctx, settings)
      // The wearer hits the tiles with the microphone still clipped on.
      window.addEventListener('bodycam:grounded', () => {
        play('bodyfall', { volume: 1.2, rate: 0.85, echo: 0.3 })
        play('rustle', { volume: 1, rate: 0.75, echo: 0.03 })
      }, { signal })
      // load() replaces this bank only when at least one MP3 decodes.
      define('pistol', 2, pistolBurst)
      for (const material of Object.keys(STRIKES) as (keyof typeof STRIKES)[]) {
        define(material, 3, (sr, seed) => strikeSound(sr, seed, material))
      }
      listenForRise(signal, playAt)
      for (const sound of ['palmBrace', 'bootPlant'] as const) define(sound, 2, (sr, seed) => riseSound(sr, seed, sound))
      define('boot', 8, bootStep)
      define('rustle', 5, rustle)
      define('drip', 4, drip)
      for (const way of ['in', 'out'] as const) define(`breath_${way}`, 4, (sr, seed) => gasp(sr, seed, way))
      for (const name of ['mag_out', 'mag_in', 'slide_back', 'slide_fwd']) bank.set(name, SFX[name](ctx))
      for (const [name, count] of Object.entries(RECORDINGS)) {
        load(name, count).catch(error => { if (!signal.aborted) console.warn('Bodycam Trial sound failed', name, error) })
      }
      // A forearm across the vest that the microphone is clipped to.
      window.addEventListener('bodycam:struck', () => {
        play('bodyfall', { volume: 0.75, rate: 1.4, echo: 0.1 })
        play('rustle', { volume: 0.9, rate: 0.8, echo: 0.03 })
      }, { signal })
      for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
        window.addEventListener(type, wake, { signal, capture: true, passive: true })
      }
      window.addEventListener('bodycam:breath', pant, { signal })
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) return wake()
        awake = false
        void ctx?.suspend().catch(() => {})
      }, { signal })
      window.addEventListener('bodycam:partner-step', partnerStep, { signal })
      stride = state.player.stride
      yaw = state.player.yaw
    },
    onShot() {
      const firedAt = ctx!.currentTime
      play('pistol', { volume: SHOT, echo: 0.6, out: mic.pistol })
      // The case leaves to the right and rings on the tiles a moment later.
      camera.getWorldDirection(w)
      const { x, y, z } = state.player.position
      playAt(v.set(x - w.z * 0.9, y + 0.02, z + w.x * 0.9), 'shell', { volume: 0.55, rate: 1.1, echo: 0.7, delay: THREE.MathUtils.lerp(...BRASS.lands, Math.random()) })
      const hit = struck()
      if (!hit) return hitHall(firedAt)
      hit.mouth.mind.hit = hit.part
      play('flesh', { volume: hit.part === 'head' ? 1.1 : 0.8, rate: hit.part === 'head' ? 1.1 : 0.9, delay: 0.03, out: hit.mouth.out })
    },
    onReload({ weapon }) {
      dry = weapon.ammo === 0
      reload = 0
    },
    onUpdate(dt, { player, weapon, zombies }) {
      if (!ctx) return
      listen()

      const pace = Math.min(1, player.speed / 3.6)
      for (const foot of footfalls(stride, player.stride)) {
        play('boot', { volume: 0.34 + 0.5 * pace, rate: foot ? 1 : 0.94, echo: 0.35 })
        play('rustle', { volume: 0.12 + 0.3 * pace, echo: 0.03, delay: 0.03 })
      }
      stride = player.stride

      // Quick turns count, a slow pan never adds up to one.
      const turned = Math.abs(Math.atan2(Math.sin(player.yaw - yaw), Math.cos(player.yaw - yaw)))
      yaw = player.yaw
      twist = Math.max(0, twist + turned - 0.9 * dt)
      if (twist > TWIST) {
        twist = 0
        play('rustle', { volume: 0.4, rate: 0.85, echo: 0.04 })
      }

      const done = weapon.reloadRemaining > 0 ? 1 - weapon.reloadRemaining / weapon.reloadTime : reload > 0 ? 1 : 0
      reloadCues(reload, done, dry).forEach(handle)
      reload = weapon.reloadRemaining > 0 ? done : 0

      for (const entry of zombies) {
        const m = mouth(entry), { root } = entry
        const at = root.position
        const cues = hearZombie(m.mind, { x: at.x, z: at.z, alive: entry.alive }, at.distanceTo(player.position), dt, Math.random)
        if (m.out.panner) move(m.out.panner, v.set(at.x, at.y + (entry.alive ? 1.45 : 0.3), at.z))
        const head = m.bones.get('Head')
        m.voice.hear(head ? head.getWorldPosition(v).distanceTo(camera.getWorldPosition(w)) : Infinity)
        for (const cue of cues) {
          const [name, volume, rate] = THROAT[cue]
          const vocal = !['drag', 'step', 'run', 'fall'].includes(cue)
          // One throat: a new cry cuts off the last, and a head shot ends it mid-cry.
          if (vocal || (cue === 'fall' && !cues.includes('die'))) m.cry?.stop()
          if (cue === 'fall') continue // cut the cry now, wait for the body to land
          const sound = play(name, { volume, rate, echo: vocal ? 0.8 : 0.5, out: vocal ? m.voice.out : m.out })
          if (vocal) m.cry = sound
        }
        if (m.mind.fallAge !== undefined) {
          const hip = m.bones.get('pelvis')?.getWorldPosition(v)
          const chest = m.bones.get('spine_03')?.getWorldPosition(w)
          const hit = bodyLanding(m.mind, dt, at, hip, chest)
          if (hit) {
            const [name, volume, rate] = THROAT.fall
            playAt(v.set(hit.x, hit.y, hit.z), name, { volume, rate, echo: 0.5 })
          }
        }
      }
      for (const [entry, m] of mouths) {
        if (zombies.includes(entry)) continue
        m.cry?.stop()
        m.voice.dispose()
        m.out.dry.disconnect()
        m.out.wet.disconnect()
        mouths.delete(entry)
      }

      drop -= dt
      if (drop <= 0) {
        drop = 3.5 + 8 * Math.random()
        const { x, y, z } = player.position
        playAt(v.set(x + 3 * (Math.random() - 0.5), y, z + (3 + 5 * Math.random()) * (Math.random() < 0.5 ? -1 : 1)),
          'drip', { volume: 0.5, echo: 1.2 }, 'ambience')
      }
    },
    dispose() {
      off.abort()
      awake = false
      mouths.clear()
      bank.clear()
      void ctx?.close().catch(() => {})
      ctx = undefined
    },
  })
}
