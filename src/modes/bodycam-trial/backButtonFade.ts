/**
 * Back button fade for the Bodycam Trial.
 *
 * The reference footage keeps the upper left of the picture empty while the
 * officer walks or sweeps the light (c_031, c_047): only the thin green box
 * and the white radio lines remain on screen. The trial's own Back button
 * sits there, so after one second of continuous walking or drag aiming
 * without pointer lock it fades out and stops taking hits. It returns within
 * half a second of the player stopping, at once on focus, and at once (with
 * no transition) under reduced motion.
 *
 * Everything here works on plain state and narrow structural types so it can
 * be tested without three or a page. The module in modules/backButtonFade.ts
 * only supplies the document lookups.
 *
 * Ownership: the host owns the button, its `hidden` flag (pointer lock),
 * Escape handling and the touch Reload button. This file only ever writes the
 * button's inline `opacity` and `pointer-events`, and only while the button
 * is not fully shown. At rest the original inline values are put back, so the
 * host's styling is untouched whenever the fade is idle and after disposal.
 */

export interface BackFadeTuning {
  /** Seconds of continuous movement before the fade starts. */
  holdSeconds: number
  /** Seconds a pause may last and still count as the same movement. This
   * bridges frames without a pointermove and the dip in speed when a walk
   * reverses direction, so the button does not flicker back. */
  graceSeconds: number
  fadeOutSeconds: number
  fadeInSeconds: number
  /** Ground speed in m/s that counts as walking. The host walks at 1.85 m/s
   * and eases velocity with exp(-13 t), so a released sprint (3.6 m/s) drops
   * below 0.5 m/s in about 0.15 s. */
  walkSpeed: number
  /** Combined yaw/pitch rate in rad/s that counts as aiming. */
  lookRate: number
  /** A larger single-frame turn is a teleport (e.g. being dragged to safety
   * after going down), not a drag. */
  lookJump: number
  /** Below this displayed opacity the button ignores pointer hits. */
  hitOpacity: number
}

export const BACK_FADE: Readonly<BackFadeTuning> = Object.freeze({
  holdSeconds: 1,
  graceSeconds: 0.1,
  fadeOutSeconds: 0.45,
  fadeInSeconds: 0.18,
  walkSpeed: 0.5,
  lookRate: 0.25,
  lookJump: 0.6,
  hitOpacity: 0.5,
})

/** Longest frame the controller will integrate (background tabs, hitches). */
const maxStep = 0.25

export interface FadeInput {
  /** Horizontal ground speed, m/s. */
  speed: number
  yaw: number
  pitch: number
  /** The player is off their feet; the host holds all movement. */
  down?: boolean
  /** Pointer lock is active (the host hides the button itself). */
  locked: boolean
  /** The button has focus. */
  focused: boolean
  reducedMotion: boolean
}

export interface FadeView {
  /** Displayed opacity, 0..1, already eased. */
  opacity: number
  /** Whether the button should take pointer hits. */
  interactive: boolean
  /** Fully shown: no style overrides are needed. */
  resting: boolean
}

const finite = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (x: number) => x * x * (3 - 2 * x)

/** Shortest signed difference between two angles, radians. */
export function angleDelta(from: number, to: number) {
  const tau = Math.PI * 2
  let d = (to - from) % tau
  if (d > Math.PI) d -= tau
  else if (d < -Math.PI) d += tau
  return d
}

export function createBackFade(tuning: Readonly<BackFadeTuning> = BACK_FADE) {
  /** Seconds of the current continuous movement. */
  let moving = 0
  /** Seconds since movement was last seen. */
  let idle = Infinity
  /** Linear fade progress, 1 = fully shown. */
  let shown = 1
  let lastYaw: number | undefined, lastPitch: number | undefined

  function view(): FadeView {
    const opacity = smooth(clamp01(shown))
    return { opacity, interactive: opacity >= tuning.hitOpacity, resting: shown >= 1 }
  }

  /** Show at once and forget the current movement. */
  function reveal(): FadeView {
    moving = 0
    idle = Infinity
    shown = 1
    return view()
  }

  function step(dtIn: number, input: FadeInput): FadeView {
    const dt = Math.min(maxStep, Math.max(0, finite(dtIn)))
    const yaw = finite(input.yaw, lastYaw ?? 0), pitch = finite(input.pitch, lastPitch ?? 0)
    let turn = 0
    if (lastYaw !== undefined && lastPitch !== undefined) {
      turn = Math.hypot(angleDelta(lastYaw, yaw), pitch - lastPitch)
    }
    lastYaw = yaw
    lastPitch = pitch

    // Locked look is mouse-look with the button already hidden by the host;
    // a focused button must stay readable. Neither counts toward a fade.
    if (input.locked || input.focused) return reveal()

    const down = input.down === true
    const walking = !down && finite(input.speed) >= tuning.walkSpeed
    const aiming = !down && dt > 0 && turn < tuning.lookJump && turn / dt >= tuning.lookRate
    if (walking || aiming) idle = 0
    else idle += dt
    if (idle > tuning.graceSeconds) moving = 0
    else moving += dt

    const hide = moving >= tuning.holdSeconds
    if (input.reducedMotion) shown = hide ? 0 : 1
    else if (hide) shown = Math.max(0, shown - dt / Math.max(1e-6, tuning.fadeOutSeconds))
    else shown = Math.min(1, shown + dt / Math.max(1e-6, tuning.fadeInSeconds))
    return view()
  }

  return {
    step,
    reveal,
    view,
    /** Forget the pose too, e.g. when a different button is adopted. */
    reset() {
      lastYaw = lastPitch = undefined
      return reveal()
    },
  }
}

export type BackFade = ReturnType<typeof createBackFade>

// ---------------------------------------------------------------------------
// Styles and the button, structurally typed so tests can pass plain objects.

export interface StyleLike {
  getPropertyValue(property: string): string
  getPropertyPriority(property: string): string
  setProperty(property: string, value: string, priority?: string): void
  removeProperty(property: string): string
}

/** The two inline properties this feature may write. */
export const OWNED_STYLES = ['opacity', 'pointer-events'] as const
type Owned = typeof OWNED_STYLES[number]

/**
 * Remembers the original inline values the first time it writes, and puts
 * them back (value and priority, or removes the property) on release.
 */
export function createStyleLease(style: StyleLike) {
  let saved: Map<Owned, { value: string; priority: string }> | undefined
  const written = new Map<Owned, string>()

  function write(property: Owned, value: string | undefined) {
    if (written.get(property) === value) return
    if (value === undefined) {
      const original = saved?.get(property)
      if (original?.value) style.setProperty(property, original.value, original.priority)
      else style.removeProperty(property)
      written.delete(property)
      return
    }
    style.setProperty(property, value)
    written.set(property, value)
  }

  function release() {
    if (!saved) return
    for (const property of OWNED_STYLES) {
      const original = saved.get(property)
      if (original?.value) style.setProperty(property, original.value, original.priority)
      else style.removeProperty(property)
    }
    saved = undefined
    written.clear()
  }

  function apply(view: FadeView) {
    if (view.resting) return release()
    saved ??= new Map(OWNED_STYLES.map(p => [p, {
      value: style.getPropertyValue(p), priority: style.getPropertyPriority(p),
    }]))
    write('opacity', view.opacity.toFixed(3))
    write('pointer-events', view.interactive ? undefined : 'none')
  }

  return {
    get active() { return saved !== undefined },
    apply,
    release,
  }
}

export interface ButtonLike {
  textContent: string | null
  hidden?: boolean
  isConnected?: boolean
  style: StyleLike
  addEventListener(type: 'focus', listener: () => void): void
  removeEventListener(type: 'focus', listener: () => void): void
}

export interface UiLike<B extends ButtonLike = ButtonLike> {
  querySelectorAll?(selector: 'button'): Iterable<B> | ArrayLike<B>
}

export const BACK_LABEL = 'Back'

/** The host's Back button in the trial UI, or undefined if it is absent. */
export function findBackButton<B extends ButtonLike>(ui: UiLike<B> | null | undefined): B | undefined {
  const found = ui?.querySelectorAll?.('button')
  if (!found) return undefined
  for (const button of Array.from(found)) {
    if (button?.textContent?.trim() === BACK_LABEL && button.isConnected !== false) return button
  }
  return undefined
}

export interface FadeEnv {
  /** Pointer lock is held by anything. */
  locked(): boolean
  /** The given button currently has focus. */
  focused(button: ButtonLike): boolean
}

export interface FadeHost {
  ui: UiLike | null | undefined
  reducedMotion: boolean
}

export interface FadePlayer {
  speed: number
  yaw: number
  pitch: number
  down?: boolean
}

/** Seconds between searches while the Back button is missing. */
export const SEARCH_INTERVAL = 0.5

/**
 * Glue between the controller, the button and the page. The trial host builds
 * its controls before module init, but the button may be missing (a future
 * host, a failed control bind) or replaced; that is tolerated and retried.
 */
export function bindBackFade(host: FadeHost, env: FadeEnv, tuning: Readonly<BackFadeTuning> = BACK_FADE) {
  const fade = createBackFade(tuning)
  let button: ButtonLike | undefined
  let lease: ReturnType<typeof createStyleLease> | undefined
  let searchIn = 0
  let disposed = false

  const onFocus = () => {
    if (!disposed) lease?.apply(fade.reveal())
  }

  function drop() {
    lease?.release()
    button?.removeEventListener('focus', onFocus)
    button = lease = undefined
  }

  function adopt() {
    const next = findBackButton(host.ui)
    if (!next) return false
    button = next
    lease = createStyleLease(next.style)
    next.addEventListener('focus', onFocus)
    fade.reset()
    return true
  }

  return {
    get button() { return button },
    attach() {
      if (disposed) return false
      if (button && button.isConnected !== false) return true
      drop()
      searchIn = SEARCH_INTERVAL
      return adopt()
    },
    update(dt: number, player: FadePlayer | null | undefined) {
      if (disposed) return
      if (button && button.isConnected === false) {
        // Replaced controls: look for the successor straight away.
        drop()
        searchIn = 0
      }
      if (!button) {
        searchIn -= Math.max(0, finite(dt))
        if (searchIn > 0) return
        searchIn = SEARCH_INTERVAL
        if (!adopt()) return
      }
      const b = button!
      const view = fade.step(dt, {
        speed: player?.speed ?? 0,
        yaw: player?.yaw ?? 0,
        pitch: player?.pitch ?? 0,
        down: player?.down,
        // The host sets `hidden` on pointer lock; read it, never write it.
        locked: env.locked() || b.hidden === true,
        focused: env.focused(b),
        reducedMotion: host.reducedMotion,
      })
      lease!.apply(view)
    },
    dispose() {
      if (disposed) return
      disposed = true
      drop()
    },
  }
}
