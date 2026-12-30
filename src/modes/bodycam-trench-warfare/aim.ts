// Pointing the rifle, layered over the Bodycam Trial's controls (walk, run,
// look, fire, reload, Back). No new buttons: hold the right mouse button, or
// on a phone press and hold on the look side of the screen; a quick tap there
// still fires, as in the trial.
import type { Settings } from '../../engine/settings.ts'

export const AIM_PRESS = {
  /** A touch held this long (s) without travelling further than `slop` (CSS px) points the rifle. */
  hold: 0.28,
  slop: 14,
} as const

/** Is a touch that has been down `seconds` and moved `travel` px a long press? */
export function isLongPress(seconds: number, travel: number): boolean {
  return seconds >= AIM_PRESS.hold && travel <= AIM_PRESS.slop
}

export function bindAim(canvas: HTMLCanvasElement, settings: Settings, set: (aiming: boolean) => void) {
  const listeners = new AbortController()
  const { signal } = listeners
  let mouse = false
  let press: { id: number; x: number; y: number; travel: number; timer: ReturnType<typeof setTimeout>; on: boolean } | undefined
  const update = () => set(mouse || !!press?.on)
  const endPress = () => {
    if (press) clearTimeout(press.timer)
    press = undefined
  }

  canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal })
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') {
      if (e.button === 2) { mouse = true; update() }
      return
    }
    // The stick half moves; only a press on the look half can point the rifle.
    const lookSide = (e.clientX < canvas.clientWidth / 2) === settings.stickRight
    if (!lookSide || press) return
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0, on: false, timer: setTimeout(() => {
      if (press === p && isLongPress(AIM_PRESS.hold, p.travel)) { p.on = true; update() }
    }, AIM_PRESS.hold * 1000) }
    press = p
  }, { signal })
  canvas.addEventListener('pointermove', e => {
    if (press?.id !== e.pointerId) return
    press.travel += Math.hypot(e.clientX - press.x, e.clientY - press.y)
    press.x = e.clientX
    press.y = e.clientY
  }, { signal })
  const release = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (e.button === 2 || e.type !== 'pointerup') { mouse = false; update() }
      return
    }
    if (press?.id === e.pointerId) { endPress(); update() }
  }
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, release, { signal })
  // Pointer lock delivers the release to the document, not always to the canvas.
  document.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 2) { mouse = false; update() } }, { signal })
  window.addEventListener('blur', () => { mouse = false; endPress(); update() }, { signal })

  return {
    dispose() {
      endPress()
      listeners.abort()
      set(false)
    },
  }
}
