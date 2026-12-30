import assert from 'node:assert/strict'
import {
  BACK_FADE, SEARCH_INTERVAL, angleDelta, bindBackFade, createBackFade, createStyleLease, findBackButton,
  type ButtonLike, type FadeInput, type StyleLike,
} from './backButtonFade.ts'

const frame = 1 / 60
const still: FadeInput = { speed: 0, yaw: 0, pitch: 0, locked: false, focused: false, reducedMotion: false }

/** Run `seconds` of frames, returning the last view and the time at which `until` first held. */
function run(fade: ReturnType<typeof createBackFade>, seconds: number,
  input: (t: number) => Partial<FadeInput>, until?: (opacity: number) => boolean) {
  let view = fade.view(), at: number | undefined
  const frames = Math.round(seconds / frame)
  for (let i = 1; i <= frames; i++) {
    const t = i * frame
    view = fade.step(frame, { ...still, ...input(t) })
    if (at === undefined && until?.(view.opacity)) at = t
  }
  return { view, at }
}

// The host's own velocity easing toward zero once keys are released.
const released = (from: number) => (t: number) => ({ speed: from * Math.exp(-13 * t) })

// --- angles ---------------------------------------------------------------
assert.ok(Math.abs(angleDelta(3.1, -3.1) - (2 * Math.PI - 6.2)) < 1e-9)
assert.ok(Math.abs(angleDelta(0, 0.3) - 0.3) < 1e-12)
assert.ok(Math.abs(angleDelta(100 * Math.PI, 100 * Math.PI + 0.1) - 0.1) < 1e-9)

// --- walking timing ---------------------------------------------------------
{
  const fade = createBackFade()
  // Under a second of walking leaves the button fully shown and clickable.
  let r = run(fade, 0.95, () => ({ speed: 1.85 }))
  assert.equal(r.view.opacity, 1)
  assert.equal(r.view.interactive, true)
  assert.equal(r.view.resting, true)
  // The fade starts after one continuous second and finishes shortly after.
  r = run(fade, 0.1, () => ({ speed: 1.85 }))
  assert.ok(r.view.opacity < 1 && r.view.opacity > 0.9, `fading ${r.view.opacity}`)
  r = run(fade, BACK_FADE.fadeOutSeconds, () => ({ speed: 1.85 }))
  assert.equal(r.view.opacity, 0)
  assert.equal(r.view.interactive, false, 'invisible button must not take hits')
  assert.equal(r.view.resting, false)
  // Stay hidden while walking continues.
  r = run(fade, 5, () => ({ speed: 1.85 }))
  assert.equal(r.view.opacity, 0)

  // Released walk: fully restored within half a second, hit testing back first.
  const back = run(fade, 1, released(1.85), o => o >= 1)
  assert.ok(back.at !== undefined && back.at <= 0.5, `walk restore at ${back.at}`)
  assert.equal(back.view.interactive, true)
  assert.equal(back.view.resting, true)
}
{
  // A released sprint decays slowest; it must still restore within 0.5 s.
  const fade = createBackFade()
  run(fade, 3, () => ({ speed: 3.6 }))
  assert.equal(fade.view().opacity, 0)
  const back = run(fade, 1, released(3.6), o => o >= 1)
  assert.ok(back.at !== undefined && back.at <= 0.5, `sprint restore at ${back.at}`)
  // Hit testing returns as soon as the button is half visible again.
  const fade2 = createBackFade()
  run(fade2, 3, () => ({ speed: 3.6 }))
  const hits = run(fade2, 1, released(3.6), () => fade2.view().interactive)
  assert.ok(hits.at !== undefined && hits.at < back.at!, 'clickable before fully opaque')
}
{
  // Stop-start walking never accumulates to a fade.
  const fade = createBackFade()
  const r = run(fade, 6, t => ({ speed: (t % 0.9) < 0.6 ? 1.85 : 0 }))
  assert.equal(r.view.opacity, 1)
}
{
  // A reversal dips through zero speed briefly; it is the same walk.
  const fade = createBackFade()
  const r = run(fade, 1.3, t => ({ speed: Math.abs(t - 0.5) < 0.04 ? 0.1 : 1.85 }))
  assert.ok(r.view.opacity < 1, 'reversal kept the hold timer running')
}
{
  // Slow creeping (a stick barely nudged) is not walking.
  const fade = createBackFade()
  assert.equal(run(fade, 3, () => ({ speed: 0.3 })).view.opacity, 1)
}

// --- drag aiming ------------------------------------------------------------
{
  const fade = createBackFade()
  // A steady 1 rad/s drag, with pointermove missing on every other frame.
  const drag = (t: number) => {
    const f = Math.round(t / frame)
    return { yaw: -(f - (f % 2)) * frame }
  }
  let r = run(fade, 0.9, drag)
  assert.equal(r.view.opacity, 1)
  r = run(fade, 1, t => drag(t + 0.9))
  assert.ok(r.view.opacity < 0.5 && !r.view.interactive, `drag fade ${r.view.opacity}`)
  // Letting go: restored within half a second.
  const { yaw } = drag(1.9)
  const back = run(fade, 1, () => ({ yaw }), o => o >= 1)
  assert.ok(back.at !== undefined && back.at <= 0.5, `drag restore at ${back.at}`)
}
{
  // Pitch only drags count, and yaw wrap-around is not a jump.
  const fade = createBackFade()
  assert.ok(run(fade, 2, t => ({ pitch: -0.6 + 0.5 * t })).view.opacity < 1)
  const wrap = createBackFade()
  assert.ok(run(wrap, 2, t => ({ yaw: Math.PI - 0.01 + t * 0.8 })).view.opacity < 1)
}
{
  // Tiny tremor and one-frame teleports (rescued after going down) are not aiming.
  const fade = createBackFade()
  assert.equal(run(fade, 3, t => ({ yaw: 0.002 * Math.sin(t * 40) })).view.opacity, 1)
  assert.equal(run(fade, 3, t => ({ yaw: Math.floor(t / 0.3) % 2 ? 2 : 0 })).view.opacity, 1)
}
{
  // Down: the host holds movement; drifting state does not hide the button.
  const fade = createBackFade()
  assert.equal(run(fade, 3, t => ({ down: true, speed: 2, yaw: t })).view.opacity, 1)
}

// --- pointer lock and focus ---------------------------------------------------
{
  // Locked mouse-look and walking never fade; the host hides the button itself.
  const fade = createBackFade()
  assert.equal(run(fade, 3, t => ({ locked: true, speed: 1.85, yaw: t * 2 })).view.opacity, 1)
  // Lock arriving mid-fade snaps the state back so unlock shows it at once.
  run(fade, 1.3, () => ({ speed: 1.85 }))
  assert.ok(fade.view().opacity < 1)
  assert.equal(fade.step(frame, { ...still, locked: true, speed: 1.85 }).opacity, 1)
  // After unlock the hold timer starts from zero.
  assert.equal(run(fade, 0.9, () => ({ speed: 1.85 })).view.opacity, 1)
}
{
  // Focus restores immediately, whatever the movement, and holds while focused.
  const fade = createBackFade()
  run(fade, 2, () => ({ speed: 1.85 }))
  assert.equal(fade.view().opacity, 0)
  const v = fade.step(frame, { ...still, speed: 1.85, focused: true })
  assert.deepEqual(v, { opacity: 1, interactive: true, resting: true })
  assert.equal(run(fade, 3, () => ({ speed: 1.85, focused: true })).view.opacity, 1)
  // Blur: a fresh second of movement is needed.
  assert.equal(run(fade, 0.9, () => ({ speed: 1.85 })).view.opacity, 1)
  assert.equal(fade.reveal().opacity, 1)
}

// --- reduced motion -------------------------------------------------------------
{
  const fade = createBackFade()
  const seen = new Set<number>()
  run(fade, 3, () => ({ speed: 1.85, reducedMotion: true }), o => (seen.add(o), false))
  run(fade, 1, () => ({ reducedMotion: true }), o => (seen.add(o), false))
  assert.deepEqual([...seen].sort(), [0, 1], 'no intermediate opacities')
  // Still honours the hold and restore timing.
  const again = createBackFade()
  assert.equal(run(again, 0.95, () => ({ speed: 1.85, reducedMotion: true })).view.opacity, 1)
  run(again, 0.2, () => ({ speed: 1.85, reducedMotion: true }))
  assert.equal(again.view().opacity, 0)
  const back = run(again, 1, () => ({ reducedMotion: true }), o => o >= 1)
  assert.ok(back.at! <= BACK_FADE.graceSeconds + 2 * frame)
}

// --- robustness -------------------------------------------------------------------
{
  const fade = createBackFade()
  for (const bad of [NaN, Infinity, -1]) {
    const v = fade.step(bad, { ...still, speed: NaN, yaw: NaN, pitch: Infinity })
    assert.equal(v.opacity, 1)
  }
  // A single long hitch is clamped and does not count as a second of movement.
  assert.equal(fade.step(5, { ...still, speed: 2 }).opacity, 1)
}

// --- styles -------------------------------------------------------------------------
class FakeStyle implements StyleLike {
  props = new Map<string, { value: string; priority: string }>()
  writes = 0
  getPropertyValue(p: string) { return this.props.get(p)?.value ?? '' }
  getPropertyPriority(p: string) { return this.props.get(p)?.priority ?? '' }
  setProperty(p: string, value: string, priority = '') { this.writes++; this.props.set(p, { value, priority }) }
  removeProperty(p: string) { const v = this.getPropertyValue(p); this.props.delete(p); return v }
}
{
  const style = new FakeStyle()
  style.setProperty('opacity', '0.9', 'important')
  style.setProperty('color', '#fff9')
  const lease = createStyleLease(style)
  lease.apply({ opacity: 1, interactive: true, resting: true })
  assert.equal(lease.active, false)
  assert.equal(style.getPropertyValue('opacity'), '0.9', 'resting writes nothing')
  lease.apply({ opacity: 0.25, interactive: false, resting: false })
  assert.equal(style.getPropertyValue('opacity'), '0.250')
  assert.equal(style.getPropertyValue('pointer-events'), 'none')
  const writes = style.writes
  lease.apply({ opacity: 0.25, interactive: false, resting: false })
  assert.equal(style.writes, writes, 'unchanged frames do not touch the style')
  lease.apply({ opacity: 0.6, interactive: true, resting: false })
  assert.equal(style.getPropertyValue('pointer-events'), '', 'hits back as it reappears')
  lease.release()
  assert.equal(style.getPropertyValue('opacity'), '0.9')
  assert.equal(style.getPropertyPriority('opacity'), 'important')
  assert.equal(style.props.has('pointer-events'), false)
  assert.equal(style.getPropertyValue('color'), '#fff9')
  lease.release()
}

// --- binding with plain objects ----------------------------------------------------------
class FakeButton implements ButtonLike {
  style = new FakeStyle()
  hidden = false
  isConnected = true
  listeners = new Set<() => void>()
  textContent: string | null
  constructor(text: string | null) { this.textContent = text }
  addEventListener(_: 'focus', fn: () => void) { this.listeners.add(fn) }
  removeEventListener(_: 'focus', fn: () => void) { this.listeners.delete(fn) }
  focus() { for (const fn of [...this.listeners]) fn() }
}
const fakeUi = (buttons: FakeButton[]) => ({ querySelectorAll: () => buttons })

{
  assert.equal(findBackButton(undefined), undefined)
  assert.equal(findBackButton(null), undefined)
  assert.equal(findBackButton({}), undefined)
  const reload = new FakeButton('Reload'), back = new FakeButton(' Back ')
  assert.equal(findBackButton(fakeUi([reload, back])), back)
  assert.equal(findBackButton(fakeUi([reload])), undefined)
  back.isConnected = false
  assert.equal(findBackButton(fakeUi([back])), undefined)
}
{
  // Full binding: fade, focus, lock via the host's hidden flag, disposal.
  const reload = new FakeButton('Reload'), back = new FakeButton('Back')
  reload.hidden = true
  let locked = false, focused: ButtonLike | undefined
  const fade = bindBackFade({ ui: fakeUi([reload, back]), reducedMotion: false },
    { locked: () => locked, focused: b => b === focused })
  assert.equal(fade.attach(), true)
  assert.equal(fade.button, back)
  const walk = { speed: 1.85, yaw: 0, pitch: 0 }
  for (let i = 0; i < 120; i++) fade.update(frame, walk)
  assert.equal(back.style.getPropertyValue('opacity'), '0.000')
  assert.equal(back.style.getPropertyValue('pointer-events'), 'none')
  assert.equal(back.hidden, false, 'hidden flag left to the host')
  assert.equal(reload.style.props.size, 0, 'Reload button untouched')
  assert.equal(reload.hidden, true)

  // Keyboard focus: shown at once, styles handed back before the next frame.
  focused = back
  back.focus()
  assert.equal(back.style.props.size, 0)
  for (let i = 0; i < 120; i++) fade.update(frame, walk)
  assert.equal(back.style.props.size, 0, 'stays shown while focused')
  focused = undefined

  for (let i = 0; i < 120; i++) fade.update(frame, walk)
  assert.equal(back.style.getPropertyValue('opacity'), '0.000')
  // Host pointer lock (hidden flag) restores styles without touching the flag.
  back.hidden = true
  fade.update(frame, walk)
  assert.equal(back.style.props.size, 0)
  assert.equal(back.hidden, true)
  back.hidden = false
  // Document-level lock also counts.
  locked = true
  for (let i = 0; i < 120; i++) fade.update(frame, walk)
  assert.equal(back.style.props.size, 0)
  locked = false

  for (let i = 0; i < 120; i++) fade.update(frame, walk)
  assert.ok(back.style.props.size > 0)
  fade.dispose()
  assert.equal(back.style.props.size, 0, 'dispose restores owned styles')
  assert.equal(back.listeners.size, 0, 'dispose removes the focus listener')
  fade.update(frame, walk)
  assert.equal(back.style.props.size, 0, 'no writes after dispose')
  assert.equal(fade.attach(), false)
  fade.dispose()
}
{
  // Missing controls: no throw, periodic retry, adoption once the button exists.
  const buttons: FakeButton[] = []
  let searches = 0
  const ui = { querySelectorAll: () => (searches++, buttons) }
  const fade = bindBackFade({ ui, reducedMotion: false }, { locked: () => false, focused: () => false })
  assert.equal(fade.attach(), false)
  for (let i = 0; i < 60; i++) fade.update(frame, { speed: 2, yaw: 0, pitch: 0 })
  assert.ok(searches <= 1 + Math.ceil(1 / SEARCH_INTERVAL), `throttled search ${searches}`)
  fade.update(frame, null)
  fade.update(frame, undefined)
  const back = new FakeButton('Back')
  buttons.push(back)
  for (let i = 0; i < 40; i++) fade.update(frame, { speed: 2, yaw: 0, pitch: 0 })
  assert.equal(fade.button, back)
  for (let i = 0; i < 120; i++) fade.update(frame, { speed: 2, yaw: 0, pitch: 0 })
  assert.equal(back.style.getPropertyValue('opacity'), '0.000')
  // The host replaces its controls: the old one is released, the new one adopted fresh.
  back.isConnected = false
  const next = new FakeButton('Back')
  buttons.splice(0, 1, next)
  fade.update(frame, { speed: 2, yaw: 0, pitch: 0 })
  assert.equal(back.style.props.size, 0)
  assert.equal(back.listeners.size, 0)
  assert.equal(fade.button, next)
  assert.equal(next.style.props.size, 0, 'new button starts shown')
  fade.dispose()
  // No ui at all.
  const none = bindBackFade({ ui: undefined, reducedMotion: true }, { locked: () => false, focused: () => false })
  assert.equal(none.attach(), false)
  none.update(frame, { speed: 2, yaw: 0, pitch: 0 })
  none.dispose()
}
{
  // Reduced motion through the binding: two distinct written values only.
  const back = new FakeButton('Back')
  const fade = bindBackFade({ ui: fakeUi([back]), reducedMotion: true }, { locked: () => false, focused: () => false })
  fade.attach()
  const values = new Set<string>()
  for (let i = 0; i < 180; i++) {
    fade.update(frame, { speed: i < 120 ? 1.85 : 0, yaw: 0, pitch: 0 })
    values.add(back.style.getPropertyValue('opacity'))
  }
  assert.deepEqual([...values].sort(), ['', '0.000'])
  fade.dispose()
}

console.log('backButtonFade ok')
