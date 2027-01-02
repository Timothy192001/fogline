import * as THREE from 'three'
import { FlashShadowBudget, findFlash, flashShadowPolicy } from '../phoneFlashShadowBudget.ts'

// Structural subset of the trial registry, so this module can be imported and
// run on its own, like the lighting module it adjusts.
interface FlashShadowContext {
  settings: { quality: string }
  state: { lights: THREE.Light[] }
}

interface FlashShadowHooks {
  order: number
  onInit(ctx: FlashShadowContext): void
  onBeforeRender(): void
  dispose(): void
}

function coarsePointer() {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
}

/**
 * Quarter the muzzle flash's cube shadow on phones: 256 to 128 texels a face,
 * six faces, decided once before the renderer allocates the map.
 * See ../phoneFlashShadowBudget.ts for the rules.
 */
export function registerBodycamModule(api: { register(hooks: FlashShadowHooks): void }) {
  const budget = new FlashShadowBudget<THREE.PointLight>()
  let lights: THREE.Light[] | undefined
  // Lighting failed or is missing at init: keep looking (a scan of the trial's
  // short light list) until a flash turns up, then decide once.
  let watching = false

  function decide() {
    const flash = findFlash(lights) as THREE.PointLight | null
    watching = budget.apply(flash) === 'missing'
  }

  api.register({
    // The same order as lighting (40), whose file sorts first, so this runs
    // immediately after the flash is built and long before the first draw,
    // where three allocates shadow maps.
    order: 40,
    onInit(ctx) {
      const search = typeof location === 'undefined' ? '' : location.search
      if (!flashShadowPolicy(ctx.settings.quality, coarsePointer(), search).shrink) return
      lights = ctx.state.lights
      decide()
    },
    onBeforeRender() {
      // Still ahead of this frame's draw, so a late flash is caught unallocated.
      if (watching) decide()
      // Lighting was stopped and took its flash with it. Nothing to restore.
      if (budget.target && !budget.target.parent) budget.forget()
    },
    dispose() {
      budget.release(budget.target?.parent != null)
      lights = undefined
      watching = false
    },
  })
}
