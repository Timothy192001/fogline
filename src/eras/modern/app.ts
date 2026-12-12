// Holdfast's page app (genre plan C1): one stage and one Input for the page's life (Input's listeners can't be
// removed), a title card, and the world you enter and leave. Test hook: window.holdfast.
import * as THREE from 'three'
import { createStage, type Stage } from '../../engine/stage.ts'
import { Input } from '../../engine/input.ts'
import { settings } from '../../engine/settings.ts'
import { setCheapShadows } from '../../engine/character.ts'
import type { ModeHost } from '../../genre/placeholder.ts'
import { HoldfastWorld } from './world.ts'

export class HoldfastApp {
  readonly stage: Stage
  readonly input: Input
  world: HoldfastWorld | null = null
  private card: HTMLElement
  private clock = new THREE.Clock()
  frames = 0
  frameMs = 0
  readonly tier: 'low' | 'medium' | 'high'

  readonly host: ModeHost

  constructor(host: ModeHost) {
    this.host = host
    this.stage = createStage(host.canvas)
    this.input = new Input(host.canvas, host.ui)
    this.input.showTouch(false)
    const q = new URLSearchParams(location.search).get('tier') ?? settings.quality
    this.tier = q === 'low' ? 'low' : q === 'high' ? 'high' : 'medium'
    this.stage.renderer.shadowMap.enabled = this.tier !== 'low'
    this.stage.sun.castShadow = this.tier !== 'low'
    setCheapShadows(this.stage.renderer, this.tier !== 'high')
    this.card = document.createElement('div')
    this.card.className = 'overlay title'
    this.card.innerHTML = `<section class="panel menu"><h1>Holdfast</h1><p class="sub">Ridgeway, 2029. Build a town. Survive the swarms.</p>
      <div class="main"><button class="big" data-a="enter">Enter Ridgeway</button><button data-a="back">Back to Fogline</button></div></section>`
    this.card.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
      if (a === 'enter') this.enter()
      if (a === 'back') host.quit()
    })
    host.ui.append(this.card)
    addEventListener('resize', this.onResize)
    this.stage.resize()
    this.stage.renderer.setAnimationLoop(() => this.frame())
  }

  private onResize = (): void => this.stage.resize()

  enter(): void {
    if (this.world) return
    this.card.hidden = true
    this.world = new HoldfastWorld(this)
  }

  /** Back to the Holdfast card; everything the world made is freed. */
  leave(): void {
    if (!this.world) return
    this.world.dispose()
    this.world = null
    this.card.hidden = false
  }

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 1 / 20)
    this.frames++
    const t0 = performance.now()
    const cam = this.stage.camera
    if (this.world) this.world.update(dt)
    else { cam.position.set(Math.sin(this.clock.elapsedTime * 0.05) * 20, 8, 30); cam.lookAt(0, 1, 0) }
    this.stage.renderer.render(this.stage.scene, this.world?.renderCamera ?? cam)
    this.frameMs = performance.now() - t0
  }

  dispose(): void {
    this.leave()
    this.stage.renderer.setAnimationLoop(null)
    removeEventListener('resize', this.onResize)
    this.card.remove()
  }
}
