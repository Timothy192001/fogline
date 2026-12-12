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
import { PlanMode, type PlanSave } from './planui.ts'
import { newColony } from './colony.ts'
import { Roster } from './roster.ts'
import { Crew } from './crew.ts'
import { radioAnswer, recruit, startingPeople, modelFor } from './recruits.ts'
import { buildingFacts } from './buildings.ts'
import { HOLDFAST } from './ridgeway.ts'
import type { Box } from '../../engine/collide.ts'
import { timeAt, dayOf } from '../../genre/clock.ts'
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
  readonly plan: PlanMode
  /** The colony's save (Step C17 loads and saves the whole campaign; until then a fresh one each visit). */
  save: PlanSave
  private fixedBoxes: Box[]
  private using = false
  readonly roster: Roster
  readonly crew: Crew
  /** Who you play (Fogline's 'play as someone else'). */
  playing = 'You'
  private radioDay = 0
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
    this.fixedBoxes = buildBlockout(t, this.root)
    this.lights = new TownLights(app.stage, t, this.root, app.tier)
    const hour = Number(new URLSearchParams(location.search).get('hour'))
    this.clock = timeAt(1, hour >= 0 && hour < 24 && new URLSearchParams(location.search).has('hour') ? hour : 9)
    this.walk = { ground: () => 0, boxes: [...this.fixedBoxes], ladders: [], minX: -half + 1, maxX: half - 1, minZ: -half + 1, maxZ: half - 1 }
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
    this.save = { colony: newColony(startingPeople(Math.random)), placed: [], research: { done: [] }, leader: null }
    this.plan = new PlanMode({
      camera: app.stage.camera, canvas: app.host.canvas, ui, root: this.root, save: this.save, touch: app.input.touch,
      areas: () => [HOLDFAST.yard], from: () => ({ x: this.player.pos.x, z: this.player.pos.z }),
      onToggle: (open) => { app.input.enabled = !open; app.input.showTouch(!open); if (open) app.input.releaseMouse(); if (this.roster) this.roster.btn.hidden = open },
      onChange: () => { this.walk.boxes = [...this.fixedBoxes, ...this.plan.boxes()] },
    }, t)
    this.crew = new Crew(t, this.root)
    this.roster = new Roster({
      ui, people: () => this.save.colony.people, playing: () => this.playing,
      radio: () => {
        const f = buildingFacts(this.save.placed)
        if (!f.radio) return { can: false, why: 'build a Radio Mast' }
        if (!this.save.colony.power) return { can: false, why: 'no power' }
        if (this.radioDay === dayOf(this.clock)) return { can: false, why: 'called today' }
        return { can: true, why: '' }
      },
      callRadio: () => {
        const c = this.save.colony
        const yes = radioAnswer(Math.random, { mast: buildingFacts(this.save.placed).radio, power: c.power, calledToday: this.radioDay === dayOf(this.clock) })
        this.radioDay = dayOf(this.clock)
        if (!yes) return 'Only static tonight.'
        const r = recruit(c.people, Math.random, 'radio')
        this.crew.sync(c.people, this.playing)
        return r.line
      },
      playAs: (name) => this.playAs(name),
      onToggle: (open) => { app.input.enabled = !open; app.input.showTouch(!open); if (open) app.input.releaseMouse() },
    }, t)
    this.crew.sync(this.save.colony.people, this.playing)
    t.later(() => { app.input.showTouch(false); app.input.showUse(false); app.input.releaseMouse(); app.input.enabled = true })
    void this.survivor.load(t, this.root, modelFor('You')).then(() => { this.ready = true })
  }

  update(dt: number): void {
    this.time += dt
    if (this.time > 12 && !this.hud.hidden) this.hud.hidden = true // the controls hint, then out of the way
    this.clock += dt
    this.lights.update(this.clock)
    const input = this.app.input
    const c = input.read(dt)
    if (c.pause && !this.pause.isOpen) { this.pause.open(); input.enabled = false; input.releaseMouse() }
    this.crew.update(dt, this.app.stage.camera)
    if (this.roster.isOpen) return
    if (this.plan.active) { this.plan.update(dt); this.survivor.update(dt * 0.5, this.player); return }
    const live = this.ready && !this.pause.isOpen && input.locked
    if (live) this.player.update(dt, c)
    // hammer an unfinished building yourself (hold USE beside it)
    const near = live ? this.plan.nearUnfinished(this.player.pos.x, this.player.pos.z) : null
    if (!!near !== this.using) { this.using = !!near; input.showUse(this.using, 'BUILD') }
    if (near && c.useHeld) this.plan.hammer(near, dt)

    this.survivor.update(live ? dt : dt * 0.5, this.player)
    const cam = this.app.stage.camera
    if (this.view) { cam.position.set(this.view.x, this.view.y, this.view.z); cam.lookAt(this.view.lx, this.view.ly, this.view.lz) }
    else this.survivor.camera(cam, this.player)
    this.app.stage.follow(this.player.pos)
  }

  /** Play as someone else at the Holdfast: their body, and they stand where you stood (you join the crew). */
  playAs(name: string): void {
    if (!this.save.colony.people.some((p) => p.name === name) || name === this.playing) return
    this.playing = name
    void this.survivor.load(this.tracker, this.root, modelFor(name))
    this.crew.sync(this.save.colony.people, this.playing)
  }

  /** The camera to draw with (Plan mode may use an orthographic one). */
  get renderCamera(): THREE.Camera { return this.plan.active ? this.plan.camera : this.app.stage.camera }

  dispose(): void { this.tracker.dispose() }
}
