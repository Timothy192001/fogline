// Controller menus on any screen (Xbox / PlayStation / any standard pad, on a computer or a phone): the D-pad or the
// left stick moves a highlight between the buttons of the menu showing, A presses it, B goes back (the menu's Back,
// Close or Resume), the right stick scrolls a long page, left / right change a slider. In play, the View button
// (Share on PlayStation) puts the highlight on the on-screen buttons (Holdfast's Plan, Roster and Research); B or View
// again gives the controller back to the game. One poll loop for the page's life, started in main.ts; menus need no
// changes. The rules (pad choice, directions, nearest button) are gamepad.ts's, tested there.
import { BUTTON, PAD, PAD_SHARE, isDown, navDir, navPick, navRepeat, pickPad, type NavDir } from './gamepad.ts'

/** Tim: what can take the highlight, and the buttons B presses (by data-a, then by their words). */
export const PADNAV = {
  clickable: 'button, [data-a], [role="button"], a[href], input, select',
  back: ['back', 'close', 'resume'],
  backWords: /^\s*(back|close|resume|done|cancel)\b/i,
  /** Right stick scroll speed (px a second at full push). */
  scroll: 900,
}

/** The latest controller state, for screens with their own pad controls (Holdfast's Plan mode). */
export interface PadFrame {
  /** Sticks after the dead zone (left x/y, right x/y), triggers 0..1. */
  lx: number; ly: number; rx: number; ry: number; lt: number; rt: number
  /** Buttons that went down this frame (BUTTON indices). */
  pressed: (b: number) => boolean
  /** The highlight is on a menu (true) or the screen's own controls have the pad. */
  menu: boolean
}

let frame: PadFrame | null = null
/** This frame's controller (null with none plugged in or not yet pressed). */
export function padFrame(): PadFrame | null { return frame }

function shown(el: HTMLElement): boolean {
  if (el.hidden || el.closest('[hidden]')) return false
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  return cs.display !== 'none' && cs.visibility !== 'hidden'
}

function usable(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return false
  if (el.closest('.touch')) return false // the phone's play buttons are the game's, not a menu's
  if (!shown(el)) return false
  const cs = getComputedStyle(el)
  return cs.pointerEvents !== 'none' && Number(cs.opacity) > 0.05
}

/** The buttons of `scope` the highlight can visit (outermost only: a [data-a] card holding a button counts once). */
function candidates(scope: HTMLElement): HTMLElement[] {
  const all = [...scope.querySelectorAll<HTMLElement>(PADNAV.clickable)].filter(usable)
  return all.filter((el) => !all.some((o) => o !== el && o.contains(el)))
}

function zIndex(el: HTMLElement): number { const z = Number(getComputedStyle(el).zIndex); return isFinite(z) ? z : 0 }

const rectOf = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }

function scrollerOf(el: HTMLElement | null, stop: HTMLElement): HTMLElement | null {
  for (let e = el; e && e !== stop.parentElement; e = e.parentElement) {
    const cs = getComputedStyle(e)
    if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2) return e
  }
  return null
}

/** Start the controller menus for everything under `root` (the page's #ui). */
export function startPadNav(root: HTMLElement): void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return
  let prev: boolean[] = []
  let focus: HTMLElement | null = null
  let lastScope: HTMLElement | null = null
  let hud = false
  let dir: NavDir | null = null
  let navT = 0
  let t0 = performance.now()
  let used = false

  const setFocus = (el: HTMLElement | null) => {
    if (focus && focus !== el) focus.classList.remove('pad-focus')
    focus = el
    if (!el) return
    el.classList.add('pad-focus')
    try { el.focus({ preventScroll: true }) } catch { /* not focusable */ }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  /** Where the highlight lives now: the top menu, else a screen's pad zone (Plan mode), else the HUD if asked. */
  const scopeNow = (): { el: HTMLElement; kind: 'menu' | 'zone' | 'hud' } | null => {
    const overlays = [...root.querySelectorAll<HTMLElement>('.overlay')].filter((o) => shown(o) && candidates(o).length > 0)
    if (overlays.length) {
      let top = overlays[0]
      for (const o of overlays) if (zIndex(o) >= zIndex(top)) top = o
      return { el: top, kind: 'menu' }
    }
    const zone = [...root.querySelectorAll<HTMLElement>('[data-padzone]')].filter((z) => shown(z) && candidates(z).length > 0).pop()
    if (zone) return { el: zone, kind: 'zone' }
    if (hud && candidates(root).length) return { el: root, kind: 'hud' }
    hud = false
    return null
  }

  const pressBack = (scope: HTMLElement): boolean => {
    const list = candidates(scope)
    const b = list.find((e) => PADNAV.back.includes(e.dataset.a ?? '')) ?? list.find((e) => PADNAV.backWords.test(e.textContent ?? ''))
    if (!b) return false
    b.click()
    return true
  }

  const step = () => {
    requestAnimationFrame(step)
    const now = performance.now()
    const dt = Math.min(0.1, (now - t0) / 1000)
    t0 = now
    const pad = pickPad(navigator.getGamepads?.() ?? [], PAD_SHARE.last)
    if (!pad) { frame = null; PAD_SHARE.menu = false; if (focus) setFocus(null); return }
    PAD_SHARE.last = pad.index
    const down = pad.buttons.map((b, i) => isDown(b, i))
    const was = prev // this frame's "before" (prev moves on at the end; padFrame() is read later in the frame)
    const edge = (b: number) => !!down[b] && !was[b]
    const anyEdge = down.some((d, i) => d && !was[i])
    const ax = (i: number) => pad.axes[i] ?? 0
    const lx = Math.abs(ax(0)) > PAD.dead ? ax(0) : 0, ly = Math.abs(ax(1)) > PAD.dead ? ax(1) : 0
    const rx = Math.abs(ax(2)) > PAD.dead ? ax(2) : 0, ry = Math.abs(ax(3)) > PAD.dead ? ax(3) : 0
    if (anyEdge || Math.hypot(lx, ly, rx, ry) > 0.5) used = true
    // in play: View brings the highlight to the screen's buttons (and takes it away again)
    const before = scopeNow()
    if (!before && edge(BUTTON.back)) hud = true
    else if (before?.kind === 'hud' && edge(BUTTON.back)) hud = false
    const scope = scopeNow()
    // a scope that has only just appeared takes no presses this frame (the press that opened it is not for it)
    const settled = !!scope && scope.el === lastScope
    lastScope = scope?.el ?? null
    PAD_SHARE.menu = scope?.kind === 'hud' || scope?.kind === 'zone'
    frame = { lx, ly, rx, ry, lt: pad.buttons[BUTTON.lt]?.value ?? 0, rt: pad.buttons[BUTTON.rt]?.value ?? 0, pressed: edge, menu: !!scope }
    if (!scope || !used) {
      if (focus) setFocus(null)
      prev = down
      return
    }
    const list = candidates(scope.el)
    // the first press on a menu only shows where the highlight is (it doesn't press anything)
    const fresh = !focus
    if (!focus || !list.includes(focus)) {
      const active = document.activeElement as HTMLElement | null
      setFocus(active && list.includes(active) ? active : list.find((e) => e.classList.contains('big') && !e.hasAttribute('disabled')) ?? list[0] ?? null)
    }
    if (settled && focus && !fresh) {
      // move: D-pad, or the left stick (not in a pad zone: there the stick is the screen's own)
      const d = navDir(down, scope.kind === 'zone' ? 0 : lx, scope.kind === 'zone' ? 0 : ly)
      const r = navRepeat(d, dir, navT, dt)
      dir = d; navT = r.timer
      if (r.move && d) {
        const range = focus instanceof HTMLInputElement && focus.type === 'range' ? focus : null
        if (range && (d === 'left' || d === 'right')) {
          if (d === 'left') range.stepDown(); else range.stepUp()
          range.dispatchEvent(new Event('input', { bubbles: true }))
          range.dispatchEvent(new Event('change', { bubbles: true }))
        } else {
          const others = list.filter((e) => e !== focus)
          const i = navPick(rectOf(focus), others.map(rectOf), d)
          if (i >= 0) setFocus(others[i])
        }
      }
      if (edge(BUTTON.a)) {
        const el = focus
        el.click()
        if (scope.kind === 'hud') hud = false // the button did its thing (opened a screen); the game has the pad back
      }
      if (edge(BUTTON.b) && !pressBack(scope.el) && scope.kind === 'hud') hud = false
      if (edge(BUTTON.start) && scope.kind === 'menu') pressBack(scope.el) // Menu closes a menu (Resume)
      // the right stick scrolls a long page
      if (ry) { const sc = scrollerOf(focus, scope.el); if (sc) sc.scrollTop += ry * PADNAV.scroll * dt }
    }
    prev = down
  }
  requestAnimationFrame(step)
}
