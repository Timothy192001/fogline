// Bodycam Trench Warfare: the shapes the host and its modules share, and the
// module registry. Modules live in ./modules/*.ts and are found with
// import.meta.glob, so later steps add a file there and edit nothing else.
//
// The state is a superset of the Bodycam Trial's (player, camera, weapon,
// lights, dark), so the trial's own chest camera, bodycam grade and body
// flashlight modules plug into this mode unchanged (see modules/camera.ts).
import { createRegistry } from './lifecycle.ts'
import type * as THREE from 'three'
import type { Settings } from '../../engine/settings.ts'
import type { ActionFrame, Phase } from './rifleAction.ts'
import type { Zone } from './ground.ts'
import type { Cue, Phase as MissionPhase } from './mission.ts'

export interface TrenchCtx {
  canvas: HTMLCanvasElement
  ui: HTMLElement
  settings: Settings
  progress?: (fraction: number) => void
  quit: () => void
}

export interface TrenchState {
  /** Seconds of simulation time. Metres and radians throughout. */
  time: number
  /** Feet in world space. Y up, forward -Z at yaw 0, positive yaw turns left. */
  player: {
    position: THREE.Vector3
    velocity: THREE.Vector3
    yaw: number
    pitch: number
    speed: number
    stride: number
    /** Chest camera height above the feet. */
    height: number
    /** Off their feet (knocked flat for a moment, or down for good once `hurt`
     * reaches 1). The host holds movement, trigger and reload. */
    down: boolean
    /** Wants the rifle pointed (held right mouse button, or a long press). */
    aiming: boolean
    sprinting: boolean
    /** Where the feet are (ground.ts): trench, fire step, over the top, out, theirs. */
    zone: Zone
    /** Leaning the body forward (rad) while scrambling or dropping. */
    lean: number
    /** Wounds, 0 .. 1; at 1 the wearer goes down for good. */
    hurt: number
    /** Held up by uncut wire this frame. */
    snagged: boolean
  }
  camera: THREE.PerspectiveCamera
  /** Bodycam Trial compatible view of the rifle. The host owns the timing. */
  weapon: {
    ammo: number
    capacity: number
    shots: number
    cooldown: number
    reloadTime: number
    reloadRemaining: number
  }
  /** The bolt-action rifle in detail, for the view model, sound and effects. */
  rifle: {
    phase: Phase
    chambered: boolean
    sinceShot: number
    frame: ActionFrame
    /** Beats crossed this frame (bolt_up, eject, clip, ...), in order. */
    events: string[]
  }
  /** Active only after the squad's models have loaded. */
  infantry?: import('./infantry.ts').Engagement
  /** The day's action (mission.ts), kept by modules/mission.ts. */
  mission: {
    /** The script is playing (modules/mission.ts is loaded). Without it the
     * firing line keeps up its own fight, as before the script existed. */
    running: boolean
    phase: MissionPhase
    /** Seconds into the phase. */
    clock: number
    /** The whistle has gone: over the top. */
    out: boolean
    /** Cues the script gave this frame (shells, flares, waves), for the modules that play them. */
    cues: Cue[]
    /** Counted by modules/troops.ts each frame. */
    enemy: { attackers: number; pending: number; raiders: number; defenders: number }
  }
  zombies: { root: THREE.Object3D; alive: boolean }[]
  lights: THREE.Light[]
  /** The recording has cut out. Nothing drawn from the picture should show. */
  dark: boolean
}

export interface TrenchContext extends TrenchCtx {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  state: TrenchState
  reducedMotion: boolean
}

/** Scaffold parts a module can take over while it stays healthy. */
export type TrenchPart = 'trench' | 'flashlight'

/**
 * modules/example.ts
 *
 *   import type { TrenchAPI } from '../registry.ts'
 *   export function registerTrenchModule(api: TrenchAPI) {
 *     api.register({ onUpdate(dt, state) { ... }, dispose() { ... } })
 *   }
 *
 * Register synchronously. Hooks run in ascending order, then filename order.
 * Init → resize → [movement + base camera, update, before, render, after] each
 * frame. Negative order for camera adjustments, positive for followers. The
 * first healthy onRender takes over the draw. Shot fires once per round that
 * leaves the barrel, reload once per accepted reload, after the state changed.
 * Remove everything you add in dispose; it also runs after a failed hook.
 */
export interface TrenchModule {
  order?: number
  replaces?: TrenchPart
  onInit?(ctx: TrenchContext): void
  onUpdate?(dt: number, state: TrenchState): void
  onBeforeRender?(state: TrenchState): void
  onRender?(state: TrenchState): void
  onAfterRender?(state: TrenchState): void
  onShot?(state: TrenchState): void
  onReload?(state: TrenchState): void
  onResize?(width: number, height: number, pixelRatio: number): void
  dispose?(): void
}

export interface TrenchAPI extends TrenchContext {
  register(module: TrenchModule): void
}

export interface TrenchExports {
  registerTrenchModule?: (api: TrenchAPI) => void | TrenchModule
}

/** Evaluated eagerly inside the mode's dynamically loaded chunk. A throw at the
 * top level of a module file rejects this import, and the host falls back to
 * the module-free scaffold. */
export function registerModules(ctx: TrenchContext, search: string,
  files = import.meta.glob('./modules/*.ts', { eager: true }) as Record<string, TrenchExports>,
  report?: (path: string, error: unknown) => void) {
  return createRegistry(ctx, files, search, report)
}
