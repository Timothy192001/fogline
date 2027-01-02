import { makeRadioPriority } from '../radioPriority.ts'
import type { BodycamAPI } from '../registry.ts'

const channel = 'bodycam:radio'

export function registerBodycamModule({ state, register }: BodycamAPI): void {
  const radio = makeRadioPriority()
  let forwarded: CustomEvent | undefined

  function receive(event: Event) {
    if (event === forwarded) return
    if (radio.capture((event as CustomEvent<unknown>).detail, state.dark)) event.stopImmediatePropagation()
  }

  register({
    // Capture ahead of both normal listeners (audio and HUD). By the start
    // of render all update hooks, including partner and spotter, have run.
    onInit() { window.addEventListener(channel, receive, true) },
    onReload() { radio.reload() },
    onBeforeRender() {
      const detail = radio.take(state.dark, state.weapon.reloadRemaining > 0)
      if (!detail) return
      forwarded = new CustomEvent(channel, { detail })
      try {
        window.dispatchEvent(forwarded)
      } finally {
        forwarded = undefined
      }
    },
    dispose() {
      window.removeEventListener(channel, receive, true)
      radio.clear()
    },
  })
}
