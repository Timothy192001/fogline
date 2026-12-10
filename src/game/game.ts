// Fogline: the game loop. Stage 4 = walk the trench and shoot (test zombies shamble in from the fog).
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
import { defineAll } from '../engine/sfx.ts'
import { Combat } from './combat.ts'
import { Zombie, type ZombieKind } from './zombie.ts'

export class Game {
  readonly stage: Stage
  readonly input: Input
  readonly audio = new Audio()
  readonly perf: PerfGovernor
  player!: FpsPlayer
  world!: Walkable
  map!: MapBuild
  atmo!: Atmosphere
  combat!: Combat
  zombies: Zombie[] = []
  private usingPad = false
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
    defineAll(this.audio)
    this.combat = new Combat(this.stage.scene, this.stage.camera, this.audio, this.player, this.map, this.ui, this.input.touch)
    const st = this.stage
    this.combat.vm.setEnv(st.scene.environment, st.sun.position.clone().normalize(), st.sun.color, st.sun.intensity, st.hemi.color, st.hemi.groundColor, st.hemi.intensity)
    void this.spawnTestZombies()
    setTimeout(() => { this.hint.style.display = 'none' }, 12000)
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
    const cb = this.combat
    const vm = cb.vm
    if (live) {
      const m = cb.assist(dt, this.usingPad)
      c.lookYaw *= m
      c.lookPitch *= m
      // no aiming while reloading or swapping (phones: the AIM toggle switches off)
      if (vm.state === 'reload' || vm.state === 'lower') c.aim = false
      if (c.reload) { vm.reload(); if (this.input.touch) this.input.setAim(false) }
      if (c.swap) vm.swap()
      this.player.update(dt, c)
      if (!this.player.sprinting) vm.trigger(c.firePressed, c.fire)
    }
    vm.aiming = this.player.aiming
    vm.sprinting = this.player.sprinting
    vm.moving = Math.min(1, this.player.speed / 3)
    vm.stride = this.player.stride
    this.player.applyCamera(this.stage.camera, this.player.aiming && vm.ads > 0.3 ? vm.gun.adsFov : FPS.fov)
    this.stage.follow(this.player.pos)
    this.atmo.update(dt, this.stage.camera)
    for (const z of this.zombies) this.updateTestZombie(z, dt)
    cb.update(dt)
    vm.update(dt, live ? c.lookYaw : 0, live ? c.lookPitch : 0, this.stage.camera)
    this.audio.setListener(this.stage.camera)
    this.stage.renderer.render(this.stage.scene, this.stage.camera)
    vm.render(this.stage.renderer, this.stage.camera.aspect)
    this.perf.frame(dt)
    this.frameMs = performance.now() - t0
  }
}


// ---------------------------------------------------------------- Stage 4 test targets
export interface Game {
  spawnTestZombies(): Promise<void>
  updateTestZombie(z: Zombie, dt: number): void
}

Game.prototype.spawnTestZombies = async function (this: Game) {
  const list: [string, ZombieKind][] = [['zombie_thin', 'shambler'], ['zombie_heavy', 'tank'], ['zombie_runner', 'runner'], ['zombie_helmet', 'shambler'], ['zombie_thin', 'shambler'], ['zombie_crawler', 'crawler']]
  const zs = await Promise.all(list.map(([id, k]) => Zombie.load(id, k)))
  zs.forEach((z, i) => {
    this.stage.scene.add(z.c.root)
    z.place(-12 + i * 5 + Math.random() * 2, -22 - i * 7, (Math.random() - 0.5) * 0.3)
    this.zombies.push(z)
  })
  this.combat.zombies = this.zombies
}

Game.prototype.updateTestZombie = function (this: Game, z: Zombie, dt: number) {
  const before = z.deadT
  z.update(dt, this.stage.camera)
  // blood pools under a body a moment after it drops
  if (!z.alive && before < 1.2 && z.deadT >= 1.2) this.combat.gore.bloodPool(z.pos.x, z.pos.z)
  // corpses lie a while, sink into the mud, and come back as new zombies far out
  if (!z.alive && z.deadT > 12 && z.sink(dt)) z.place(-25 + Math.random() * 50, -55 - Math.random() * 25, (Math.random() - 0.5) * 0.3)
  if (z.alive && z.pos.z > -5) z.place(-25 + Math.random() * 50, -55 - Math.random() * 25, (Math.random() - 0.5) * 0.3)
}
