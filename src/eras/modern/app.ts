// Holdfast's page app (genre plan C1): one stage and one Input for the page's life (Input's listeners can't be
// removed), a title card, and the world you enter and leave. Test hook: window.holdfast.
import * as THREE from 'three'
import { createStage, type Stage } from '../../engine/stage.ts'
import { Input } from '../../engine/input.ts'
import { settings } from '../../engine/settings.ts'
import { setCheapShadows } from '../../engine/character.ts'
import { Post, POST } from '../../engine/post.ts'
import type { ModeHost } from '../../genre/placeholder.ts'
import { HoldfastWorld } from './world.ts'
import { HoldfastSound } from './soundui.ts'
import { GenreSlot } from '../../genre/save.ts'
import { HOLDFAST_SLOT, type HoldfastSave } from './campaign.ts'
import { HOLDFAST_DIFFICULTY, type Difficulty } from './swarms.ts'

/** Tim: the Holdfast card's How to play lines (short). */
export const HOW_TO_PLAY = [
  '<b>Hold Ridgeway for 30 days.</b> Swarms come every few nights and from every side on day 30. Lose the Command Desk, or everyone, and it is over.',
  '<b>By day</b> search the town for food, medicine, ammo, materials and fuel, and people hiding. Clear a block of the dead and CLAIM it as an outpost.',
  '<b>Plan</b> (top left) places buildings and upgrades walls; tap a building, tap the ground, Build, then hold USE beside it (or give someone the Builder job).',
  '<b>Roster</b> gives everyone a job, picks a leader and trades. <b>Research</b> unlocks better walls, power, turrets and guns.',
  '<b>At night</b> the dead are faster and Nightrunners hunt in the open: keep to the light. Each dawn the day is saved.',
]

/** Tim: the difficulty a new campaign starts on (the card remembers the last pick while the page is open). */
export const HOLDFAST_START = { difficulty: 'quiet' as Difficulty }

/** Tim: Holdfast's night look (Realism stage 15, B1); anything left out is the WW1 game's (engine/post.ts POST). */
export const HOLDFAST_POST: Partial<typeof POST> = {
  threshold: 0.62, // lamps and fires glow sooner
  bloom: 0.85,
  vignette: 0.38,
  grain: 0.03,
  grade: 0.5, // shadows to cold blue-green, warm light kept
  contrast: 0.32, // black blacks
  sharpen: 0.3,
}

export class HoldfastApp {
  readonly stage: Stage
  /** Realism stage 15 (B1): glow round fires and lamps, a blue-green night grade, black blacks, edge darkening. */
  readonly post: Post
  readonly input: Input
  world: HoldfastWorld | null = null
  private card: HTMLElement
  private clock = new THREE.Clock()
  frames = 0
  frameMs = 0
  readonly tier: 'low' | 'medium' | 'high'

  readonly host: ModeHost
  /** G1: Holdfast's sound (code-made, one for the page's life). */
  readonly sound = new HoldfastSound()
  /** C17: the campaign save (fogline.holdfast.v1). */
  readonly slot: GenreSlot<HoldfastSave>
  private pick: Difficulty = HOLDFAST_START.difficulty
  private confirmNew = false
  private how = false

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
    this.post = new Post(this.stage.renderer, () => this.tier)
    this.post.tune = { ...POST, ...HOLDFAST_POST }
    this.card = document.createElement('div')
    this.card.className = 'overlay title'
    let store: Storage | null = null
    try { store = localStorage } catch { /* blocked: SafeStore keeps it in memory */ }
    this.slot = new GenreSlot(HOLDFAST_SLOT, store ?? { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    this.card.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
      const a = el?.dataset.a
      if (a === 'continue') { const s = this.slot.load(); if (s && !s.over) this.enter({ save: s }) }
      if (a === 'diff' && el?.dataset.d) { this.pick = el.dataset.d as Difficulty; this.confirmNew = false; this.drawCard() }
      if (a === 'new') {
        const s = this.slot.load()
        if (s && !s.over && !this.confirmNew) { this.confirmNew = true; this.drawCard(); return }
        this.slot.wipe(); this.confirmNew = false
        this.enter({ difficulty: this.pick })
      }
      if (a === 'how') { this.how = !this.how; this.drawCard() }
      if (a === 'back') host.quit()
    })
    this.drawCard()
    host.ui.append(this.card)
    addEventListener('resize', this.onResize)
    this.stage.resize()
    this.stage.renderer.setAnimationLoop(() => this.frame())
  }

  /** The title card: Continue (a saved campaign), or a new one on Quiet, Hard or Dire. */
  private drawCard(): void {
    const s = this.slot.load()
    const live = s && !s.over ? s : null
    const diff = (Object.keys(HOLDFAST_DIFFICULTY) as Difficulty[]).map((d) => `<button data-a="diff" data-d="${d}" aria-pressed="${d === this.pick}" style="flex:1;min-height:44px${d === this.pick ? ';outline:2px solid #e8d8a8' : ''}">${HOLDFAST_DIFFICULTY[d].name}</button>`).join('')
    this.card.innerHTML = `<section class="panel menu"><h1>Holdfast</h1><p class="sub">Ridgeway, 2029. Build a town. Survive the swarms.</p>
      <div class="main">${live ? `<button class="big" data-a="continue">Continue: day ${live.colony.day}, ${HOLDFAST_DIFFICULTY[live.difficulty].name}</button>` : ''}
      <div style="display:flex;gap:6px" class="genre-diff">${diff}</div>
      <p class="sub" style="margin:2px 0">${this.pick === 'quiet' ? 'Smaller swarms, lighter upkeep.' : this.pick === 'hard' ? 'The town as it is.' : 'Bigger swarms, prowlers from day 5, no radio warnings.'}</p>
      <button ${live ? '' : 'class="big" '}data-a="new">${this.confirmNew ? 'Tap again: this ends the saved campaign' : `New campaign (${HOLDFAST_DIFFICULTY[this.pick].name})`}</button>
      <button data-a="how" style="min-height:44px">How to play</button>
      <button data-a="back" style="min-height:44px">Back to Fogline</button></div></section>`
    // How to play takes the card's place while it is open (a sideways phone has no room for both)
    if (this.how) this.card.innerHTML = `<section class="panel menu genre-how" style="max-height:92vh;overflow-y:auto"><h1>Holdfast</h1>
      <div style="text-align:left;font-size:14px;line-height:1.45">${HOW_TO_PLAY.map((l) => `<p style="margin:6px 0">${l}</p>`).join('')}</div>
      <div class="main"><button data-a="how" class="big" style="min-height:44px">Back</button></div></section>`
  }

  private onResize = (): void => this.stage.resize()

  /** Into Ridgeway: a saved campaign, or a new one (default Hard: the perf and memory checks call enter()). */
  enter(start: { save?: HoldfastSave; difficulty?: Difficulty } = {}): void {
    if (this.world) return
    this.card.hidden = true
    this.world = new HoldfastWorld(this, start)
  }

  /** Back to the Holdfast card; everything the world made is freed. */
  leave(): void {
    if (!this.world) return
    this.world.dispose()
    this.world = null
    this.confirmNew = false
    this.drawCard()
    this.card.hidden = false
  }

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 1 / 20)
    this.frames++
    const t0 = performance.now()
    const cam = this.stage.camera
    if (this.world) this.world.update(dt)
    else { cam.position.set(Math.sin(this.clock.elapsedTime * 0.05) * 20, 8, 30); cam.lookAt(0, 1, 0) }
    const view = this.world?.renderCamera ?? cam
    this.post.camera = (view as THREE.PerspectiveCamera).isPerspectiveCamera ? view as THREE.PerspectiveCamera : undefined
    this.post.render(() => this.stage.renderer.render(this.stage.scene, view), dt)
    this.frameMs = performance.now() - t0
  }

  dispose(): void {
    this.leave()
    this.stage.renderer.setAnimationLoop(null)
    this.post.dispose()
    removeEventListener('resize', this.onResize)
    this.card.remove()
  }
}
