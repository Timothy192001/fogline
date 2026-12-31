// The Bodycam Trial's radio captions, unchanged: plain white ">> " lines low on
// the left, fading in and out as each transmission comes and goes. They are
// the only words on the picture while the day's action runs. The trial's green
// recognition box is left out here: it is handed no one to track, so the
// trench has no box and no label, only the men in the dark.
import { registerBodycamModule as radioCaptions } from '../../bodycam-trial/modules/hud.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  const { state } = api
  const nobody: { root: never; alive: boolean }[] = []
  radioCaptions({
    ui: api.ui,
    scene: api.scene,
    camera: api.camera,
    settings: api.settings,
    state: {
      get time() { return state.time },
      get dark() { return state.dark },
      zombies: nobody,
    },
    register: api.register,
  })
}
