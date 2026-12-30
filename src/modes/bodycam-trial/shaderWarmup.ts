// Three builds a shader for one exact set of lights and one kind of output.
// Get either wrong and the whole hall is rebuilt in the middle of a frame.
// No three import, so node can test it.

/** The partner's lamp, by the name modules/partner.ts gives it. */
export const PARTNER_LAMP = 'Partner flashlight'

interface Target { dispose(): void }
interface TargetHost<T> {
  getRenderTarget(): T | null
  setRenderTarget(target: T | null): void
}

/** The trial draws into the film pass's buffer, never straight to the canvas,
 * and three compiles for whichever is bound. Start `compile` with a buffer
 * bound. Three reads it before returning, so it is let go straight after. */
export function compileForFilm<T extends Target, R>(renderer: TargetHost<T>, buffer: T, compile: () => R): R {
  const previous = renderer.getRenderTarget()
  renderer.setRenderTarget(buffer)
  try {
    return compile()
  } finally {
    renderer.setRenderTarget(previous)
    buffer.dispose()
  }
}

/** Keeps the number of lights steady while the partner downloads. `drop` takes
 * the stand-in out once, on the step the real lamp is there to replace it. */
export function holdSlot(drop: () => void) {
  let held = true
  function release() {
    if (held) drop()
    held = false
  }
  return {
    update(lights: readonly { name: string }[]) {
      if (held && lights.some(light => light.name === PARTNER_LAMP)) release()
    },
    release,
  }
}
