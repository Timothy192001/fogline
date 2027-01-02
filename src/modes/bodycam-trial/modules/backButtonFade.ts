import type { BodycamAPI } from '../registry.ts'
import { bindBackFade } from '../backButtonFade.ts'

/**
 * Fades the trial's Back button out of the upper left after a second of
 * continuous walking or drag aiming without pointer lock, as the reference
 * keeps that corner clear while moving. The recognition box and radio lines
 * are separate elements and are never touched. See ../backButtonFade.ts.
 *
 * Order 60: a follower that reads the pose after movement and camera
 * modules have run for the frame. Only the button's inline opacity and
 * pointer-events are written, and they are restored on disposal.
 */
export function registerBodycamModule(api: BodycamAPI) {
  const fade = bindBackFade({ ui: api.ui, reducedMotion: api.reducedMotion }, {
    locked: () => document.pointerLockElement != null,
    focused: button => document.activeElement === (button as unknown),
  })
  api.register({
    order: 60,
    onInit() { fade.attach() },
    onUpdate(dt, state) { fade.update(dt, state.player) },
    dispose() { fade.dispose() },
  })
}
