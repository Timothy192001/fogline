import { createRegistry } from './lifecycle.ts'
import type { Part } from './zombieBrain.ts'
import type * as THREE from 'three'
import type { Settings } from '../../engine/settings.ts'

export interface BodycamCtx {
  canvas: HTMLCanvasElement
  ui: HTMLElement
  settings: Settings
  progress?: (fraction: number) => void
  quit: () => void
}

export interface BodycamState {
  /** Seconds of simulation time. All distances are metres, all angles radians. */
  time: number
  /** Feet in world space. Y up, forward -Z at yaw 0, positive yaw turns left. */
  player: {
    position: THREE.Vector3
    velocity: THREE.Vector3
    yaw: number
    pitch: number
    speed: number
    stride: number
    height: number
  }
  camera: THREE.PerspectiveCamera
  /** The host handles trigger, magazine and reload timing. Durations are seconds. */
  weapon: {
    ammo: number
    capacity: number
    shots: number
    cooldown: number
    reloadTime: number
    reloadRemaining: number
  }
  zombies: { root: THREE.Object3D; alive: boolean }[]
  lights: THREE.Light[]
}

/** Shared only by hooks for one accepted shot. The zombie module records
 * the hit before later hooks play effects, including on a killing shot. */
export interface BodycamShot {
  hit?: {
    zombie: BodycamState['zombies'][number]
    part: Part
    point: THREE.Vector3
  }
}

export interface BodycamContext extends BodycamCtx {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  state: BodycamState
  reducedMotion: boolean
}

/**
 * modules/example.ts
 *
 *   import type { BodycamAPI } from '../registry.ts'
 *   export function registerBodycamModule(api: BodycamAPI) {
 *     api.register({ onUpdate(dt, state) { ... }, dispose() { ... } })
 *   }
 *
 * Register synchronously. Hooks run in ascending order, then filename order.
 * Init → resize → [movement + base camera, update, before, render, after] each frame.
 * Use negative order for camera adjustments, positive for followers. onRender
 * takes over the full draw (first successful renderer wins). Resize uses CSS pixels.
 * Shot and reload fire once per accepted action, after the weapon state changes.
 * Own your resources, remove scene/UI additions and listeners in dispose. This
 * also runs on hook failure and may be called after a partially completed init.
 */
export interface BodycamModule {
  order?: number
  /** Retire a scaffold component while this module is healthy. The corridor
   * replacement also takes responsibility for movement bounds/floor height. */
  replaces?: 'corridor' | 'flashlight'
  onInit?(ctx: BodycamContext): void
  onUpdate?(dt: number, state: BodycamState): void
  onBeforeRender?(state: BodycamState): void
  onRender?(state: BodycamState): void
  onAfterRender?(state: BodycamState): void
  onShot?(state: BodycamState, shot: BodycamShot): void
  onReload?(state: BodycamState): void
  onResize?(width: number, height: number, pixelRatio: number): void
  dispose?(): void
}

export interface BodycamAPI extends BodycamContext {
  register(module: BodycamModule): void
}

export interface BodycamExports {
  registerBodycamModule?: (api: BodycamAPI) => void | BodycamModule
}

/** Keep eager evaluation in this dynamically loaded chunk. A throw at the top
 * level of an optional file can then fall back to a module-free trial. */
export function registerModules(ctx: BodycamContext, search: string,
  files = import.meta.glob('./modules/*.ts', { eager: true }) as Record<string, BodycamExports>,
  report?: (path: string, error: unknown) => void) {
  return createRegistry(ctx, files, search, report)
}
