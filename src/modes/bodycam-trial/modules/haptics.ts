import { makeTouch, reloadTouch, type Touch } from '../haptics.ts'

// Structural subset of the trial registry, so this file builds without it.
interface TouchState {
  player: { down: boolean }
  weapon: { ammo: number }
}

interface TouchHost {
  settings: { haptics: boolean }
  state: TouchState
  register(hooks: {
    onInit(): void
    onShot(state: TouchState): void
    dispose(): void
  }): void
}

/** Phones only, and only with Settings > Vibration on. The trial takes no
 * controller input, so a controller left plugged in stays still. */
export function registerBodycamModule({ settings, state, register }: TouchHost): void {
  if (typeof navigator.vibrate !== 'function') return // iPhones
  const off = new AbortController()
  // Before the first tap the browser refuses, and logs a complaint each time.
  const touch = makeTouch(pattern => navigator.userActivation?.hasBeenActive !== false && navigator.vibrate(pattern),
    () => performance.now())
  const feel = (what: Touch) => { if (settings.haptics) touch.feel(what) }

  register({
    onInit() {
      const { signal } = off
      // Sent by the visible hands, so each tap lands with what they are doing.
      window.addEventListener('bodycam-weapon', event => {
        const beat = reloadTouch((event as CustomEvent<{ beat?: string }>).detail?.beat)
        if (beat && !state.player.down) feel(beat)
      }, { signal })
      window.addEventListener('bodycam:struck', () => feel('blow'), { signal })
      window.addEventListener('bodycam:grounded', () => feel('ground'), { signal })
    },
    onShot: ({ weapon }) => feel(weapon.ammo > 0 ? 'shot' : 'lastShot'),
    dispose() {
      off.abort()
      touch.stop()
    },
  })
}
