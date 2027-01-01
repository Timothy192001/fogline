import type { ZombieStep } from '../zombieSteps.ts'
import { SHOT_HIT, shotLatch, type ShotHit } from '../shotHit.ts'
import * as THREE from 'three'
import { listenForRise, riseSound } from '../riseFoley.ts'
import type { MixVolumes } from '../../../engine/mix.ts'
import { STRIKES, strikeSound, surfaceStrike } from '../surfaceFoley.ts'
import { LOOPS, SFX } from '../../../engine/sfx.ts'
import type { PartnerStep } from '../partnerSteps.ts'
import { COVER_SHOT, type CoverShot } from '../coverFire.ts'
import {
  BREATH_LENGTH, bootStep, drip, footfalls, gasp, hearZombie, makeThroat, pistolBurst, recordHit, reloadCues, rustle,
  type ReloadCue, type Throat, type ThroatCue,
  bodyLanding,
} from '../foley.ts'
import type { Gasp } from '../breath.ts'
import { makeMic } from '../foleyMic.ts'
import { BRASS } from '../discharge.ts'
import { upright } from '../zombieEntry.ts'

// Structural subset of the trial registry, so this file builds without it.
interface FoleyState {
  player: { position: THREE.Vector3; yaw: number; speed: number; stride: number }
  weapon: { ammo: number; reloadTime: number; reloadRemaining: number }
  zombies: { root: THREE.Object3D; alive: boolean; hidden?: boolean }[]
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
  drop: ['bodyfall', 0.8, 1.08],
}

const MAX_SOUNDS = 28
const SHOT = 3.2
/** The partner's pistol, before distance takes its share. */
const COVER = 2.6
const DRAUGHT = 0.07
/** Turning this far (radians) drags the harness across the microphone. */
const TWIST = 0.7

type Group = 'effects' | 'ambience'
interface Out { dry: AudioNode; wet: AudioNode; panner?: PannerNode }
interface Playing { stop(): void }
interface Mouth { mind: Throat; out: Out; cry?: Playing; bones: Map<string, THREE.Object3D> }
type Entry = FoleyState['zombies'][number]

const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3()
const vary = (n: number) => 1 - n + 2 * n * Math.random()

export function registerBodycamModule(api: FoleyHost): void {
  const { camera, state, settings } = api
  const off = new AbortController()
  const bank = new Map<string, AudioBuffer[]>()
  const mouths = new Map<FoleyState['zombies'][number], Mouth>()
  /** The zombies module's verdict on this trigger pull, heard just before onShot. */
  const struck = shotLatch<ShotHit<Entry, THREE.Vector3>>()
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
      refDistance: 1.3, rolloffFactor: 1.15,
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
      // The bones place each boot and the body landing.
      const bones = new Map<string, THREE.Object3D>()
      entry.root.traverse(o => { if ((o as THREE.Bone).isBone) bones.set(o.name, o) })
      found = { mind: makeThroat(), out: place(), bones }
      mouths.set(entry, found)
    }
    return found
  }

  // A rig publishes null between contacts. Keep distance-based cues
  // for unrigged actors and for bodies dragging themselves along the floor.
  function playFootfall(m: Mouth, root: THREE.Object3D, dt: number) {
    const step: ZombieStep | null | undefined = root.userData.bodycamStep
    if (step === undefined || root.userData.bodycamZombie?.down ||
      !m.bones.has('foot_l') || !m.bones.has('foot_r')) return false
    if (step && m.mind.alive && dt > 0) {
      const [name, volume, rate] = THROAT[step.cue]
      m.bones.get(step.foot)!.getWorldPosition(v)
      v.y = root.position.y + 0.02
      playAt(v, name, { volume, rate, echo: 0.5 })
    }
    return true
  }

  // Trace only a missed shot, using the same pre-recoil aim the zombies used.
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

  /** A round in a body, as the zombies module judged it. A head shot ends
   * the cry; anything else draws one. */
  function impact(hit: ShotHit<Entry, THREE.Vector3>) {
    const head = hit.part === 'head'
    recordHit(mouth(hit.zombie).mind, hit.zombie.root.position, head)
    // The body can flinch or collapse during the impact's short delay.
    // Leave the sound at the contact instead of moving it with the voice.
    playAt(hit.point, 'flesh', { volume: head ? 1.1 : 0.8, rate: head ? 1.1 : 0.9, delay: 0.03 })
  }

  /** The player's rounds wait for onShot. The partner's have none, so they land now. */
  function heard(event: Event) {
    const hit = (event as CustomEvent<ShotHit<Entry, THREE.Vector3>>).detail
    if (hit.cover) impact(hit)
    else struck.hear(hit)
  }

  /** The partner's pistol, from where they stand, and its case on the tiles. */
  function covered(e: Event) {
    const { from, way } = (e as CustomEvent<CoverShot>).detail
    playAt(v.fromArray(from), 'pistol', { volume: COVER, rate: 0.95, echo: 1.6 })
    playAt(v.set(from[0] - way[2] * 0.8, state.player.position.y + 0.02, from[2] + way[0] * 0.8), 'shell',
      { volume: 0.5, rate: 1.1, echo: 0.7, delay: 0.4 + 0.16 * Math.random() })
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
      window.addEventListener(SHOT_HIT, heard, { signal })
      window.addEventListener(COVER_SHOT, covered, { signal })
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
      // What the zombies' hit test found for this trigger pull, if anything.
      const hit = struck.take()
      play('pistol', { volume: SHOT, echo: 0.6, out: mic.pistol })
      // The case leaves to the right and rings on the tiles a moment later.
      camera.getWorldDirection(w)
      const { x, y, z } = state.player.position
      playAt(v.set(x - w.z * 0.9, y + 0.02, z + w.x * 0.9), 'shell', { volume: 0.55, rate: 1.1, echo: 0.7, delay: THREE.MathUtils.lerp(...BRASS.lands, Math.random()) })
      if (hit) impact(hit)
      else hitHall(firedAt)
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
        const m = mouth(entry), { root } = entry, down = !!root.userData.bodycamZombie?.down
        const at = root.position
        // One still behind a wall on its way in is heard dragging its feet.
        // One with its legs shot out is heard from the tiles.
        const standing = upright(entry)
        const cues = hearZombie(m.mind, { x: at.x, z: at.z, alive: standing, down }, at.distanceTo(player.position), dt, Math.random)
        if (m.out.panner) move(m.out.panner, v.set(at.x, at.y + (standing && !down ? 1.45 : 0.3), at.z))
        // Each boot lands on the tiles with the clip, where that foot is.
        const tracked = playFootfall(m, root, dt)
        for (const cue of cues) {
          if (tracked && (cue === 'step' || cue === 'drag' || cue === 'run')) continue
          const [name, volume, rate] = THROAT[cue]
          const vocal = !['drag', 'step', 'run', 'fall', 'drop'].includes(cue)
          // One throat: a new cry cuts off the last, and a head shot ends it mid-cry.
          if (vocal || (cue === 'fall' && !cues.includes('die'))) m.cry?.stop()
          if (cue === 'fall') continue // cut the cry now, wait for the body to land
          // Its chest meets the tiles most of the way through the collapse.
          const sound = play(name, { volume, rate, echo: vocal ? 0.8 : 0.5, delay: cue === 'drop' ? 0.42 : 0, out: m.out })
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
