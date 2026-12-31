// Runs the day's script (../mission.ts) over each section of the repeating
// front (../assault.ts). Before the whistle it holds the assault back and has
// the line fight from the fire step; it sends their waves across, and calls
// the line broken if they reach our wire in strength. It plays the cues only
// it owns (radio lines to the front's captions in modules/advance.ts,
// whistles to the mixer) and leaves shells and signal rockets in
// state.mission.cues for modules/barrage.ts and modules/signals.ts, which run
// later in the same frame. Nothing is drawn over the picture here: no panel,
// no button, no card. The front's own loop decides when a section is taken
// and when to try it again; each time it forms up, a fresh script starts.
import {
  Mission, RADIO_EVENT, SOUND_EVENT, retryPhase, startPhase, type Cue, type Phase, type RadioLine, type SoundRequest,
} from '../mission.ts'
import type { TrenchAPI } from '../registry.ts'

const radio = (detail: RadioLine) => window.dispatchEvent(new CustomEvent(RADIO_EVENT, { detail }))
const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

export function registerTrenchModule(api: TrenchAPI) {
  const { state, settings } = api
  const lite = settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches)
  const first = startPhase(location.search)
  let mission: Mission | null = null
  let section = 0, pending = 0
  let last: string = ''
  let retry: Phase = 'standTo'

  function play(cue: Cue) {
    const a = state.assault
    if (cue.kind === 'radio') radio({ text: cue.text, time: cue.time })
    else if (cue.kind === 'sound') sound({ name: cue.name, at: cue.at, volume: cue.volume, rate: cue.rate, delay: cue.delay, ref: 14, ambience: true })
    else if (cue.kind === 'wave') pending += cue.count
    else if (cue.kind === 'lose') a.lose(cue.reason, state.player.position)
  }

  api.register({
    order: -230, // before modules/advance.ts ticks the front with this frame's hold
    onInit() { state.mission.running = true },
    onUpdate(dt, s) {
      const a = s.assault
      // Cues are for this frame only, however it ends.
      s.mission.cues = []
      // Nothing happens on the front until the men are there to do it.
      if (!s.infantry) return
      // A fresh script each time the line forms up: the first section, the
      // next one after a capture, or this one again after going down.
      if (a.phase === 'forming' && (!mission || a.section !== section || last === 'down')) {
        const start = !mission ? first : a.section !== section ? 'standTo' : retry
        mission = new Mission(a.section, lite, start)
        section = a.section
        pending = 0
        if (mission.holding) a.standTo()
      }
      last = a.phase
      if (!mission) return
      const p = s.player.position
      const cues = mission.step({
        dt, x: p.x, z: p.z, phase: a.phase, stage: a.stage, standing: s.infantry.lift,
        attackers: a.attackers, atWire: a.atWire, pending,
        snagged: s.player.speed > 0.2 && a.field.slow(p.x, p.z) < 1,
      })
      for (const cue of cues) play(cue)
      if (pending > 0) pending -= a.sendWave(pending)
      if (mission.phase === 'lost') retry = retryPhase(mission)
      a.held = a.engaged = mission.holding
      s.mission.phase = mission.phase
      s.mission.clock = mission.clock
      s.mission.cues = cues
    },
    dispose() {
      const a = state.assault
      a.held = a.engaged = false
      state.mission.running = false
      state.mission.cues = []
      mission = null
    },
  })
}
