import { strideAdvance } from '../cadence.ts'

// Structural subset of the trial registry, so this file builds without it.
interface Walk { player: { speed: number; stride: number } }

interface CadenceHost {
  state: Walk
  register(hooks: { order: number; onUpdate(dt: number, state: Walk): void }): void
}

/** The host counts metres, which at one stride length for every speed has a
 * run landing four boots a second. Take longer steps the faster it goes. */
export function registerBodycamModule(api: CadenceHost): void {
  let stride = api.state.player.stride
  api.register({
    order: -190, // once the asylum has stopped the feet at a wall, before the chest camera
    onUpdate(_dt, { player }) {
      player.stride = stride += strideAdvance(player.stride - stride, player.speed)
    },
  })
}
