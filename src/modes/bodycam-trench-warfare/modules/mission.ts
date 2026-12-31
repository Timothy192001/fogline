// Runs the day's script (../mission.ts) and plays the cues only it owns:
// radio lines to the trial's captions, whistles to the mixer. Shells, flares,
// waves and the order to go over are left in state.mission.cues for the
// modules that stage them (barrage.ts, field.ts, troops.ts), which run later
// in the same frame. When it is over, the recording ends: the picture goes to
// black with the camera's own end-of-file text, and a tap, click or Enter
// plays it again. Nothing else is ever drawn over the picture.
import { Mission, RESTART_EVENT, SCRIPT, SOUND_EVENT, type Cue, type SoundRequest } from '../mission.ts'
import type { TrenchAPI, TrenchState } from '../registry.ts'

const radio = (text: string) => window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text } }))
const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

/** "00:04:31" from seconds. */
export function stamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

const ENDING = {
  taken: ['OBJECTIVE TAKEN', 'The enemy trench is ours.'],
  killed: ['SIGNAL LOST', 'The wearer did not get up.'],
  overrun: ['SIGNAL LOST', 'The line was broken.'],
} as const

export function registerTrenchModule(api: TrenchAPI) {
  const { ui, state, canvas } = api
  const mission = new Mission(state.mission.phase)
  let card: HTMLElement | null = null
  let fade: HTMLElement | null = null
  let shown = false
  const listeners = new AbortController()

  function play(cue: Cue) {
    if (cue.kind === 'radio') radio(cue.text)
    else if (cue.kind === 'sound') sound({ name: cue.name, at: cue.at, volume: cue.volume, rate: cue.rate, delay: cue.delay, ref: 14, ambience: true })
  }

  /** The recording's end: black, the camera's stamp and how it ended. */
  function endCard(s: TrenchState) {
    if (shown || !mission.ended) return
    shown = true
    const [title, line] = ENDING[mission.ended.reason]
    card = document.createElement('div')
    card.setAttribute('role', 'status')
    card.style.cssText = `position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;
      align-items:flex-start;padding:0 8vw;box-sizing:border-box;background:#000;color:#d8d8d0;opacity:0;
      transition:opacity 1.2s ease;font:400 clamp(12px,1.6vw,17px)/1.6 "Courier New",monospace;letter-spacing:.06em;
      cursor:pointer;user-select:none`
    const rec = document.createElement('div')
    rec.textContent = `END OF RECORDING  ${stamp(s.time)}`
    rec.style.cssText = 'opacity:.55;font-size:.85em'
    const big = document.createElement('div')
    big.textContent = title
    big.style.cssText = `margin:.4em 0 .1em;font-size:clamp(20px,3.6vw,40px);letter-spacing:.14em;
      color:${mission.ended.won ? '#e4e2d6' : '#c9a49a'}`
    const small = document.createElement('div')
    small.textContent = line
    const again = document.createElement('div')
    again.textContent = 'Tap, click or press Enter to play it again'
    again.style.cssText = 'margin-top:2.2em;opacity:.5;font-size:.85em'
    card.append(rec, big, small, again)
    ui.append(card)
    requestAnimationFrame(() => { if (card) card.style.opacity = '1' })
    // A moment before it takes input, so a shot fired as he fell does not restart it.
    setTimeout(() => {
      if (!card) return
      card.addEventListener('pointerdown', restart, { signal: listeners.signal })
      window.addEventListener('keydown', e => {
        if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') restart()
      }, { signal: listeners.signal })
    }, 900)
  }

  function restart() {
    window.dispatchEvent(new CustomEvent(RESTART_EVENT))
  }

  api.register({
    order: -150, // before the field, the troops and the barrage read this frame's cues
    onInit() {
      state.mission.running = true
      // The picture dips toward black as the recording runs out (a shade, not a panel).
      fade = document.createElement('div')
      fade.setAttribute('aria-hidden', 'true')
      fade.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none'
      ui.append(fade)
      canvas.focus?.()
    },
    onUpdate(dt, s) {
      const { player, mission: view } = s
      const cues = mission.step({
        dt, zone: player.zone, dead: player.hurt >= 1, snagged: player.snagged,
        x: player.position.x, z: player.position.z,
        attackers: view.enemy.attackers, pending: view.enemy.pending, raiders: view.enemy.raiders, defenders: view.enemy.defenders,
      })
      for (const cue of cues) play(cue)
      view.cues = cues
      view.phase = mission.phase
      view.clock = mission.clock
      view.out = mission.out
      const left = mission.cardIn()
      if (left !== null && fade) {
        const wait = mission.ended?.won ? SCRIPT.card.won : SCRIPT.card.lost
        fade.style.opacity = String(Math.min(1, Math.max(0, 1 - left / Math.min(2.2, wait))))
        if (left <= 0) endCard(s)
      }
    },
    dispose() {
      listeners.abort()
      card?.remove()
      fade?.remove()
      card = fade = null
      state.mission.running = false
    },
  })
}

