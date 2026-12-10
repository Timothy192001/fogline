// Fogline: the game loop. Stage 1 = an empty test field with first-person walking.
import * as THREE from 'three'
import { createStage, type Stage } from '../engine/stage.ts'
import { Input } from '../engine/input.ts'
import { FpsPlayer, FPS } from '../engine/fps.ts'
import { PerfGovernor } from '../engine/perf.ts'
import { settings, onSettings } from '../engine/settings.ts'
import { makePauseMenu, type PauseMenu } from '../engine/menu.ts'
import { Audio } from '../engine/audio.ts'
import type { Walkable } from '../engine/collide.ts'

export class Game {
  readonly stage: Stage
  readonly input: Input
  readonly audio = new Audio()
  readonly perf: PerfGovernor
  player!: FpsPlayer
  world!: Walkable
  private pause!: PauseMenu
  private clock = new THREE.Clock()
  private hint: HTMLElement
  /** Test hooks (screenshots / automated checks). */
  frameMs = 0

  constructor(canvas: HTMLCanvasElement, private ui: HTMLElement) {
    this.stage = createStage(canvas)
    this.input = new Input(canvas, ui)
    this.perf = new PerfGovernor(this.stage.renderer, { light: this.stage.sun, scene: this.stage.scene })
    this.perf.setMode(settings.quality)
    onSettings((s) => {
      this.perf.setMode(s.quality)
      this.fpsEl(s.showFps)
    })
    const cross = document.createElement('div')
    cross.className = 'cross'
    ui.append(cross)
    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    this.hint.textContent = this.input.touch ? 'Left thumb: move · Right thumb: look' : 'Click to play · WASD move · Mouse look · Shift sprint · C crouch · Space jump · Esc pause'
    ui.append(this.hint)
    this.pause = makePauseMenu(ui, () => { this.input.enabled = true }, () => location.reload())
  }

  private fpsEl(on: boolean): void {
    const el = this.perf.fpsElement()
    if (on && !el.isConnected) this.ui.append(el)
    if (!on) el.remove()
  }

  init(): void {
    this.world = buildTestField(this.stage.scene)
    this.player = new FpsPlayer(this.world)
    this.player.spawn(0, 8, 0)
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
    this.audio.setListener(this.stage.camera)
    this.stage.renderer.render(this.stage.scene, this.stage.camera)
    this.perf.frame(dt)
    this.frameMs = performance.now() - t0
  }
}

/** Stage 1 test map: a flat muddy field with a few posts and a low wall to step onto. */
function buildTestField(scene: THREE.Scene): Walkable {
  const tl = new THREE.TextureLoader()
  const col = tl.load('./textures/forest_ground_04_col.jpg')
  const nor = tl.load('./textures/forest_ground_04_nor.jpg')
  col.colorSpace = THREE.SRGBColorSpace
  for (const t of [col, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60) }
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ map: col, normalMap: nor, roughness: 0.95, color: 0x8a7a68 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.9 })
  const boxes: Walkable['boxes'] = []
  for (let i = 0; i < 12; i++) {
    const x = -22 + i * 4, z = -10
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.6, 0.2), wood)
    post.position.set(x, 0.8, z)
    post.castShadow = post.receiveShadow = true
    scene.add(post)
    boxes.push({ minX: x - 0.1, maxX: x + 0.1, minZ: z - 0.1, maxZ: z + 0.1, top: 1.6 })
  }
  // a step (0.5 m) and a wall (1.4 m) to test stepping and blocking
  const step = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, 2), wood)
  step.position.set(6, 0.25, 0)
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 1.4, 0.4), wood)
  wall.position.set(-6, 0.7, 0)
  for (const m of [step, wall]) { m.castShadow = m.receiveShadow = true; scene.add(m) }
  boxes.push({ minX: 4, maxX: 8, minZ: -1, maxZ: 1, top: 0.5 }, { minX: -8, maxX: -4, minZ: -0.2, maxZ: 0.2, top: 1.4 })
  return { ground: () => 0, boxes, ladders: [], minX: -98, maxX: 98, minZ: -98, maxZ: 98 }
}
