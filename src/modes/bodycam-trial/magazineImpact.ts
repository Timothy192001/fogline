import type { Vec } from './magazineDrop.ts'

// One shared camera per trial. An entry means the drop simulation owns the
// clatter, even while the magazine is still in the air. The active audio
// path collects first contact after all update hooks have run.
export const magazineImpacts = new WeakMap<object, Vec | null>()

export function takeMagazineImpact(camera: object) {
  const hit = magazineImpacts.get(camera)
  if (hit) magazineImpacts.set(camera, null)
  return hit
}
