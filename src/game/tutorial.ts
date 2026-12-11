// First-time tips (plan Step 18): the first games of Hold the Line show five short lines (move, aim and fire,
// reload, use, melee) when each is useful. Small, low in the middle, never over the crosshair; each fades
// after a few seconds or as soon as you do the thing. Shown once ever (saved); How to play can bring them back.
import { nextTip, tipText, TIP, type Did, type TipCtx, type TipId } from './rules/tips.ts'
import { gameSave } from './save.ts'
import { bus } from './events.ts'
import { keyName, resolveKeys } from '../engine/keymap.ts'
import { PAD_NAMES } from '../engine/gamepad.ts'
import { settings } from '../engine/settings.ts'
import type { Input, Controls } from '../engine/input.ts'

export class Tutorial {
  /** Off in automated tests (?test) and once every tip has been seen. */
  enabled = true
  private el: HTMLElement
  private did: Did = {}
  private showing: TipId | null = null
  private showT = 0
  private gapT = 0
  private t = 0
  private moved = 0

  constructor(ui: HTMLElement, private input: Input) {
    this.el = document.createElement('div')
    this.el.className = 'coach'
    ui.append(this.el)
    bus.on('shotFired', () => { this.did.fire = true })
  }

  /** Has the player still to see this tip? */
  pending(id: TipId): boolean { return this.enabled && !gameSave().data.tipsDone.includes(id) }

  /** A new game: the clock restarts (what was done in an earlier game stays saved). */
  reset(): void { this.did = {}; this.t = 0; this.moved = 0; this.hide() }

  update(dt: number, c: Controls | null, ctx: Omit<TipCtx, 't'>): void {
    if (!this.enabled) return
    this.t += dt
    if (c) {
      this.moved += Math.hypot(c.moveX, c.moveY) * dt
      if (this.moved > 1.2) this.did.move = true
      if (c.reload) this.did.reload = true
      if (c.use) this.did.use = true
      if (c.melee) this.did.melee = true
    }
    const done = gameSave().data.tipsDone
    if (this.showing) {
      this.showT += dt
      if (this.did[this.showing] || this.showT > TIP.show) this.finish()
      return
    }
    if (this.gapT > 0) { this.gapT -= dt; return }
    const id = nextTip({ ...ctx, t: this.t }, done, this.did)
    if (id) this.show(id)
  }

  private show(id: TipId): void {
    this.showing = id
    this.showT = 0
    this.el.textContent = tipText(id, this.names())
    this.el.classList.add('on')
  }

  private finish(): void {
    const id = this.showing
    if (!id) return
    const s = gameSave()
    if (!s.data.tipsDone.includes(id)) s.update({ tipsDone: [...s.data.tipsDone, id] })
    this.hide()
    this.gapT = TIP.gap
  }

  private hide(): void { this.showing = null; this.el.classList.remove('on') }

  /** Showing right now (tests, debug). */
  get current(): TipId | null { return this.showing }

  private names() {
    const d = this.input.device
    if (d === 'pad') return { device: d, move: 'Left stick', aim: PAD_NAMES.aim, fire: PAD_NAMES.fire, reload: PAD_NAMES.reload, use: PAD_NAMES.use, melee: `${PAD_NAMES.melee} (right stick click)`, sprint: PAD_NAMES.sprint }
    const k = resolveKeys(settings.keys)
    const move = [k.forward, k.left, k.back, k.right].map(keyName).join('')
    return { device: d, move, aim: 'Right click', fire: 'Left click', reload: keyName(k.reload), use: keyName(k.use), melee: keyName(k.melee), sprint: keyName(k.sprint) }
  }
}

/** How to play > Show the tips again. */
export function replayTips(): void { gameSave().update({ tipsDone: [] }) }
