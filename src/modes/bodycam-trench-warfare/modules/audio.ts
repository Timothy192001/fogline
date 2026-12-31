// Sound, through the WW1 trench game's own mixer (src/engine/audio.ts) and
// sounds (src/engine/sfx.ts: CC0 recordings in public/audio with code-made
// stand-ins): the rifle's report slapping off the trench walls, the bolt and
// the chargers, boots on duckboards and in mud, cases landing, rounds striking
// earth, and the war carrying on beyond the parapet.
import * as THREE from 'three'
import { Audio } from '../../../engine/audio.ts'
import { LOOPS, RECORDED, SFX } from '../../../engine/sfx.ts'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { WEAPON } from '../../../shared/arsenal/handling.ts'
import { DUCKBOARDS, inside } from '../layout.ts'
import { ACTION_EVENT, IMPACT_EVENT } from './rifle.ts'
import { SHELL_REPORT_EVENT, type Shellfire } from './trench.ts'
import { SOUND_EVENT, type SoundRequest } from '../mission.ts'

const SOUNDS = ['rifle', 'rifle_far', 'mg_far', 'boom', 'bolt_up', 'bolt_back', 'bolt_fwd', 'bolt_down', 'clip', 'dry',
  'shell', 'step', 'step_wood', 'thud', 'thud_wood', 'wind', 'shout',
  // The battle (mission, troops, barrage): whistles, guns, rounds going past, wounds.
  'whistle', 'whistle_short', 'mg', 'whoosh', 'ricochet', 'ping', 'flesh', 'wire', 'heartbeat', 'breath', 'stab',
  'order_advance', 'order_push', 'order_hold'] as const

/** A footfall every half stride (the chest camera's stride). */
const FOOTFALL = WEAPON.strideLength / 2

const BEAT_SOUND: Record<string, [name: string, volume: number, rate?: number]> = {
  bolt_up: ['bolt_up', 0.7], bolt_back: ['bolt_back', 0.75], bolt_fwd: ['bolt_fwd', 0.75], bolt_down: ['bolt_down', 0.7],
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
  // Down in the trench, the parapet is between the wearer and almost everything
  // out in the field; up on the step a little less; out in the open, nothing.
  const covered = () => {
    const zone = ctx.state.player.zone
    return zone === 'trench' || zone === 'enemy' ? 0.7 : zone === 'step' ? 0.3 : 0
  }
  audio.occlusion = at => (at.y < 2.4 && Math.abs(at.x - ctx.state.player.position.x) > 4 ? covered() : 0)

  const at = new THREE.Vector3()
  const onShellfire = (e: Event) => {
    const { strength } = (e as CustomEvent<Shellfire>).detail
    audio.play('boom', { volume: 0.35 + 0.45 * strength, rate: 0.62 + Math.random() * 0.15, group: 'ambience' })
  }
  const onImpact = (e: Event) => {
    const d = (e as CustomEvent<{ x: number; y: number; z: number; kind: string }>).detail
    const wood = /Duckboard|Plank|post|Ammunition|frame|board/i.test(d.kind)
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
  // Sounds asked for by the script, the troops, the barrage and the wearer;
  // some come a moment later (a whistle taken up down the line).
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (seconds: number, run: () => void) => {
    const t = setTimeout(() => { timers.delete(t); run() }, seconds * 1000)
    timers.add(t)
  }
  const onSound = (e: Event) => {
    const d = (e as CustomEvent<SoundRequest>).detail
    if (!d || typeof d.name !== 'string') return
    const run = () => audio.play(d.name, {
      at: d.at ? new THREE.Vector3(d.at[0], d.at[1], d.at[2]) : undefined, volume: d.volume ?? 1, rate: d.rate,
      ref: d.ref, group: d.ambience ? 'ambience' : undefined, reverb: d.at ? 0.35 : undefined,
    })
    if (d.delay && d.delay > 0) later(Math.min(8, d.delay), run)
    else run()
  }
  addEventListener('bodycam-trench:infantry', onInfantry)
  addEventListener(SOUND_EVENT, onSound)
  addEventListener(SHELL_REPORT_EVENT, onShellfire)
  addEventListener(IMPACT_EVENT, onImpact)
  addEventListener(ACTION_EVENT, onAction)

  let wind: { stop(): void } | null = null
  let lastStride = 0
  let nextFar = 4
  return {
    shot() {
      audio.play('rifle', { volume: 1, reverb: 0.55 })
    },
    update(dt: number, s: TrenchState) {
      audio.setListener(ctx.camera)
      // The tight slap of trench walls round the wearer's own shots, or the open field's.
      const zone = s.player.zone
      audio.enclosed = zone === 'trench' || zone === 'step' || zone === 'enemy' ? 0.85 : 0.25
      wind ??= audio.play('wind', { loop: true, group: 'ambience', volume: 0.3 })
      for (const beat of s.rifle.events) {
        const b = BEAT_SOUND[beat]
        if (b) audio.play(b[0], { volume: b[1], rate: b[2] })
      }
      // A footfall every half stride, louder at a run, boards or mud underfoot.
      const step = Math.floor(s.player.stride / FOOTFALL), was = Math.floor(lastStride / FOOTFALL)
      lastStride = s.player.stride
      if (step !== was && s.player.speed > 0.3) {
        const { x, z } = s.player.position
        const boards = DUCKBOARDS.some(r => inside(r, x, z))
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
      removeEventListener('bodycam-trench:infantry', onInfantry)
      removeEventListener(SOUND_EVENT, onSound)
      removeEventListener(SHELL_REPORT_EVENT, onShellfire)
      for (const t of timers) clearTimeout(t)
      timers.clear()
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
