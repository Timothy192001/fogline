// Holdfast's page app (genre plan C1): one stage and one Input for the page's life (Input's listeners can't be
// removed), a title card, and the world you enter and leave. Test hook: window.holdfast.
import * as THREE from 'three'
import { createStage, type Stage } from '../../engine/stage.ts'
import { setGroundAniso } from './townplants.ts'
import { Input } from '../../engine/input.ts'
import { settings } from '../../engine/settings.ts'
import { setCheapShadows } from '../../engine/character.ts'
import { Post, POST } from '../../engine/post.ts'
import type { ModeHost } from '../../genre/placeholder.ts'
import { HoldfastWorld } from './world.ts'
import { HoldfastSound } from './soundui.ts'
import { GenreSlot } from '../../genre/save.ts'
import { HOLDFAST_SLOT, type HoldfastSave } from './campaign.ts'
import { HOLDFAST_DIFFICULTY, ONSLAUGHT, SWARMS, HORDE, onslaughtSize, hordeSize, type Difficulty } from './swarms.ts'
import { ARMS_BY_DAY } from './campaign.ts'
import { modernGun } from './arms.ts'

/** Tim: the Holdfast card's How to play lines (short). */
export const HOW_TO_PLAY = [
  '<b>Hold Ridgeway for 30 days.</b> Swarms come every few nights and from every side on day 30. Lose the Command Desk, or everyone, and it is over.',
  '<b>By day</b> search the town for food, medicine, ammo, materials and fuel, and people hiding. Clear a block of the dead and CLAIM it as an outpost.',
  '<b>Plan</b> (top left) places buildings and upgrades walls; tap a building, tap the ground, Build, then hold USE beside it (or give someone the Builder job).',
  '<b>Roster</b> gives everyone a job, picks a leader and trades. <b>Research</b> unlocks better walls, power, turrets and guns.',
  '<b>At night</b> the dead are faster and Nightrunners hunt in the open: keep to the light. Each dawn the day is saved.',
  '<b>Start on day</b> drops you into a later day with a seasoned colony and the guns to match, and a swarm every night that grows into the hundreds. The battle rifle, belt-fed MG and flamethrower arrive on days 10, 12 and 14.',
  '<b>Moving:</b> Shift runs, C crouches, hold C (or Z) to lie prone and crawl, and C while running slides. On a controller B does the same; on a phone, the ▾ button.',
  '<b>Controller:</b> left stick moves, right stick aims, RT fires, LT aims, X reloads, Y swaps gun, LB uses, RB throws, R3 melee. D-pad and A work the menus, B goes back, View reaches the Plan, Roster and Research buttons.',
]

/** Tim: the difficulty a new campaign starts on (the card remembers the last pick while the page is open). */
export const HOLDFAST_START = { difficulty: 'quiet' as Difficulty, startDay: 1, /** the big steps of the day picker's « » */ bigStep: 5 }

/** Tim: Holdfast's night look (Realism stage 15, B1); anything left out is the WW1 game's (engine/post.ts POST). */
export const HOLDFAST_POST: Partial<typeof POST> = {
  threshold: 0.62, // lamps and fires glow sooner
  bloom: 0.85,
  vignette: 0.38,
  grain: 0.03,
  grade: 0.18, // night look: shadows nearly neutral (the reference's darks are grey-green, not blue-green); warm light kept
  contrast: 0.2, // night look: dark, not crushed: the wood keeps some shape in the shadows
  sharpen: 0.3,
  ao: 0.75, // step 4: wider, deeper contact shade: trunk feet, rocks, wall bases, under cars
  aoRadius: 0.75,
  msaaMedium: true, // step 6: smoothed edges on a computer at Medium too (it was High only)
  fxaa: 1, // step 6: and on phones (no MSAA there) a cheap edge smoothing in the last pass
}

/** Step 4: softer shadow edges (PCF blurred over this many texels; three's PCFSoft ignores the radius). */
export const HOLDFAST_SHADOW = { radius: 3.5 }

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
  /** The day a new campaign starts on (1 = from the beginning). */
  private startDay = HOLDFAST_START.startDay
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
    if (this.tier !== 'low') { this.stage.renderer.shadowMap.type = THREE.PCFShadowMap; this.stage.sun.shadow.radius = HOLDFAST_SHADOW.radius }
    // step 6: ground textures stay sharp out to the distance (anisotropic filtering: as much as a computer's GPU allows, 4 on a phone)
    setGroundAniso(matchMedia('(pointer: coarse)').matches ? 4 : Math.min(16, this.stage.renderer.capabilities.getMaxAnisotropy()))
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
      if (a === 'day' && el?.dataset.n) { this.startDay = Math.max(1, Math.min(ONSLAUGHT.maxStartDay, this.startDay + Number(el.dataset.n))); this.confirmNew = false; this.drawCard() }
      if (a === 'new') {
        const s = this.slot.load()
        if (s && !s.over && !this.confirmNew) { this.confirmNew = true; this.drawCard(); return }
        this.slot.wipe(); this.confirmNew = false
        this.enter({ difficulty: this.pick, startDay: this.startDay })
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
    // keep the controller's highlight on the button that was pressed (the card is redrawn)
    const was = document.activeElement as HTMLElement | null
    const held = was && this.card.contains(was) ? `[data-a="${was.dataset.a ?? ''}"]${was.dataset.d ? `[data-d="${was.dataset.d}"]` : ''}${was.dataset.n ? `[data-n="${was.dataset.n}"]` : ''}` : null
    const s = this.slot.load()
    const live = s && !s.over ? s : null
    const diff = (Object.keys(HOLDFAST_DIFFICULTY) as Difficulty[]).map((d) => `<button data-a="diff" data-d="${d}" aria-pressed="${d === this.pick}" style="flex:1;min-height:44px${d === this.pick ? ';outline:2px solid #e8d8a8' : ''}">${HOLDFAST_DIFFICULTY[d].name}</button>`).join('')
    this.card.innerHTML = `<section class="panel menu"><h1>Holdfast</h1><p class="sub">Ridgeway, 2029. Build a town. Survive the swarms.</p>
      <div class="main">${live ? `<button class="big" data-a="continue">Continue: day ${live.colony.day}, ${HOLDFAST_DIFFICULTY[live.difficulty].name}</button>` : ''}
      <div style="display:flex;gap:6px" class="genre-diff">${diff}</div>
      <p class="sub" style="margin:2px 0">${this.pick === 'quiet' ? 'Smaller swarms, lighter upkeep.' : this.pick === 'hard' ? 'The town as it is.' : this.pick === 'horde' ? `A swarm every night from every side: ${hordeSize(this.startDay)} tonight, thousands by day 20, ${Math.round(hordeSize(SWARMS.finalDay) * HORDE.finalMul).toLocaleString()} on the last.` : 'Bigger swarms, prowlers from day 5, no radio warnings.'}</p>
      <div class="genre-startday" style="display:flex;gap:6px;align-items:center">
        <button data-a="day" data-n="-${HOLDFAST_START.bigStep}" aria-label="${HOLDFAST_START.bigStep} days earlier" style="min-height:44px;min-width:44px">«</button>
        <button data-a="day" data-n="-1" aria-label="A day earlier" style="min-height:44px;min-width:44px">‹</button>
        <span style="flex:1;text-align:center;font-weight:600">Start on day ${this.startDay}</span>
        <button data-a="day" data-n="1" aria-label="A day later" style="min-height:44px;min-width:44px">›</button>
        <button data-a="day" data-n="${HOLDFAST_START.bigStep}" aria-label="${HOLDFAST_START.bigStep} days later" style="min-height:44px;min-width:44px">»</button>
      </div>
      <p class="sub" style="margin:2px 0">${this.pick === 'horde' && this.startDay === 1 ? 'From the beginning: one survivor, a pistol, a fence, and the dead in their hundreds.' : this.startDay === 1 ? 'From the beginning: one survivor, a pistol, a fence.' : this.dayBlurb()}</p>
      <button ${live ? '' : 'class="big" '}data-a="new">${this.confirmNew ? 'Tap again: this ends the saved campaign' : `New campaign (${HOLDFAST_DIFFICULTY[this.pick].name}${this.startDay > 1 ? `, day ${this.startDay}` : ''})`}</button>
      <button data-a="how" style="min-height:44px">How to play</button>
      <button data-a="back" style="min-height:44px">Back to Fogline</button></div></section>`
    // How to play takes the card's place while it is open (a sideways phone has no room for both)
    if (this.how) this.card.innerHTML = `<section class="panel menu genre-how" style="max-height:92vh;overflow-y:auto"><h1>Holdfast</h1>
      <div style="text-align:left;font-size:14px;line-height:1.45">${HOW_TO_PLAY.map((l) => `<p style="margin:6px 0">${l}</p>`).join('')}</div>
      <div class="main"><button data-a="how" class="big" style="min-height:44px">Back</button></div></section>`
    if (held) this.card.querySelector<HTMLElement>(held)?.focus()
  }

  /** What starting on the picked day means: tonight's swarm, a swarm every night, and the guns you carry. */
  private dayBlurb(): string {
    const d = this.startDay
    const horde = this.pick === 'horde'
    const size = horde ? hordeSize(d) : Math.round(onslaughtSize(d) * HOLDFAST_DIFFICULTY[this.pick].swarmMul)
    const heavy = ARMS_BY_DAY.filter((a) => d >= a.day).map((a) => modernGun(a.gun).name.replace(/^./, (c) => c.toLowerCase()))
    const last = horde ? Math.round(hordeSize(SWARMS.finalDay) * HORDE.finalMul) : Math.round(onslaughtSize(SWARMS.finalDay) * SWARMS.finalMul * HOLDFAST_DIFFICULTY[this.pick].swarmMul)
    return `A seasoned colony. A swarm of about ${size} tonight and every night after, growing to ${last} on day 30.${heavy.length ? ` You carry the ${heavy.join(', the ')}.` : ' Heavier guns arrive from day 10.'}`
  }

  private onResize = (): void => this.stage.resize()

  /** Into Ridgeway: a saved campaign, or a new one (default Hard: the perf and memory checks call enter()). */
  enter(start: { save?: HoldfastSave; difficulty?: Difficulty; startDay?: number } = {}): void {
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
