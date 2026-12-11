// The Blighthold app: its own renderer and loop, its title card, and the world's lifecycle
// (enter Thornwick from the card, leave back to the card with everything freed).
import { castKtx2On, castKtx2Off } from './castload.ts'
import * as THREE from 'three'
import { createStage, type Stage } from '../engine/stage.ts'
import { applyTone } from './light.ts'
import { installFog } from './fog.ts'
import { BlightPost, installAo } from './post.ts'
import { Input } from '../engine/input.ts'
import type { BlightCtx } from './mode.ts'
import { World } from './world.ts'
import { Bench } from './bench.ts'
import { TIERS, pickTier, lowerTier, SlowWatch, type TierName, type TierDef } from './tiers.ts'

export class BlightApp {
  readonly stage: Stage
  world: World | null = null
  bench: Bench | null = null
  private clock = new THREE.Clock()
  private card: HTMLElement
  frameMs = 0
  readonly input: Input
  tierName: TierName
  private slow = new SlowWatch()
  private lost = false
  /** ?tier= in the address: keep that tier (no automatic lowering). */
  readonly forced = !!new URLSearchParams(location.search).get('tier')
  /** Set by tests: frames drawn since the page loaded (a context loss must not stop them for good). */
  frames = 0
  get tier(): TierDef { return TIERS[this.tierName] }
  constructor(readonly ctx: BlightCtx) {
    installFog() // before any material compiles
    installAo()
    this.stage = createStage(ctx.canvas, 'blight')
    applyTone(this.stage.renderer)
    castKtx2On(this.stage.renderer) // High / Ultra cast sets carry KTX2 textures
    this.input = new Input(ctx.canvas, ctx.ui) // one for the page's life (its listeners can't be removed)
    this.input.showTouch(false)
    this.stage.renderer.info.autoReset = false
    this.tierName = pickTier(this.device())
    this.applyTier()
    const canvas = ctx.canvas
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true })
    canvas.addEventListener('webglcontextrestored', () => {
      // three.js re-creates its GL state itself; we drop a tier (a lost context usually means memory ran out)
      this.lost = false
      const lower = lowerTier(this.tierName)
      if (lower) this.setTier(lower, 'The graphics card was reset: lowered graphics to keep the game running')
    })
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

  private device() {
    const gl = this.stage.renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    let gpu: string | undefined
    try { gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : undefined } catch { /* refused */ }
    const nav = navigator as Navigator & { deviceMemory?: number }
    return {
      quality: this.ctx.settings.quality, phone: matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820,
      maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, memoryGB: nav.deviceMemory, gpu,
      forced: new URLSearchParams(location.search).get('tier'),
    }
  }

  /** Change tier now (and tell the player why, if `why` is given). */
  setTier(t: TierName, why?: string): void {
    this.tierName = t
    this.applyTier()
    this.world?.setTier?.(t)
    if (why) this.note(why)
  }

  /** How frames reach the screen on this tier (post.ts). */
  post!: BlightPost

  private applyTier(): void {
    const r = this.stage.renderer, d = this.tier
    this.post?.dispose()
    this.post = new BlightPost(r, d, this.tierName)
    r.setPixelRatio(Math.min(devicePixelRatio || 1, d.pixelRatio))
    r.shadowMap.enabled = d.shadowMap > 0
    const sun = this.stage.sun
    sun.castShadow = d.shadowMap > 0
    if (d.shadowMap > 0 && sun.shadow.mapSize.x !== d.shadowMap) {
      sun.shadow.mapSize.set(d.shadowMap, d.shadowMap)
      sun.shadow.map?.dispose()
      sun.shadow.map = null as unknown as THREE.WebGLRenderTarget
    }
    this.stage.resize()
  }

  /** A small note at the top of the screen that fades. */
  note(text: string): void {
    const n = document.createElement('div')
    n.className = 'blight-note'
    n.textContent = text
    n.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);padding:6px 12px;background:rgba(20,12,10,.85);color:#e4d3b0;font:13px Georgia,serif;border:1px solid #6e2a22;z-index:50;transition:opacity 1s;pointer-events:none'
    this.ctx.ui.append(n)
    setTimeout(() => { n.style.opacity = '0' }, 4000)
    setTimeout(() => n.remove(), 5200)
  }

  /** The Close-up Bench (?bench, or Extras later). */
  openBench(): void {
    if (this.bench) return
    this.leave()
    this.card.hidden = true
    this.bench = new Bench(this)
  }

  closeBench(): void {
    this.bench?.dispose()
    this.bench = null
    this.card.hidden = false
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
    const raw = this.clock.getDelta()
    const dt = Math.min(raw, 1 / 20)
    if (this.lost) return
    this.frames++
    if (this.world && !this.forced && this.slow.frame(raw * 1000, dt)) { // a tier forced with ?tier= stays put
      const lower = lowerTier(this.tierName)
      if (lower) this.setTier(lower, 'Lowered graphics to keep the game smooth')
    }
    const t0 = performance.now()
    const r = this.stage.renderer
    r.info.reset()
    const cam = this.stage.camera
    if (this.world) this.world.update(dt)
    else { cam.position.set(Math.sin(this.clock.elapsedTime * 0.05) * 20, 6, 30); cam.lookAt(0, 2, 0) }
    if (this.bench) { this.bench.update(dt); this.post.draw(this.bench.scene, this.bench.camera, { focus: this.bench.focus }) } else this.post.draw(this.stage.scene, cam)
    this.frameMs = performance.now() - t0
  }

  /** Free the whole app (only used by tests; leaving Blighthold reloads the page). */
  dispose(): void {
    this.closeBench()
    this.leave()
    this.stage.renderer.setAnimationLoop(null)
    this.post.dispose()
    castKtx2Off()
    this.card.remove()
  }
}
