// Pause menu + settings panel (graphics quality, gore, controls, audio). Plain DOM, styled in style.css.
// The quality presets drive Elemental Bastions' PerfGovernor (perf.ts): Auto / Low / Medium / High.
import { settings, updateSettings, type Settings } from './settings.ts'

type Row =
  | { kind: 'choice'; key: keyof Settings; label: string; options: [string, string][] }
  | { kind: 'slider'; key: keyof Settings; label: string; min: number; max: number; step: number }
  | { kind: 'toggle'; key: keyof Settings; label: string }

const ROWS: Row[] = [
  { kind: 'choice', key: 'quality', label: 'Graphics', options: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
  { kind: 'choice', key: 'gore', label: 'Gore', options: [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']] },
  { kind: 'toggle', key: 'rain', label: 'Rain' },
  { kind: 'slider', key: 'sensitivity', label: 'Look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'toggle', key: 'aimAssist', label: 'Aim assist' },
  { kind: 'toggle', key: 'invertY', label: 'Invert look' },
  { kind: 'slider', key: 'masterVolume', label: 'Master volume', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'sfxVolume', label: 'Effects', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'voiceVolume', label: 'Voices', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'musicVolume', label: 'Music', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'ambienceVolume', label: 'Ambience', min: 0, max: 1, step: 0.05 },
  { kind: 'toggle', key: 'showFps', label: 'Show FPS' },
]

/** Build the settings rows into `host`. */
export function buildSettings(host: HTMLElement): void {
  host.innerHTML = ''
  for (const r of ROWS) {
    const row = document.createElement('div')
    row.className = 'set-row'
    const label = document.createElement('span')
    label.textContent = r.label
    row.append(label)
    if (r.kind === 'choice') {
      const g = document.createElement('div')
      g.className = 'seg'
      for (const [v, t] of r.options) {
        const b = document.createElement('button')
        b.textContent = t
        b.className = settings[r.key] === v ? 'on' : ''
        b.onclick = () => {
          updateSettings({ [r.key]: v } as Partial<Settings>)
          g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b))
        }
        g.append(b)
      }
      row.append(g)
    } else if (r.kind === 'slider') {
      const s = document.createElement('input')
      s.type = 'range'
      s.min = String(r.min); s.max = String(r.max); s.step = String(r.step)
      s.value = String(settings[r.key])
      s.oninput = () => updateSettings({ [r.key]: Number(s.value) } as Partial<Settings>)
      row.append(s)
    } else {
      const b = document.createElement('button')
      b.className = 'tog' + (settings[r.key] ? ' on' : '')
      b.textContent = settings[r.key] ? 'On' : 'Off'
      b.onclick = () => {
        const v = !settings[r.key]
        updateSettings({ [r.key]: v } as Partial<Settings>)
        b.classList.toggle('on', v)
        b.textContent = v ? 'On' : 'Off'
      }
      row.append(b)
    }
    host.append(row)
  }
}

export interface PauseMenu {
  open(): void
  close(): void
  readonly isOpen: boolean
}

/**
 * A pause overlay with Resume / Settings / Quit. `onResume` runs when it closes, `onQuit` for the
 * main-menu button.
 */
export function makePauseMenu(root: HTMLElement, onResume: () => void, onQuit: () => void): PauseMenu {
  const el = document.createElement('div')
  el.className = 'overlay'
  el.hidden = true
  el.innerHTML = `
    <section class="panel">
      <h2>Paused</h2>
      <div class="main">
        <button data-a="resume" class="big">Resume</button>
        <button data-a="settings">Settings</button>
        <button data-a="quit">Main menu</button>
      </div>
      <div class="settings" hidden></div>
      <button data-a="back" class="back" hidden>Back</button>
    </section>`
  root.append(el)
  const main = el.querySelector<HTMLElement>('.main')!
  const set = el.querySelector<HTMLElement>('.settings')!
  const back = el.querySelector<HTMLElement>('.back')!
  let open = false
  const show = (s: boolean) => { main.hidden = s; set.hidden = !s; back.hidden = !s; if (s) buildSettings(set) }
  const api: PauseMenu = {
    open() { open = true; el.hidden = false; show(false) },
    close() { open = false; el.hidden = true; onResume() },
    get isOpen() { return open },
  }
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
    if (a === 'resume') api.close()
    if (a === 'settings') show(true)
    if (a === 'back') show(false)
    if (a === 'quit') { open = false; el.hidden = true; onQuit() }
  })
  return api
}
