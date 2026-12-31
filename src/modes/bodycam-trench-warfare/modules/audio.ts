// Sound, through the WW1 trench game's own mixer (src/engine/audio.ts) and
// sounds (src/engine/sfx.ts: CC0 recordings in public/audio with code-made
// stand-ins), heard through the chest camera's own microphone (micChain.ts):
// small, muffled, crunching on the rifle and pumping as its gain clamps.
//
// The wearer's war: the rifle's report slapping off the trench walls, the bolt
// and the chargers, boots on wet duckboards, sucking in the mud or splashing
// through a pool, kit knocking, cases landing, rounds striking earth, the wire
// snagging, the squad shouting and firing, the whistle going over the top and
// the shells bursting among the men. And all round it (modules/battle.ts):
// shells whistling in and bursting out in the open with earth pattering down
// after, a machine gun's rounds cracking overhead and punching the sandbags,
// officers' whistles and men shouting down the line, the Very lights going
// up, the far guns' drumfire swelling in a barrage. The weather: drizzle
// hissing on the mud and ticking on the helmet, drips into the pools, wind
// buffeting the mic. And the breathing, which quickens with a run and with
// every close one.
import * as THREE from 'three'
import { Audio } from '../../../engine/audio.ts'
import { onSettings } from '../../../engine/settings.ts'
import { LOOPS, RECORDED, SFX } from '../../../engine/sfx.ts'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { GUNS } from '../../../game/rules/guns.ts'
import { BLAST_EVENT } from '../ordnance.ts'
import { WEAPON } from '../../../shared/arsenal/handling.ts'
import { breathe, startBreath, startle } from '../../bodycam-trial/breath.ts'
import { localX, type Action } from '../assault.ts'
import { DUCKBOARDS, inside } from '../layout.ts'
import { BATTLE_EVENT, WHISTLE_FLIGHTS, type BattleEvent } from '../battle.ts'
import { concussion, footing, poolsFromQuads, rainfall, wind, type Pool } from '../atmosphere.ts'
import {
  boardStep, breathSound, bulletCrack, bulletWhizz, drip, drumfire, earthFall, flareShot, helmetRain, kit, micWind,
  mudStep, sandbagHit, shellBlast, shellWhistle, splashStep, tinnitus,
} from '../battleSynth.ts'
import { createMic, type Mic } from '../micChain.ts'
import { ACTION_EVENT, IMPACT_EVENT } from './rifle.ts'
import { SHELL_REPORT_EVENT, type Shellfire } from './trench.ts'
import { SOUND_EVENT, type SoundRequest } from '../mission.ts'

/** The trench game's sounds this mode uses (recordings where it has them):
 * the period arsenal's reports and actions, then the trench and the field. */
const ENGINE = ['rifle', 'mg', 'pistol', 'shotgun', 'pump_back', 'pump_fwd', 'shell_in', 'revolver_open', 'revolver_close',
  'rifle_far', 'mg_far', 'boom', 'bolt_up', 'bolt_back', 'bolt_fwd', 'bolt_down', 'clip', 'dry',
  'shell', 'step', 'step_wood', 'thud', 'thud_wood', 'wind', 'rain', 'ricochet', 'shout', 'wire', 'whistle',
  'whistle_short', 'flesh',
  // The day's script: rounds of their barrage coming in.
  'whoosh'] as const
/** Recordings with no code-made sound in sfx.ts: this mode makes their stand-ins. */
const RECORDED_ONLY = ['flare_up'] as const

const SPEED_OF_SOUND = 343
/** A footfall every half stride (the chest camera's stride). */
const FOOTFALL = WEAPON.strideLength / 2

const BEAT_SOUND: Record<string, [name: string, volume: number, rate?: number]> = {
  bolt_up: ['bolt_up', 0.7], bolt_back: ['bolt_back', 0.75], bolt_fwd: ['bolt_fwd', 0.75], bolt_down: ['bolt_down', 0.7],
  draw: ['clip', 0.4, 0.65], pin: ['revolver_open', 0.75, 1.3],
  revolver_open: ['revolver_open', 0.8], loader: ['clip', 0.6, 1.25], revolver_close: ['revolver_close', 0.8],
  pump_back: ['pump_back', 0.87], pump_fwd: ['pump_fwd', 0.87], shell_in: ['shell_in', 0.78],
  pan_off: ['bolt_back', 0.85, 0.7], pan_on: ['clip', 0.95, 0.6],
  clip: ['clip', 0.8], strip: ['clip', 0.55, 0.82],
}

type Synth = (sr: number, seed: number) => Float32Array
/** Code-made sounds: name → [maker, variants, sample rate]. Low sounds are made
 * at a lower rate, which spares a phone the work at the first tap. */
const MADE: Record<string, [Synth, number, number]> = {
  ...Object.fromEntries(WHISTLE_FLIGHTS.map((flight, i) => [`btw_incoming_${i}`, [(sr: number, s: number) => shellWhistle(sr, s, flight), 2, 24000]])),
  btw_blast: [shellBlast, 3, 24000],
  btw_earth: [earthFall, 2, 32000],
  btw_drumfire: [(sr, s) => drumfire(sr, s), 1, 16000],
  btw_crack: [bulletCrack, 4, 44100],
  btw_whizz: [bulletWhizz, 3, 32000],
  btw_sandbag: [sandbagHit, 3, 32000],
  btw_helmet: [(sr, s) => helmetRain(sr, s), 1, 32000],
  btw_drip: [drip, 4, 24000],
  btw_mud: [mudStep, 4, 24000],
  btw_splash: [splashStep, 3, 32000],
  btw_board: [boardStep, 3, 24000],
  btw_kit: [kit, 3, 24000],
  btw_breath_in: [(sr, s) => breathSound(sr, s, 'in', false), 2, 24000],
  btw_breath_out: [(sr, s) => breathSound(sr, s, 'out', false), 2, 24000],
  btw_gasp_in: [(sr, s) => breathSound(sr, s, 'in', true), 3, 24000],
  btw_gasp_out: [(sr, s) => breathSound(sr, s, 'out', true), 3, 24000],
  btw_micwind: [(sr, s) => micWind(sr, s), 1, 16000],
  btw_ring: [(sr, s) => tinnitus(sr, s), 1, 24000],
  flare_up: [flareShot, 2, 32000],
}

function maker([make, count, rate]: [Synth, number, number]) {
  return (ctx: BaseAudioContext) => Array.from({ length: count }, (_, i) => {
    const sr = Math.min(rate, ctx.sampleRate)
    const data = make(sr, 101 + i * 17)
    const b = ctx.createBuffer(1, data.length, sr)
    b.getChannelData(0).set(data)
    return b
  })
}

declare global {
  interface Window {
    /** Read-only diagnostics for headless checks. */
    bodycamTrenchAudio?: { state(): string; voices(): number; mic(): boolean; clamp(): number; loops(): string[]; pools(): number }
  }
}

interface Loop { stop(): void; gain: GainNode }
type LoopName = 'wind' | 'rain' | 'btw_helmet' | 'btw_drumfire' | 'btw_micwind'
const LOOP_GROUP: Record<LoopName, 'ambience' | 'effects'> = {
  wind: 'ambience', rain: 'ambience', btw_helmet: 'effects', btw_drumfire: 'ambience', btw_micwind: 'effects',
}

/** Standing water in every copy of the line and the flooded shell holes, in world space. */
function findPools(scene: THREE.Scene, out: Pool[]) {
  out.length = 0
  const p = new THREE.Vector3()
  scene.traverse(o => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return
    if ((mesh.material as THREE.Material | undefined)?.name !== 'Standing water') return
    mesh.updateWorldMatrix(true, false)
    const at = mesh.geometry.getAttribute('position')
    const world = new Float32Array(at.count * 3)
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld)
      world.set([p.x, p.y, p.z], i * 3)
    }
    poolsFromQuads(world, out)
  })
  return out
}

function createSound(ctx: TrenchContext) {
  const audio = new Audio()
  for (const name of ENGINE) {
    const make = SFX[name]
    if (make) audio.define(name, make)
  }
  audio.offload(ENGINE.filter(name => SFX[name]))
  for (const [name, spec] of Object.entries(MADE)) audio.define(name, maker(spec))
  const files: typeof RECORDED = {}
  for (const name of [...ENGINE, ...RECORDED_ONLY]) if (RECORDED[name]) files[name] = RECORDED[name]
  audio.useFiles(files, LOOPS)
  // Down in the trench: the player's own shots get the tight slap of the walls.
  audio.enclosed = 0.85
  // Out in the field, the parapet is between the wearer and almost everything.
  audio.occlusion = at => (at.y < 2.4 && Math.abs(at.x - ctx.state.player.position.x) > 4 ? 0.7 : 0)

  // ---- the mic: once the engine has its graph (the first tap), its buses feed the capsule instead.
  let mic: Mic | null = null
  let disposed = false
  const hook = () => {
    if (mic || disposed || !audio.ctx || !audio.mixer) return
    const m = createMic(audio.ctx, ctx.settings)
    const mixer = audio.mixer
    const own = mixer.input.bind(mixer)
    mixer.input = group => (m.has(group) ? m.input(group) : own(group))
    mixer.reverbInput = () => m.tail
    mic = m
  }
  // After the engine's own listeners (added in its constructor above), so its graph exists by now.
  const gestures = ['pointerdown', 'keydown', 'touchend'] as const
  for (const g of gestures) addEventListener(g, hook)
  onSettings(() => { if (!disposed) mic?.setLevels(ctx.settings) })

  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (seconds: number, run: () => void) => {
    const t = setTimeout(() => { timers.delete(t); if (!disposed) run() }, Math.max(0, seconds) * 1000)
    timers.add(t)
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const listener = () => ctx.state.player.position
  const breath = startBreath()
  /** How hard the front is going (the battle's tempo), and the drumfire following it. */
  let intensity = 0.3, drum = 0.2

  /** A shell bursting `distance` metres off: the mic deafens, the ears ring,
   * the breath catches and the earth it threw comes down. */
  function shock(distance: number, strength: number) {
    const c = concussion(distance, strength)
    if (c.muffle > 0.08) mic?.deafen(c.muffle, c.recover)
    if (c.ring) audio.play('btw_ring', { volume: 0.25 * c.muffle })
    startle(breath)
    if (c.muffle > 0.3) startle(breath)
    if (c.earth > 0) later(0.45 + Math.random() * 0.3, () => audio.play('btw_earth', { volume: Math.min(1, 0.3 + c.earth / 30) }))
  }

  // ---- the war round the trench
  const onBattle = (e: Event) => {
    const b = (e as CustomEvent<BattleEvent>).detail
    const me = listener()
    switch (b.kind) {
      case 'incoming':
        // Up over where it will land, coming down.
        audio.play(`btw_incoming_${b.variant}`, { at: v(b.x * 0.7 + me.x * 0.3, 24, b.z * 0.7 + me.z * 0.3), volume: 0.9 * b.strength, ref: 26 })
        break
      case 'blast': {
        const at = v(b.x, 1, b.z)
        later(b.distance / SPEED_OF_SOUND, () => {
          audio.play('btw_blast', { at, volume: b.strength, ref: 30, reverb: 0.4 })
          audio.play('boom', { at, volume: 0.7 * b.strength, ref: 30, rate: 0.9 + Math.random() * 0.15 })
          shock(b.distance, b.strength)
        })
        break
      }
      case 'burst': {
        for (const r of b.rounds) {
          later(r.delay, () => {
            const at = v(r.x, r.y, r.z)
            if (r.strike) {
              audio.play('btw_sandbag', { at, volume: 0.85, ref: 2.5 })
              audio.play('thud', { at, volume: 0.35, ref: 2 })
            } else {
              audio.play('btw_crack', { at, volume: 0.9, ref: 4 })
            }
            if (r.ricochet) {
              audio.play('ricochet', { at, volume: 0.6, ref: 3 })
              audio.play('btw_whizz', { at: v(r.x + 3, r.y + 1.5, r.z), volume: 0.5, ref: 3 })
            }
          })
        }
        // The gun itself is heard last: the rounds outrun its sound.
        const first = b.rounds[0]?.delay ?? 0
        later(first + b.distance / SPEED_OF_SOUND - b.distance / 760, () => {
          audio.play('mg_far', { at: v(b.gunX, 2.5, b.gunZ), volume: 0.85, group: 'ambience', ref: 40 })
        })
        break
      }
      case 'whistle':
        later(Math.hypot(b.x - me.x, b.z - me.z) / SPEED_OF_SOUND, () =>
          audio.play(b.long ? 'whistle' : 'whistle_short', { at: v(b.x, 1.6, b.z), volume: 0.6, ref: 9, reverb: 0.35, group: 'ambience' }))
        break
      case 'shout': {
        // The squad's recorded voices, further down the line.
        const say = (x: number, z: number, volume: number) =>
          audio.play('shout', { at: v(x, 1.6, z), volume, ref: 5, reverb: 0.25, group: 'ambience', rate: 0.94 + Math.random() * 0.1 })
        say(b.x, b.z, 0.5 + 0.4 * b.urgency)
        // Somebody answers, further along.
        if (Math.random() < 0.45) later(0.9 + Math.random() * 1.4, () => say(b.x + (Math.random() - 0.5) * 4, b.z + (b.z > me.z ? 8 : -8), 0.4 + 0.3 * b.urgency))
        break
      }
      case 'flare':
        audio.play('flare_up', { at: v(b.flare.x, 2, b.flare.z), volume: 0.8, ref: 14, group: 'ambience' })
        break
      case 'tempo':
        intensity = b.tempo === 'barrage' ? 1 : b.tempo === 'stir' ? 0.5 : 0.15
        break
    }
  }
  // The far guns: the trench module sends the report once its sound has crossed the ground.
  const onShellReport = (e: Event) => {
    const { strength } = (e as CustomEvent<Shellfire>).detail
    audio.play('boom', { volume: 0.3 + 0.4 * strength, rate: 0.6 + Math.random() * 0.15, group: 'ambience' })
  }
  const onImpact = (e: Event) => {
    const d = (e as CustomEvent<{ x: number; y: number; z: number; kind: string }>).detail
    const wood = /Duckboard|Plank|post|Ammunition|frame|board|Timber|props|crate|tread/i.test(d.kind)
    audio.play(wood ? 'thud_wood' : 'thud', { at: v(d.x, d.y, d.z), volume: 0.8, ref: 2 })
  }
  const onAction = (e: Event) => {
    const d = (e as CustomEvent<{ beat: string; x: number; y: number; z: number }>).detail
    if (d.beat === 'brass') audio.play('shell', { at: v(d.x, d.y, d.z), volume: 0.5, rate: 0.82, ref: 1.5 })
  }
  const onInfantry = (e: Event) => {
    const { at, sound } = (e as CustomEvent<{ at: THREE.Vector3; sound: 'shout' | 'rifle' | 'step' }>).detail
    const voice = sound === 'shout'
    audio.play(sound, { at, ref: voice ? 7 : 3, group: voice ? 'voice' : 'effects',
      volume: sound === 'step' ? 0.38 : 0.78, reverb: sound === 'rifle' ? 0.48 : 0.1, rate: 0.92 + Math.random() * 0.13 })
  }
  // Some come a moment later (a whistle taken up down the line, a shell still falling).
  const cueTimers = new Set<ReturnType<typeof setTimeout>>()
  const onSound = (e: Event) => {
    const d = (e as CustomEvent<SoundRequest>).detail
    if (!d || typeof d.name !== 'string') return
    const run = () => audio.play(d.name, {
      at: d.at ? new THREE.Vector3(d.at[0], d.at[1], d.at[2]) : undefined, volume: d.volume ?? 1, rate: d.rate,
      ref: d.ref, group: d.ambience ? 'ambience' : undefined, reverb: d.at ? 0.35 : undefined,
    })
    if (!d.delay || d.delay <= 0) { run(); return }
    const t = setTimeout(() => { cueTimers.delete(t); run() }, Math.min(8, d.delay) * 1000)
    cueTimers.add(t)
  }
  addEventListener(SOUND_EVENT, onSound)
  addEventListener('bodycam-trench:infantry', onInfantry)
  // The wearer's own bombs (ordnance.ts): the burst, the crump of the charge
  // and, close enough, the shock on the mic and the earth coming down.
  const onBlast = (e: Event) => {
    const { x, y, z } = (e as CustomEvent<{ x: number; y: number; z: number }>).detail
    const me = listener()
    const distance = Math.hypot(x - me.x, y - me.y, z - me.z)
    const at = v(x, y, z)
    later(distance / SPEED_OF_SOUND, () => {
      audio.play('boom', { at, volume: 1, ref: 6, reverb: 0.86 })
      audio.play('btw_blast', { at, volume: 0.6, ref: 8, reverb: 0.3 })
      shock(distance, 0.6)
    })
  }
  addEventListener(BLAST_EVENT, onBlast)
  addEventListener(BATTLE_EVENT, onBattle)
  addEventListener(SHELL_REPORT_EVENT, onShellReport)
  addEventListener(IMPACT_EVENT, onImpact)
  addEventListener(ACTION_EVENT, onAction)

  // ---- the assault (assault.ts through advance.ts)
  const at = new THREE.Vector3()
  let pending = false
  const signal = (e: Event) => {
    const { kind, at: p } = (e as CustomEvent<Action>).detail
    at.copy(p)
    if (kind === 'whistle') pending = true
    if (kind === 'shell') {
      // Bursting among the men: the report, the crump of the charge and the shock on the mic.
      audio.play('boom', { at, volume: 1, ref: 8 })
      audio.play('btw_blast', { at, volume: 0.75, ref: 10, reverb: 0.3 })
      const me = listener()
      shock(Math.hypot(at.x - me.x, at.z - me.z), 0.8)
    }
    if (kind === 'hurt') audio.play('flesh', { volume: 0.85 })
    if (kind === 'land') audio.play('thud_wood', { volume: 0.86 })
  }
  addEventListener('trench:action', signal)

  // Standing water, from the trench module's meshes (none if it is skipped).
  // The field strips move along the front at each capture: look again then.
  const pools: Pool[] = []
  let poolSection = Number.NaN
  const onBoards = (x: number, z: number) => DUCKBOARDS.some(r => inside(r, localX(x), z))

  const loops: Record<LoopName, Loop | null> = { wind: null, rain: null, btw_helmet: null, btw_drumfire: null, btw_micwind: null }
  const level = (loop: Loop | null, value: number) => {
    const c = audio.ctx
    if (loop && c) loop.gain.gain.setTargetAtTime(value, c.currentTime, 0.4)
  }
  let lastStride = 0, steps = 0, wire = 0
  let nextFar = 4, nextDrip = 1

  window.bodycamTrenchAudio = {
    state: () => audio.ctx?.state ?? 'waiting',
    voices: () => audio.voiceCount,
    mic: () => !!mic,
    clamp: () => mic?.reduction() ?? 0,
    loops: () => Object.entries(loops).filter(([, l]) => l).map(([n]) => n),
    pools: () => pools.length,
  }

  return {
    shot() {
      const def = GUNS[ctx.state.loadout.active]
      audio.play(def.sound, { volume: def.fx.volume, reverb: def.auto ? 0.31 : 0.55 })
      startle(breath)
    },
    update(dt: number, s: TrenchState) {
      hook()
      audio.setListener(ctx.camera)
      audio.enclosed = Math.max(0, 0.85 - s.player.position.y * 0.5)
      if (pending && audio.ctx?.state === 'running' && audio.play('whistle', { volume: 0.7 })) pending = false
      if (poolSection !== s.assault.section) {
        poolSection = s.assault.section
        findPools(ctx.scene, pools)
      }

      // ---- the weather and the front, always there under everything else
      const t = s.time, rain = rainfall(t), gust = wind(t).gust
      // An attack going over swells the far guns as much as a barrage does.
      const hot = s.assault.phase === 'advance' ? 0.85 : 0
      drum += (Math.max(intensity, hot) - drum) * (1 - Math.exp(-dt / 5))
      if (audio.ctx?.state === 'running') {
        for (const name of Object.keys(loops) as LoopName[]) loops[name] ??= audio.play(name, { loop: true, group: LOOP_GROUP[name], volume: 0 })
      }
      level(loops.wind, 0.2 + 0.2 * gust)
      level(loops.rain, 0.22 + 0.4 * rain)
      level(loops.btw_helmet, 0.06 + 0.16 * rain)
      level(loops.btw_drumfire, 0.05 + 0.55 * drum ** 1.5)
      level(loops.btw_micwind, 0.03 + 0.2 * gust ** 2)

      const p = s.player.position
      wire -= dt
      if (wire <= 0 && s.player.speed > 0.25 && s.assault.field.slow(p.x, p.z) < 1) {
        audio.play('wire', { volume: 0.5 })
        wire = 0.65
      }
      for (const beat of s.rifle.events) {
        const b = BEAT_SOUND[beat]
        if (b) audio.play(b[0], { volume: b[1], rate: b[2] })
      }
      // A footfall every half stride, louder at a run: wet boards, sucking mud or a pool.
      const step = Math.floor(s.player.stride / FOOTFALL), was = Math.floor(lastStride / FOOTFALL)
      lastStride = s.player.stride
      if (step !== was && s.player.speed > 0.3) {
        const loud = Math.min(1, 0.35 + s.player.speed * 0.2)
        const ground = footing(p.x, p.z, onBoards, pools)
        if (ground === 'boards') {
          audio.play('step_wood', { volume: 0.55 * loud })
          audio.play('btw_board', { volume: 0.4 * loud })
        } else if (ground === 'puddle') {
          audio.play('btw_splash', { volume: 0.7 * loud })
          audio.play('btw_mud', { volume: 0.3 * loud })
        } else {
          audio.play('step', { volume: 0.5 * loud, rate: 0.9 })
          audio.play('btw_mud', { volume: 0.5 * loud })
        }
        if (++steps % 2 === 0) audio.play('btw_kit', { volume: 0.12 + 0.12 * loud })
      }
      // Breathing on the mic: slow and quiet at rest, ragged after a run or a close one.
      const gasp = breathe(breath, s.player.speed, dt)
      if (gasp && !s.player.down) {
        const winded = gasp.effort > 0.42
        const name = `btw_${winded ? 'gasp' : 'breath'}_${gasp.way}`
        audio.play(name, { volume: (winded ? 0.2 : 0.09) + 0.25 * gasp.effort, rate: winded ? 0.95 + 0.1 * gasp.effort : 1 })
      }
      // Drips off the sandbags and the revetment, down in the trench.
      nextDrip -= dt
      if (nextDrip <= 0) {
        nextDrip = (0.3 + Math.random() * 1.1) / (0.3 + rain)
        if (p.y < 1) {
          const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 1.8
          audio.play('btw_drip', { at: v(p.x + Math.cos(a) * r, 0.05, p.z + Math.sin(a) * r), volume: 0.3, ref: 1 })
        }
      }
      // The line is never quiet for long: a rifle somewhere down the trench, a gun far off.
      nextFar -= dt
      if (nextFar <= 0) {
        nextFar = 2.5 + Math.random() * 8
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
        const far = 40 + Math.random() * 120
        // 'rifle' that far off plays its distant recording (rifle_far).
        audio.play(Math.random() < 0.3 ? 'mg_far' : 'rifle', {
          at: v(p.x + Math.sin(angle) * far, 2.5, p.z - Math.cos(angle) * far), volume: 0.6, group: 'ambience', ref: 8,
        })
      }
    },
    dispose() {
      disposed = true
      for (const g of gestures) removeEventListener(g, hook)
      removeEventListener(SOUND_EVENT, onSound)
      for (const t of cueTimers) clearTimeout(t)
      cueTimers.clear()
      removeEventListener('trench:action', signal)
      removeEventListener('bodycam-trench:infantry', onInfantry)
      removeEventListener(BLAST_EVENT, onBlast)
      removeEventListener(BATTLE_EVENT, onBattle)
      removeEventListener(SHELL_REPORT_EVENT, onShellReport)
      removeEventListener(IMPACT_EVENT, onImpact)
      removeEventListener(ACTION_EVENT, onAction)
      for (const t of timers) clearTimeout(t)
      timers.clear()
      for (const l of Object.values(loops)) l?.stop()
      mic?.dispose()
      delete window.bodycamTrenchAudio
      void audio.ctx?.close().catch(() => {})
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let sound: ReturnType<typeof createSound> | undefined
  api.register({
    order: 60,
    onInit(ctx) { sound = createSound(ctx) },
    onShot() { sound?.shot() },
    onUpdate(dt, state) { sound?.update(dt, state) },
    dispose() {
      sound?.dispose()
      sound = undefined
    },
  })
}
