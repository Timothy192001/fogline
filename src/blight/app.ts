// The Blighthold app: its own renderer and loop, its title card, and the world's lifecycle
// (enter Thornwick from the card, leave back to the card with everything freed).
import * as THREE from 'three'
import { createStage, type Stage } from '../engine/stage.ts'
import type { BlightCtx } from './mode.ts'
import { World } from './world.ts'

export class BlightApp {
  readonly stage: Stage
  world: World | null = null
  private clock = new THREE.Clock()
  private card: HTMLElement
  frameMs = 0
  constructor(readonly ctx: BlightCtx) {
    this.stage = createStage(ctx.canvas)
    this.stage.renderer.info.autoReset = false
    this.card = document.createElement('div')
    this.card.className = 'overlay title blight'
    this.card.innerHTML = `<section class="panel menu"><h1>Blighthold</h1><p class="sub">Hold Thornwick through the plague night.</p>
      <div class="main"><button class="big" data-a="enter">Enter Thornwick</button><button data-a="back">Back to Fogline</button></div></section>`
    this.card.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
      if (a === 'enter') this.enter()
      if (a === 'back') ctx.quit()
    })
    ctx.ui.append(this.card)
    this.stage.renderer.setAnimationLoop(() => this.frame())
  }

  enter(): void {
    if (this.world) return
    this.card.hidden = true
    this.world = new World(this)
  }

  /** Back to the Blighthold card; everything the world made is freed. */
  leave(): void {
    if (!this.world) return
    this.world.dispose()
    this.world = null
    this.card.hidden = false
  }

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 1 / 20)
    const t0 = performance.now()
    const r = this.stage.renderer
    r.info.reset()
    const cam = this.stage.camera
    if (this.world) this.world.update(dt)
    else { cam.position.set(Math.sin(this.clock.elapsedTime * 0.05) * 20, 6, 30); cam.lookAt(0, 2, 0) }
    if (this.world) { cam.position.set(0, 4, 22); cam.lookAt(0, 1.5, 0) }
    r.render(this.stage.scene, cam)
    this.frameMs = performance.now() - t0
  }

  /** Free the whole app (only used by tests; leaving Blighthold reloads the page). */
  dispose(): void {
    this.leave()
    this.stage.renderer.setAnimationLoop(null)
    this.card.remove()
  }
}
