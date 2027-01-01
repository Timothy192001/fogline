// Pause menu + settings panel (graphics quality, gore, controls, audio). Plain DOM, styled in style.css.
// The quality presets drive Elemental Bastions' PerfGovernor (perf.ts): Auto / Low / Medium / High.
import { settings, updateSettings, type Settings } from './settings.ts'
import { KEY_ACTIONS, UNBINDABLE, keyName, rebind, resolveKeys, type KeyAction } from './keymap.ts'
import { PAD_HELP } from './gamepad.ts'

type Row =
  | { kind: 'choice'; key: keyof Settings; label: string; options: [string, string][] }
  | { kind: 'slider'; key: keyof Settings; label: string; min: number; max: number; step: number }
  | { kind: 'toggle'; key: keyof Settings; label: string }
  | { kind: 'head'; label: string }

const ROWS: Row[] = [
  { kind: 'choice', key: 'quality', label: 'Graphics', options: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
  { kind: 'slider', key: 'brightness', label: 'Brightness', min: 0.6, max: 1.8, step: 0.05 },
  { kind: 'toggle', key: 'daylight', label: 'Daylight in every mode (from the next game)' },
  { kind: 'choice', key: 'view', label: 'View', options: [['shoulder', 'Over the shoulder'], ['first', 'First person']] },
  { kind: 'choice', key: 'gore', label: 'Gore', options: [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']] },
  { kind: 'toggle', key: 'rain', label: 'Rain' },
  { kind: 'toggle', key: 'trenchRot', label: 'Trench Rot in Hold the Line' },
  { kind: 'toggle', key: 'turnedMen', label: 'Squad men can turn in Hold the Line' },
  { kind: 'slider', key: 'sensitivity', label: 'Look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'slider', key: 'aimSensitivity', label: 'Look speed aiming', min: 0.2, max: 1.5, step: 0.05 },
  { kind: 'slider', key: 'touchSensitivity', label: 'Touch look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'slider', key: 'padSensitivity', label: 'Controller look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'toggle', key: 'leftShoulder', label: 'Camera on left shoulder' },
  { kind: 'toggle', key: 'aimAssist', label: 'Aim assist' },
  { kind: 'toggle', key: 'invertY', label: 'Invert look' },
  { kind: 'toggle', key: 'haptics', label: 'Vibration' },
  { kind: 'slider', key: 'masterVolume', label: 'Master volume', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'sfxVolume', label: 'Effects', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'voiceVolume', label: 'Voices', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'musicVolume', label: 'Music', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'ambienceVolume', label: 'Ambience', min: 0, max: 1, step: 0.05 },
  { kind: 'toggle', key: 'showFps', label: 'Show FPS' },
]

/** Phone-only rows (Step 17). */
const TOUCH_ROWS: Row[] = [
  { kind: 'head', label: 'Phone controls' },
  { kind: 'toggle', key: 'autoFire', label: 'Swarm · auto-fire while aiming (touch)' },
  { kind: 'toggle', key: 'stickRight', label: 'Move stick on the right' },
  { kind: 'choice', key: 'buttonSize', label: 'Button size', options: [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']] },
]

const isTouch = () => typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)

/** Desktop: one row per action with its key; click it, then press the new key (Esc cancels). Step 17. */
function buildKeys(host: HTMLElement): void {
  const head = document.createElement('div')
  head.className = 'set-head'
  head.textContent = 'Keys (click one, then press the new key)'
  host.append(head)
  const grid = document.createElement('div')
  grid.className = 'keys'
  host.append(grid)
  const draw = () => {
    grid.innerHTML = ''
    const keys = resolveKeys(settings.keys)
    for (const [a, label] of KEY_ACTIONS) {
      const row = document.createElement('div')
      row.className = 'set-row key-row'
      const l = document.createElement('span')
      l.textContent = label
      const b = document.createElement('button')
      b.className = 'keycap'
      b.dataset.action = a
      b.textContent = keyName(keys[a])
      b.onclick = () => listen(a, b)
      row.append(l, b)
      grid.append(row)
    }
    const reset = document.createElement('button')
    reset.className = 'key-reset'
    reset.textContent = 'Reset keys'
    reset.onclick = () => { updateSettings({ keys: {} }); draw() }
    grid.append(reset)
  }
  const listen = (a: KeyAction, b: HTMLButtonElement) => {
    b.textContent = 'Press a key…'
    b.classList.add('on')
    const done = (e: KeyboardEvent) => {
      // ahead of the game's own key handling (capture phase), and the key does nothing else
      e.preventDefault(); e.stopImmediatePropagation()
      removeEventListener('keydown', done, true)
      if (e.code !== 'Escape' && !UNBINDABLE.has(e.code)) updateSettings({ keys: rebind(resolveKeys(settings.keys), a, e.code) })
      draw()
    }
    addEventListener('keydown', done, true)
  }
  draw()
}

/** Build the settings rows into `host`. */
export function buildSettings(host: HTMLElement): void {
  host.innerHTML = ''
  const touch = isTouch()
  for (const r of touch ? [...ROWS, ...TOUCH_ROWS] : ROWS) {
    const row = document.createElement('div')
    if (r.kind === 'head') { row.className = 'set-head'; row.textContent = r.label; host.append(row); continue }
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
        if (r.key === 'daylight' && document.querySelector('.overlay.title')) location.reload() // on the title screen: the sky is built at load
      }
      row.append(b)
    }
    host.append(row)
  }
  if (!touch) buildKeys(host)
  const pad = document.createElement('p')
  pad.className = 'pad-help'
  pad.innerHTML = '<b>Controller</b><br>' + PAD_HELP.join('<br>')
  host.append(pad)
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
export function makePauseMenu(root: HTMLElement, onResume: () => void, onQuit: () => void, onInventory?: () => void, onMap?: () => void): PauseMenu {
  const el = document.createElement('div')
  el.className = 'overlay'
  el.hidden = true
  el.innerHTML = `
    <section class="panel">
      <h2>Paused</h2>
      <div class="main">
        <button data-a="resume" class="big">Resume</button>
        ${onInventory ? '<button data-a="inventory">Inventory</button>' : ''}
        ${onMap ? '<button data-a="map">Field map</button>' : ''}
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
    if (a === 'inventory') { api.close(); onInventory?.() }
    if (a === 'map') { api.close(); onMap?.() }
    if (a === 'settings') show(true)
    if (a === 'back') show(false)
    if (a === 'quit') { open = false; el.hidden = true; onQuit() }
  })
  return api
}

/** The title screen: Play, How to play, Settings, Credits. */
/** The title screen. Play stays greyed out with a progress readout until `ready()` is called. */
/** Tim: Hold the Line's "Start at wave" picker: the highest wave, and the big steps of « ». */
export const START_WAVE = { max: 40, bigStep: 5 }

export function makeMainMenu(root: HTMLElement, o: { onPlay: (mode: 'hold' | 'stand', opts?: { startWave: number; swarm?: boolean }) => void; best: number; touch: boolean; onTipsAgain?: () => void; onContinue?: () => void; continueLabel?: string; onMode?: (id: string) => void; genreCards?: { id: string; title: string; blurb: string; early: boolean }[]; onRecords?: (el: HTMLElement) => void }): { close(): void; progress(f: number): void; ready(): void } {
  const el = document.createElement('div')
  el.className = 'overlay title'
  const how = o.touch
    ? `<p><b>Left thumb</b> anywhere on the left (lower left when upright): move (push to the edge to run).<br><b>Right thumb</b>: drag to look.</p>
       <p><b>FIRE</b> hold to shoot (drag on it to aim) · <b>AIM</b> raise the rifle and aim over the shoulder · <b>R</b> reload · <b>⇄</b> swap gun · <b>▾</b> crouch (hold: prone, while running: slide)</p>
       <p><b>Machine guns</b> stand on the parapet either side of you: walk up to one and tap <b>MG</b> to man it (tap again to leave). Fire in bursts or it overheats.</p>`
    : `<p><b>WASD</b> move · <b>Mouse</b> look · <b>Shift</b> run · <b>C</b> crouch (hold: prone, while running: slide) · <b>Z</b> prone · <b>Space</b> jump</p>
       <p><b>Left click</b> fire · <b>Right click</b> aim · <b>R</b> reload · <b>Q</b> swap gun · <b>Esc</b> pause</p>
       <p><b>Machine guns</b> stand on the parapet either side of you: walk up to one and press <b>E</b> to man it (E again to leave). Fire in bursts or it overheats.</p>`
  el.innerHTML = `
    <section class="panel menu">
      <h1>Fogline</h1>
      <p class="sub">1917. The line must hold. Something is coming out of the fog.</p>
      <div class="main">
        ${o.onContinue ? `<button data-a="continue" class="big" disabled>${o.continueLabel ?? 'Continue'}</button>` : ''}
        <button data-a="play" class="big" disabled>Getting the line ready… 0%</button>
        <button data-a="how">How to play</button>
        ${o.onRecords ? '<button data-a="records">Records and medals</button>' : ''}
        <button data-a="settings">Settings</button>
        <button data-a="credits">Credits</button>
        ${o.onMode ? `<button data-a="mode-blight" class="mode-card blight"><b>Blighthold</b><span>Hold Thornwick through the plague night</span></button>` : ''}
        ${o.onMode ? `<button data-a="mode-bodycam-trench-zombies" class="mode-card bodycam-trial"><b>Bodycam Trench Zombies</b><span>Bodycam Trial movement · Push through daylight trenches with your squad against a horde of zombies</span></button>` : ''}
        ${o.onMode ? `<button data-a="mode-bodycam-trial" class="mode-card bodycam-trial"><b>Bodycam Trial</b><span>Explore a dark asylum through a body camera</span></button>` : ''}
        ${o.onMode ? `<button data-a="mode-bodycam-trench-warfare" class="mode-card bodycam-trench-warfare"><b>Bodycam Trench Warfare</b><span>Hold a WW1 trench at night through a body camera</span></button>` : ''}
        ${o.onMode ? (o.genreCards ?? []).map((c) => `<button data-a="mode-genre" data-id="${c.id}" class="mode-card genre"><b>${c.title}</b><span>${c.blurb}${c.early ? ' (early)' : ''}</span></button>`).join('') : ''}
      </div>
      <div class="page mode" hidden>
        <button data-a="mode-hold" class="big mode-btn">Hold the Line<small class="wave-note">Endless waves, one night. Hold as long as you can.</small></button>
        <div class="start-wave" style="display:flex;gap:6px;align-items:center">
          <button data-a="wave" data-n="-${START_WAVE.bigStep}" aria-label="${START_WAVE.bigStep} waves earlier" style="min-width:44px">«</button>
          <button data-a="wave" data-n="-1" aria-label="A wave earlier" style="min-width:44px">‹</button>
          <span class="wave-label" style="flex:1;text-align:center;font-weight:600">Start at wave 1</span>
          <button data-a="wave" data-n="1" aria-label="A wave later" style="min-width:44px">›</button>
          <button data-a="wave" data-n="${START_WAVE.bigStep}" aria-label="${START_WAVE.bigStep} waves later" style="min-width:44px">»</button>
        </div>
        <button data-a="mode-swarm" class="mode-btn">Massive Swarm<small>Thousands a wave against 550 men in six lines: the fire trench and five lines of sandbags behind it. Machine guns and heavy guns on every line, artillery and mortars pounding the crowd, and a belt-fed .50 in your hands. If a line is overrun, fall back to the next. Starts at the wave picked above.</small></button>
        <button data-a="daylight" class="mode-btn">${settings.daylight ? 'Daylight: On' : 'Daylight: Off'}<small>${settings.daylight ? 'Every mode is played by day. Tap for the night.' : 'Night is dark: tap to play every mode by day.'}</small></button>
        <button data-a="mode-stand" class="mode-btn">Last Stand<small>A campaign of 14 nights in the line, with a day between. Hold to the last night's Big Push, or blow every nest and hold one more night. ${o.onContinue ? 'Starts a new one: your saved campaign is lost.' : ''}</small></button>
      </div>
      <div class="page how" hidden>${how}
        <p>Stand on the fire step to see over the sandbags; crouch to duck. Ladders: walk into them.
        Head shots kill outright; shoot limbs off to slow them. Hold until the wave breaks.</p>
        <button data-a="tips-again">Show the tips again next game</button></div>
      <div class="page settings" hidden></div>
      <div class="page records" hidden></div>
      <div class="page credits" hidden>
        <p>Made for Tim. Code, guns, trench, weather and every sound made for Fogline.</p>
        <p>Bodies, faces and clothes: MakeHuman / MPFB (CC0). Animations: Quaternius Universal Animation Library (CC0).
        Some textures and rocks: Poly Haven (CC0). Full list in CREDITS.md.</p></div>
      <button data-a="back" class="back" hidden>Back</button>
      ${o.best > 0 ? `<p class="best">Best: held ${o.best} wave${o.best === 1 ? '' : 's'}</p>` : ''}
    </section>`
  root.append(el)
  const main = el.querySelector<HTMLElement>('.main')!
  const back = el.querySelector<HTMLElement>('.back')!
  const pages = [...el.querySelectorAll<HTMLElement>('.page')]
  const show = (name: string | null) => {
    main.hidden = !!name
    back.hidden = !name
    for (const p of pages) p.hidden = !p.classList.contains(name ?? '-')
    if (name === 'settings') buildSettings(el.querySelector<HTMLElement>('.page.settings')!)
    if (name === 'records') o.onRecords?.(el.querySelector<HTMLElement>('.page.records')!)
  }
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
    if (a === 'play' && !play.disabled) show('mode')
    if (a === 'mode-hold') { el.remove(); o.onPlay('hold', { startWave }) }
    if (a === 'wave') {
      startWave = Math.max(1, Math.min(START_WAVE.max, startWave + Number((e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n ?? 0)))
      el.querySelector('.wave-label')!.textContent = `Start at wave ${startWave}`
      el.querySelector('.wave-note')!.textContent = startWave === 1 ? 'Endless waves, one night. Hold as long as you can.'
        : `Straight into wave ${startWave}, with the guns and Pay to match. Doesn't count for your best.`
    }
    if (a === 'daylight') { updateSettings({ daylight: !settings.daylight }); location.reload() }
    if (a === 'mode-swarm') { el.remove(); o.onPlay('hold', { startWave, swarm: true }) }
    if (a === 'mode-stand') { el.remove(); o.onPlay('stand') }
    if (a === 'continue' && !play.disabled) { el.remove(); o.onContinue?.() }
    if (a === 'how' || a === 'settings' || a === 'credits' || a === 'records') show(a)
    if (a === 'back') show(null)
    if (a === 'mode-blight') o.onMode?.('blight') // Blighthold: other game modes (one line)
    if (a === 'mode-bodycam-trench-zombies') o.onMode?.('bodycam-trench-zombies')
    if (a === 'mode-bodycam-trial') o.onMode?.('bodycam-trial')
    if (a === 'mode-bodycam-trench-warfare') o.onMode?.('bodycam-trench-warfare')
    if (a === 'mode-genre') o.onMode?.((e.target as HTMLElement).closest<HTMLElement>('[data-id]')!.dataset.id!) // genre plan A1
    if (a === 'tips-again') { o.onTipsAgain?.(); const b = el.querySelector<HTMLButtonElement>('[data-a=tips-again]')!; b.textContent = 'Done: you will see them next game'; b.disabled = true }
  })
  const play = el.querySelector<HTMLButtonElement>('[data-a=play]')!
  let shown = 0
  let startWave = 1
  return {
    close: () => el.remove(),
    progress: (f) => {
      if (!play.disabled) return
      shown = Math.max(shown, Math.min(0.99, f)) // never goes backwards when more files are found
      play.textContent = `Getting the line ready… ${Math.round(shown * 100)}%`
      play.style.setProperty('--p', String(shown))
    },
    ready: () => {
      play.disabled = false; play.textContent = 'Play'; play.style.removeProperty('--p')
      const c = el.querySelector<HTMLButtonElement>('[data-a=continue]'); if (c) c.disabled = false
    },
  }
}
