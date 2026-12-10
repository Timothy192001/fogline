// Fogline: the game loop. Stage 3 = walk the trench.
import * as THREE from 'three'
import { createStage, type Stage } from '../engine/stage.ts'
import { Input } from '../engine/input.ts'
import { FpsPlayer, FPS } from '../engine/fps.ts'
import { PerfGovernor } from '../engine/perf.ts'
import { settings, onSettings } from '../engine/settings.ts'
import { makePauseMenu, type PauseMenu } from '../engine/menu.ts'
import { Audio } from '../engine/audio.ts'
import type { Walkable } from '../engine/collide.ts'
import { buildMap, T, type MapBuild } from './map.ts'
import { Atmosphere } from './atmosphere.ts'

export class Game {
  readonly stage: Stage
  readonly input: Input
  readonly audio = new Audio()
  readonly perf: PerfGovernor
  player!: FpsPlayer
  world!: Walkable
  map!: MapBuild
  atmo!: Atmosphere
  private pause!: PauseMenu
  private clock = new THREE.Clock()
  private hint: HTMLElement
  /** Test hooks (screenshots / automated checks). */
  frameMs = 0

  constructor(canvas: HTMLCanvasElement, private ui: HTMLElement) {
    this.stage = createStage(canvas)
    this.input = new Input(canvas, ui)
    this.perf = new PerfGovernor(this.stage.renderer, { light: this.stage.sun, scene: this.stage.scene, onTier: (t) => this.atmo?.setTier(t) })
    this.perf.setMode(settings.quality)
    onSettings((s) => {
      this.perf.setMode(s.quality)
      this.fpsEl(s.showFps)
      if (this.atmo) this.atmo.rainOn = s.rain
    })
    const cross = document.createElement('div')
    cross.className = 'cross'
    ui.append(cross)
    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    this.hint.textContent = this.input.touch ? 'Left thumb: move · Right thumb: look' : 'Click to play · WASD move · Mouse look · Shift sprint · C crouch · Space jump · Esc pause · ladders: walk into them'
    ui.append(this.hint)
    this.pause = makePauseMenu(ui, () => { this.input.enabled = true }, () => location.reload())
  }

  private fpsEl(on: boolean): void {
    const el = this.perf.fpsElement()
    if (on && !el.isConnected) this.ui.append(el)
    if (!on) el.remove()
  }

  init(): void {
    this.map = buildMap(this.stage.scene)
    this.world = this.map.walk
    ;(this.stage.scene.fog as THREE.FogExp2).density = 0.02
    this.atmo = new Atmosphere(this.stage.scene, this.map.lanterns)
    this.atmo.setTier(this.perf.tier)
    this.atmo.rainOn = settings.rain
    this.player = new FpsPlayer(this.world)
    // on the fire step in the middle of the line, looking out over no-man's-land
    this.player.spawn(0, (T.front + T.stepEdge) / 2, 0)
    this.input.showTouch(true)
    this.fpsEl(settings.showFps)
    this.stage.renderer.setAnimationLoop(() => this.frame())
  }

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 1 / 20)
    const t0 = performance.now()
    const c = this.input.read(dt)
    if (c.pause && !this.pause.isOpen) {
      this.pause.open()
      this.input.enabled = false
      this.input.releaseMouse()
    }
    // desktop: losing the mouse lock pauses
    if (!this.input.touch && !this.input.locked && !this.pause.isOpen) {
      this.hint.style.opacity = '1'
    } else {
      this.hint.style.opacity = this.input.touch ? '0.7' : '0'
    }
    const live = !this.pause.isOpen && this.input.locked
    if (live) this.player.update(dt, c)
    this.player.applyCamera(this.stage.camera, this.player.aiming ? 45 : FPS.fov)
    this.stage.follow(this.player.pos)
    this.atmo.update(dt, this.stage.camera)
    this.audio.setListener(this.stage.camera)
    this.stage.renderer.render(this.stage.scene, this.stage.camera)
    this.perf.frame(dt)
    this.frameMs = performance.now() - t0
  }
}

