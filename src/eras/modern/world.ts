// Holdfast's world (genre plan C1, C2): the ground, Ridgeway's blockout, the player, the pause menu. Everything made here goes through one
// Tracker, so leaving frees it all (tools/genre/memcheck.cjs enters and leaves 5 times).
import * as THREE from 'three'
import { FpsPlayer } from '../../engine/fps.ts'
import { makePauseMenu, type PauseMenu } from '../../engine/menu.ts'
import type { Walkable } from '../../engine/collide.ts'
import { Tracker } from '../../genre/track.ts'
import { Survivor } from './survivor.ts'
import { buildBlockout } from './blockout.ts'
import { TownLights } from './lights.ts'
import { timeAt } from '../../genre/clock.ts'
import type { HoldfastApp } from './app.ts'

/** Tim: the size of the play area (m) and where you start. */
export const RIDGEWAY = { size: 160, start: { x: 0, z: 8, yaw: 0 } }

export class HoldfastWorld {
  readonly tracker = new Tracker()
  readonly root = new THREE.Group()
  readonly player: FpsPlayer
  readonly survivor = new Survivor()
  readonly walk: Walkable
  readonly pause: PauseMenu
  private hud: HTMLElement
  ready = false
  readonly lights: TownLights
  /** Clock seconds (src/genre/clock.ts). Day 1 starts at 09:00; ?hour=22 starts at that hour (screenshots). */
  clock: number
  /** Perf views (tools/genre/perf.cjs): a fixed camera instead of the third-person one. */
  view: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null
  time = 0

  readonly app: HoldfastApp

  constructor(app: HoldfastApp) {
    this.app = app
    const t = this.tracker, half = RIDGEWAY.size / 2
    app.stage.scene.add(this.root)
    t.later(() => this.root.removeFromParent())
    const ground = t.track(new THREE.Mesh(new THREE.PlaneGeometry(RIDGEWAY.size, RIDGEWAY.size), new THREE.MeshStandardMaterial({ color: 0x4a4a42, roughness: 1 })))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.root.add(ground)
    // Ridgeway's placeholder blockout (Step C2): blocks, the fenced yard, roads (ridgeway.ts, blockout.ts)
    const boxes = buildBlockout(t, this.root)
    this.lights = new TownLights(app.stage, t, this.root, app.tier)
    const hour = Number(new URLSearchParams(location.search).get('hour'))
    this.clock = timeAt(1, hour >= 0 && hour < 24 && new URLSearchParams(location.search).has('hour') ? hour : 9)
    this.walk = { ground: () => 0, boxes, ladders: [], minX: -half + 1, maxX: half - 1, minZ: -half + 1, maxZ: half - 1 }
    this.player = new FpsPlayer(this.walk)
    this.player.spawn(RIDGEWAY.start.x, RIDGEWAY.start.z, RIDGEWAY.start.yaw)
    const ui = app.host.ui
    const before = new Set(ui.children)
    this.pause = makePauseMenu(ui, () => { app.input.enabled = true }, () => app.leave())
    for (const n of [...ui.children]) if (!before.has(n)) t.track(n)
    this.hud = t.track(document.createElement('div'))
    this.hud.className = 'genre-hud'
    this.hud.style.cssText = 'position:fixed;left:50%;top:max(64px,calc(env(safe-area-inset-top) + 54px));transform:translateX(-50%);max-width:80vw;text-align:center;color:#e8e0cc;font:13px system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none;z-index:4'
    this.hud.textContent = app.input.touch ? 'Holdfast · left thumb: move · drag right: look' : 'Holdfast · click to play · WASD move · mouse look · Esc: pause'
    ui.append(this.hud)
    app.input.showTouch(true)
    t.later(() => { app.input.showTouch(false); app.input.showUse(false); app.input.releaseMouse(); app.input.enabled = true })
    void this.survivor.load(t, this.root).then(() => { this.ready = true })
  }

  update(dt: number): void {
    this.time += dt
    this.clock += dt
    this.lights.update(this.clock)
    const input = this.app.input
    const c = input.read(dt)
    if (c.pause && !this.pause.isOpen) { this.pause.open(); input.enabled = false; input.releaseMouse() }
    const live = this.ready && !this.pause.isOpen && input.locked
    if (live) this.player.update(dt, c)

    this.survivor.update(live ? dt : dt * 0.5, this.player)
    const cam = this.app.stage.camera
    if (this.view) { cam.position.set(this.view.x, this.view.y, this.view.z); cam.lookAt(this.view.lx, this.view.ly, this.view.lz) }
    else this.survivor.camera(cam, this.player)
    this.app.stage.follow(this.player.pos)
  }

  /** The camera to draw with (Plan mode may use an orthographic one). */
  get renderCamera(): THREE.Camera { return this.app.stage.camera }

  dispose(): void { this.tracker.dispose() }
}
