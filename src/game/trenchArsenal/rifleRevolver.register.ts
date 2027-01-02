import { registerTrenchGun, type DecorateContext } from './registry.ts'

// Keep registration data-only. The model code and GPU resources are needed only
// when this particular weapon is first adopted. A mode may exit during import.
function decorate(ctx: DecorateContext) {
  let live = true
  let undo: (() => void) | undefined
  const load = ctx.id === 'rifle' ? import('./rifleRevolver/rifle.ts') : import('./rifleRevolver/revolver.ts')
  void load.then(module => {
    if (live) undo = module.fit(ctx)
  }).catch(error => console.warn('Period gun unavailable, retaining service model', error))
  return () => { live = false; undo?.() }
}

registerTrenchGun({
  id: 'rifle', decorate,
  wear: {
    steel: { seed: 213, rough: 0.9, bump: 0.035 },
    worn: { seed: 141, rough: 0.81, bump: 0.024 },
    sling: { repeat: [1, 6], bump: 0.16 },
  },
})
registerTrenchGun({
  id: 'pistol', decorate,
  wear: {
    steel: { seed: 307, rough: 0.88, bump: 0.032 },
    worn: { seed: 143, rough: 0.87, bump: 0.03 },
    brass: { rough: 0.84 },
  },
})
