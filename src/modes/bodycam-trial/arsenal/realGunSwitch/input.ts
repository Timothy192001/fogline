import { codeTable, resolveKeys } from '../../../../engine/keymap.ts'

function typing(target: EventTarget | null) {
  return target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest('input,textarea,select,[role="textbox"]'))
}

function shortcut(e: KeyboardEvent | MouseEvent) {
  return e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey ||
    typing(e.target) || typing(document.activeElement)
}

/** Called on the first tick, after the host has added its controls. */
export function bindSwap(ui: HTMLElement, saved: Parameters<typeof resolveKeys>[0],
  select: (slot: number, direction: number) => void) {
  const keys = codeTable(resolveKeys(saved))
  const listeners = new AbortController()
  const { signal } = listeners
  window.addEventListener('keydown', e => {
    if (e.repeat || e.isComposing || shortcut(e)) return
    const actions = keys.get(e.code)
    const slot = /^Digit[1-4]$/.test(e.code) ? Number(e.code[5]) : 0
    if (!actions?.includes('swap') && !(slot >= 3 && !actions)) return
    e.preventDefault()
    select(slot, 1)
  }, { signal })
  let wheelAt = -Infinity
  window.addEventListener('wheel', e => {
    if (!e.deltaY || shortcut(e) || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
    e.preventDefault()
    // One selection per trackpad gesture, including the inertial tail.
    if (e.timeStamp - wheelAt > 140) select(0, Math.sign(e.deltaY))
    wheelAt = e.timeStamp
  }, { signal, passive: false })

  const reload = Array.from(ui.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Reload')
  if (!reload) return () => listeners.abort()
  const touch = reload.style.touchAction
  const description = reload.getAttribute('aria-description')
  reload.style.touchAction = 'none'
  reload.setAttribute('aria-description', 'Tap to reload. Swipe left or right to change weapon.')
  let pointer: number | undefined, x = 0, y = 0, swipe = 0, suppress = false
  reload.addEventListener('pointerdown', e => {
    if (e.button || pointer !== undefined) return
    pointer = e.pointerId
    suppress = false
    swipe = 0
    x = e.clientX
    y = e.clientY
    if (reload.hasPointerCapture(pointer) || !e.isTrusted) return
    reload.setPointerCapture(pointer)
  }, { signal })
  function track(e: PointerEvent) {
    if (e.pointerId !== pointer || swipe) return
    const dx = e.clientX - x
    if (Math.abs(dx) >= 24 && Math.abs(dx) > Math.abs(e.clientY - y) * 1.4) swipe = -Math.sign(dx)
  }
  reload.addEventListener('pointermove', track, { signal })
  reload.addEventListener('pointerup', e => {
    if (e.pointerId !== pointer) return
    track(e)
    pointer = undefined
    if (!swipe) return
    e.preventDefault()
    suppress = true
    select(0, swipe)
  }, { signal })
  function reset() { pointer = undefined }
  reload.addEventListener('pointercancel', reset, { signal })
  reload.addEventListener('lostpointercapture', reset, { signal })
  window.addEventListener('blur', reset, { signal })
  // A captured swipe may still generate a click. Preserve keyboard/AT
  // activation (detail zero), and clear suppression on the next press.
  reload.addEventListener('click', e => {
    if (!suppress || !e.detail) return
    suppress = false
    e.preventDefault()
    e.stopImmediatePropagation()
  }, { capture: true, signal })
  return () => {
    listeners.abort()
    reload.style.touchAction = touch
    if (description === null) reload.removeAttribute('aria-description')
    else reload.setAttribute('aria-description', description)
  }
}
