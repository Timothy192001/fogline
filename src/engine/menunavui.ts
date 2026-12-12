// Menus (plan Step 91.3): Back always goes back one screen. Esc, a right swipe from the left edge (phones), the
// phone's own Back button (a history entry is kept while a screen has somewhere to go back to) and controller B
// all press the top screen's back control (rules in menunav.ts). With a controller, the D-pad or left stick moves
// between a menu's controls and A presses the one in focus (left / right move a slider).
// The game calls `poll()` once a frame right after `input.read()`, so B never reaches the game as a crouch.
import { BACK, BACK_TARGETS, isBackSwipe, padEdge, pickBack, topIndex, type Touch0 } from './menunav.ts'
import { isDown, navDir, navPick, navRepeat, type NavDir } from './gamepad.ts'

const FOCUSABLE = 'button:not(:disabled), input[type=range], [data-row]'
const shown = (el: Element) => el.getClientRects().length > 0

export interface MenuNav {
  /** Is any menu screen open? */
  readonly open: boolean
  /** Go back one screen (as Esc / swipe / B do). False when the top screen has nowhere to go back to. */
  back(): boolean
  /** Controller: read the pad once a frame (seconds since the last). */
  poll(dt: number): void
}

export function startMenuNav(root: HTMLElement): MenuNav {
  let prev: boolean[] = []
  let dirLast: NavDir | null = null
  let dirT = 0
  let guard = false
  let swipe: Touch0 | null = null
  // a screen that redraws itself after a press (the day screen, the kit) loses focus: come back to the same place
  let lastEl: HTMLElement | null = null
  let lastIdx = 0

  const top = (): HTMLElement | null => {
    const els = [...root.querySelectorAll<HTMLElement>('.overlay')].filter((e) => !e.hidden && shown(e))
    const i = topIndex(els.map((e, order) => ({ z: Number(getComputedStyle(e).zIndex) || 0, order })))
    return i < 0 ? null : els[i]
  }
  const target = (): HTMLElement | null => {
    const t = top()
    if (!t) return null
    const lists = BACK_TARGETS.map((s) => [...t.querySelectorAll<HTMLElement>(s)])
    const [a, b] = pickBack(lists.map((l) => l.map((e) => shown(e) && !(e as HTMLButtonElement).disabled)))
    return a < 0 ? null : lists[a][b]
  }
  const back = (): boolean => {
    const b = target()
    if (!b) return false
    b.click()
    return true
  }

  // Esc: ahead of the game's own keys (capture), and only when there is somewhere to go back to
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat) return
    if (root.querySelector('.keycap.on')) return // Settings > Keys is waiting for a key: Esc cancels that instead
    if (back()) { e.preventDefault(); e.stopImmediatePropagation() }
  }, true)

  // phones: a quick right swipe from the left edge
  addEventListener('touchstart', (e) => {
    const t = e.touches[0]
    swipe = e.touches.length === 1 && top() ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null
  }, { capture: true, passive: true })
  addEventListener('touchend', (e) => {
    const t = e.changedTouches[0]
    if (swipe && t && isBackSwipe(swipe, { x: t.clientX, y: t.clientY, t: e.timeStamp })) back()
    swipe = null
  }, { capture: true, passive: true })

  // the phone's / browser's Back: one spare history entry while a screen can go back
  addEventListener('popstate', () => { guard = false; back() })

  const focusIn = (t: HTMLElement, dir: NavDir | null) => {
    const items = [...t.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(shown)
    if (!items.length) return
    const cur = document.activeElement as HTMLElement | null
    const at = cur && t.contains(cur) && items.includes(cur) ? cur : null
    if (at && at instanceof HTMLInputElement && at.type === 'range' && (dir === 'left' || dir === 'right')) {
      if (dir === 'left') at.stepDown(); else at.stepUp()
      at.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    let next = !at && lastEl && !lastEl.isConnected ? items[Math.min(lastIdx, items.length - 1)] : items[0]
    if (at && dir) {
      const r = (e: HTMLElement) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } }
      const i = navPick(r(at), items.map(r), dir)
      if (i < 0) return
      next = items[i]
    }
    for (const e of root.querySelectorAll('.pad-focus')) e.classList.remove('pad-focus')
    next.classList.add('pad-focus')
    lastEl = next; lastIdx = items.indexOf(next)
    next.focus({ preventScroll: true })
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  return {
    get open() { return !!top() },
    back,
    poll(dt) {
      const t = top()
      if (t && target() && !guard) { history.pushState({ foglineBack: true }, ''); guard = true }
      const pads = navigator.getGamepads?.() ?? []
      let pad: Gamepad | null = null
      for (const p of pads) if (p && p.connected) { pad = p; break }
      if (!pad) { prev = []; return }
      const down = pad.buttons.map((b, i) => isDown(b, i))
      const was = prev
      prev = down
      if (!t) { dirLast = null; return }
      if (padEdge(down, was, BACK.padBack)) { back(); return }
      const cur = document.activeElement as HTMLElement | null
      const inTop = !!cur && t.contains(cur) && cur.classList.contains('pad-focus') && shown(cur)
      if (padEdge(down, was, BACK.padPress)) { if (inTop) cur!.click(); else focusIn(t, null); return }
      const dir = navDir(down, pad.axes[0] ?? 0, pad.axes[1] ?? 0)
      const r = navRepeat(dir, dirLast, dirT, dt)
      dirLast = dir; dirT = r.timer
      if (r.move) focusIn(t, inTop ? dir : null)
    },
  }
}
