import { ironAlias, windows } from '../generatorMetalStrikes.ts'
import type { BodycamAPI } from '../registry.ts'

// A round into the ward generator's tank should leave a small steel divot,
// a few dark chips and one ring, not a plaster crater. The bullet impacts
// (order 5) and the surface foley (order 30) both classify the struck mesh
// by name, so the housing answers to the asylum's iron name inside a narrow
// window around each of them and nowhere else. Both windows are synchronous
// within one shot dispatch: no frame, update or render ever sees the alias.
//
// Either sibling, or the generator itself, may be missing. Then a window
// simply opens and closes on nothing, or renames a housing nobody reads.
export function registerBodycamModule({ scene, register }: BodycamAPI): void {
  const alias = ironAlias(() => scene.children)
  // The registry stops a module half on its own, e.g. after a throw. If
  // either half goes, the alias goes with it and the housing is itself again.
  const dispose = () => alias.retire()

  for (const { open, close } of windows()) {
    register({ order: open, onShot() { alias.open() }, dispose })
    register({ order: close, onShot() { alias.close() }, dispose })
  }
}
