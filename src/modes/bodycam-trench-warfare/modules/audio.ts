// Sound, through the WW1 trench game's own mixer (src/engine/audio.ts) and
// sounds (src/engine/sfx.ts: CC0 recordings in public/audio with code-made
// stand-ins): the rifle's report slapping off the trench walls, the bolt and
// the chargers, boots on duckboards and in mud, cases landing, rounds striking
// earth, and the war carrying on beyond the parapet. The day's script
// (modules/mission.ts, barrage.ts, signals.ts) asks for its own through
// SOUND_EVENT: whistles taken up down the line, shells screaming in, rockets.
import * as THREE from 'three'
import { Audio } from '../../../engine/audio.ts'
import { LOOPS, RECORDED, SFX } from '../../../engine/sfx.ts'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { GUNS } from '../../../game/rules/guns.ts'
import { BLAST_EVENT } from '../ordnance.ts'
import { WEAPON } from '../../../shared/arsenal/handling.ts'
import { localX, type Action } from '../assault.ts'
import { DUCKBOARDS, inside } from '../layout.ts'
import { ACTION_EVENT, IMPACT_EVENT } from './rifle.ts'
import { SHELL_REPORT_EVENT, type Shellfire } from './trench.ts'
import { SOUND_EVENT, type SoundRequest } from '../mission.ts'

const SOUNDS = ['rifle', 'mg', 'pistol', 'shotgun', 'pump_back', 'pump_fwd', 'shell_in', 'revolver_open', 'revolver_close',
  'rifle_far', 'mg_far', 'boom', 'bolt_up', 'bolt_back', 'bolt_fwd', 'bolt_down', 'clip', 'dry',
  'shell', 'step', 'step_wood', 'thud', 'thud_wood', 'wind', 'shout', 'wire', 'whistle', 'flesh',
  // The day's script: rounds of their barrage coming in, signal rockets, a heart labouring after wounds.
  'whoosh', 'flare_up', 'heartbeat', 'breath'] as const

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

function createSound(ctx: TrenchContext) {
  const audio = new Audio()
  for (const name of SOUNDS) {
    const make = SFX[name]
    if (make) audio.define(name, make)
  }
  const files: typeof RECORDED = {}
  for (const name of SOUNDS) if (RECORDED[name]) files[name] = RECORDED[name]
  audio.useFiles(files, LOOPS)
  // Down in the trench: the player's own shots get the tight slap of the walls.
  audio.enclosed = 0.85
  // Out in the field, the parapet is between the wearer and almost everything.
  audio.occlusion = at => (at.y < 2.4 && Math.abs(at.x - ctx.state.player.position.x) > 4 ? 0.7 : 0)

  const at = new THREE.Vector3()
  const onShellfire = (e: Event) => {
    const { strength } = (e as CustomEvent<Shellfire>).detail
    audio.play('boom', { volume: 0.35 + 0.45 * strength, rate: 0.62 + Math.random() * 0.15, group: 'ambience' })
  }
  const onImpact = (e: Event) => {
    const d = (e as CustomEvent<{ x: number; y: number; z: number; kind: string }>).detail
    const wood = /Duckboard|Plank|post|Ammunition|frame|board|Timber|props|crate|tread/i.test(d.kind)
    audio.play(wood ? 'thud_wood' : 'thud', { at: new THREE.Vector3(d.x, d.y, d.z), volume: 0.8, ref: 2 })
  }
  const onAction = (e: Event) => {
    const d = (e as CustomEvent<{ beat: string; x: number; y: number; z: number }>).detail
    if (d.beat === 'brass') audio.play('shell', { at: new THREE.Vector3(d.x, d.y, d.z), volume: 0.55, rate: 0.85, ref: 1.5 })
  }
  const onInfantry = (e: Event) => {
    const { at, sound } = (e as CustomEvent<{ at: THREE.Vector3; sound: 'shout' | 'rifle' | 'step' }>).detail
    const voice = sound === 'shout'
    audio.play(sound, { at, ref: voice ? 7 : 3, group: voice ? 'voice' : 'effects',
      volume: sound === 'step' ? 0.38 : 0.78, reverb: sound === 'rifle' ? 0.48 : 0.1, rate: 0.92 + Math.random() * 0.13 })
  }
  // Some come a moment later (a whistle taken up down the line, a shell still falling).
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const onSound = (e: Event) => {
    const d = (e as CustomEvent<SoundRequest>).detail
    if (!d || typeof d.name !== 'string') return
    const run = () => audio.play(d.name, {
      at: d.at ? new THREE.Vector3(d.at[0], d.at[1], d.at[2]) : undefined, volume: d.volume ?? 1, rate: d.rate,
      ref: d.ref, group: d.ambience ? 'ambience' : undefined, reverb: d.at ? 0.35 : undefined,
    })
    if (!d.delay || d.delay <= 0) { run(); return }
    const t = setTimeout(() => { timers.delete(t); run() }, Math.min(8, d.delay) * 1000)
    timers.add(t)
  }
  addEventListener(SOUND_EVENT, onSound)
  addEventListener('bodycam-trench:infantry', onInfantry)
  const onBlast = (event: Event) => {
    const { x, y, z } = (event as CustomEvent<THREE.Vector3>).detail
    audio.play('boom', { at: new THREE.Vector3(x, y, z), volume: 1, ref: 6, reverb: 0.86 })
  }
  addEventListener(BLAST_EVENT, onBlast)
  addEventListener(SHELL_REPORT_EVENT, onShellfire)
  addEventListener(IMPACT_EVENT, onImpact)
  addEventListener(ACTION_EVENT, onAction)

  let wind: { stop(): void } | null = null
  let lastStride = 0
  let nextFar = 4
  let pending = false
  let wire = 0
  let beat = 0
  const signal = (e: Event) => {
    const { kind, at: p } = (e as CustomEvent<Action>).detail
    at.copy(p)
    if (kind === 'whistle') pending = true
    if (kind === 'shell') audio.play('boom', { at, volume: 1, ref: 8 })
    if (kind === 'hurt') audio.play('flesh', { volume: 0.85 })
    if (kind === 'land') audio.play('thud_wood', { volume: 0.86 })
  }
  addEventListener('trench:action', signal)
  return {
    shot() {
      const def = GUNS[ctx.state.loadout.active]
      audio.play(def.sound, { volume: def.fx.volume, reverb: def.auto ? 0.31 : 0.55 })
    },
    update(dt: number, s: TrenchState) {
      audio.setListener(ctx.camera)
      audio.enclosed = Math.max(0, 0.85 - s.player.position.y * 0.5)
      if (pending && audio.ctx?.state === 'running' && audio.play('whistle', { volume: 0.7 })) pending = false
      wire -= dt
      const p = s.player.position
      if (wire <= 0 && s.player.speed > 0.25 && s.assault.field.slow(p.x, p.z) < 1) {
        audio.play('wire', { volume: 0.5 })
        wire = 0.65
      }
      wind ??= audio.play('wind', { loop: true, group: 'ambience', volume: 0.3 })
      // Badly hurt, his own heart and breath come up under everything else.
      const { health, phase } = s.assault
      beat -= dt
      if (beat <= 0 && health < 45 && (phase === 'forming' || phase === 'advance')) {
        audio.play('heartbeat', { volume: 0.3 + 0.4 * (1 - health / 45) })
        if (Math.random() < 0.3) audio.play('breath', { volume: 0.45, rate: 0.9 + Math.random() * 0.15 })
        beat = 0.75 + health / 90
      }
      for (const beat of s.rifle.events) {
        const b = BEAT_SOUND[beat]
        if (b) audio.play(b[0], { volume: b[1], rate: b[2] })
      }
      // A footfall every half stride, louder at a run, boards or mud underfoot.
      const step = Math.floor(s.player.stride / FOOTFALL), was = Math.floor(lastStride / FOOTFALL)
      lastStride = s.player.stride
      if (step !== was && s.player.speed > 0.3) {
        const { x, z } = s.player.position
        const boards = DUCKBOARDS.some(r => inside(r, localX(x), z))
        audio.play(boards ? 'step_wood' : 'step', { volume: Math.min(1, 0.3 + s.player.speed * 0.22), rate: boards ? 1 : 0.9 })
      }
      // The line is never quiet for long: a rifle somewhere down the trench, a gun far off.
      nextFar -= dt
      if (nextFar <= 0) {
        nextFar = 3 + Math.random() * 9
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
        const far = 40 + Math.random() * 120
        at.set(Math.sin(angle) * far, 2.5, -Math.cos(angle) * far)
        audio.play(Math.random() < 0.3 ? 'mg_far' : 'rifle', { at, volume: 0.6, group: 'ambience', ref: 8 })
      }
    },
    dispose() {
      removeEventListener(SOUND_EVENT, onSound)
      for (const t of timers) clearTimeout(t)
      timers.clear()
      removeEventListener('trench:action', signal)
      removeEventListener('bodycam-trench:infantry', onInfantry)
      removeEventListener(BLAST_EVENT, onBlast)
      removeEventListener(SHELL_REPORT_EVENT, onShellfire)
      removeEventListener(IMPACT_EVENT, onImpact)
      removeEventListener(ACTION_EVENT, onAction)
      wind?.stop()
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
