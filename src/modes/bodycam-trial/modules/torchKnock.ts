import { makeTorch } from '../torchKnock.ts'
import type { BodycamAPI } from '../registry.ts'

/** The beam, and the two lamps that stand in for its light coming back. The
 * haze and dust read the beam's power as they are drawn. */
const LIT_BY_TORCH = new Set(['Body flashlight', 'Flashlight bounce', 'Bounce off a close body'])

/** A zombie's blow makes the chest light cut out and stutter. The partner's
 * torch and the lamps on the walls stay on, and leave it in silhouette. */
export function registerBodycamModule({ register, reducedMotion }: Pick<BodycamAPI, 'register' | 'reducedMotion'>): void {
  const torch = makeTorch(reducedMotion)
  const struck = () => torch.struck()
  const dimmed = new Map<{ intensity: number }, number>()
  let power = 1

  // Only while drawing: the modules that own these lights ease them from
  // their last value, and would take ours for it.
  function restore() {
    for (const [light, intensity] of dimmed) light.intensity = intensity
    dimmed.clear()
  }

  register({
    order: 62, // after the flashlight (40) and its bounce (60), before the puddles draw (95)
    onInit() { window.addEventListener('bodycam:struck', struck) },
    onUpdate(dt) { power = torch.advance(dt) },
    onBeforeRender({ lights }) {
      restore()
      if (power === 1) return
      for (const light of lights) {
        if (!LIT_BY_TORCH.has(light.name)) continue
        dimmed.set(light, light.intensity)
        light.intensity *= power
      }
    },
    onAfterRender: restore,
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      restore()
    },
  })
}
