// Imported for its registrations. Keep geometry and Three out of profile discovery.
import { registerTrenchGun, type DecorateContext } from './registry.ts'
import { machineRecoil } from './shotgunMg/motion.ts'

function decorate(ctx: DecorateContext) {
  let active = true
  let release: (() => void) | undefined
  void import('./shotgunMg/models.ts').then(({ fit }) => {
    if (active) release = fit(ctx)
  }).catch(error => console.warn('Period gun unavailable, keeping the original model', error))
  return () => {
    active = false
    release?.()
  }
}

registerTrenchGun({
  id: 'shotgun', decorate,
  wear: { steel: { seed: 67, rough: 0.94 }, worn: { rough: 0.82 } },
  reflect: 0.74,
})
registerTrenchGun({
  id: 'mg', decorate,
  wear: { steel: { seed: 89 }, dark: { rough: 1.06 }, worn: { seed: 43 } },
  reflect: 0.64,
  recoil: machineRecoil,
})
