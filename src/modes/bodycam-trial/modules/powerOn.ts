import { makePowerOn } from '../powerOn.ts'
import type { BodycamAPI } from '../registry.ts'

/** Keeps the picture black, under the radio captions, until the cast is in the
 * hall, then brings the sensor up. The scene is drawn as usual meanwhile. */
export function registerBodycamModule({ ui, scene, renderer, state, reducedMotion, register }: BodycamAPI): void {
  const step = makePowerOn(reducedMotion)
  const cover = document.createElement('div')
  cover.setAttribute('aria-hidden', 'true')
  cover.style.cssText = 'position:absolute;inset:0;background:#000;pointer-events:none'
  let dark = true, done = false, gain = 1
  let exposure: number | undefined

  function restore() {
    if (exposure !== undefined) renderer.toneMappingExposure = exposure
    exposure = undefined
  }
  const inHall = (name: string) => scene.children.some(child => child.name === name && child.visible)

  register({
    order: -89, // straight after down.ts, which clears state.dark every frame
    onInit() {
      ui.prepend(cover) // under the captions
      state.dark = true
    },
    onUpdate(dt) {
      if (done) return
      const now = step(dt, {
        hall: inHall('Asylum corridor'),
        zombie: state.zombies.some(z => z.alive && z.root.visible),
        partner: inHall('Flashlight partner'),
      })
      if (now.dark) state.dark = true
      else if (dark) {
        dark = state.dark = false
        cover.remove()
      }
      gain = now.gain
      done = now.done
    },
    onBeforeRender() {
      if (dark || done) return
      exposure = renderer.toneMappingExposure
      renderer.toneMappingExposure = exposure * gain
    },
    onAfterRender: restore,
    dispose() {
      restore()
      cover.remove()
      if (dark) state.dark = false
    },
  })
}
