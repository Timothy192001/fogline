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
  { kind: 'choice', key: 'view', label: 'View', options: [['shoulder', 'Over the shoulder'], ['first', 'First person']] },
  { kind: 'choice', key: 'hudSize', label: 'HUD size', options: [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']] }, // Step 90
  { kind: 'choice', key: 'gore', label: 'Gore', options: [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']] },
  { kind: 'toggle', key: 'rain', label: 'Rain' },
  { kind: 'toggle', key: 'trenchRot', label: 'Trench Rot in Hold the Line' },
  { kind: 'toggle', key: 'turnedMen', label: 'Squad men can turn in Hold the Line' },
  { kind: 'slider', key: 'sensitivity', label: 'Look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'slider', key: 'aimSensitivity', label: 'Look speed aiming', min: 0.2, max: 1.5, step: 0.05 },
  { kind: 'slider', key: 'touchSensitivity', label: 'Touch look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'slider', key: 'padSensitivity', label: 'Controller look speed', min: 0.3, max: 2.5, step: 0.05 },
  { kind: 'toggle', key: 'leftShoulder', label: 'Camera on left shoulder' },
  { kind: 'slider', key: 'aimAssistStrength', label: 'Aim assist strength', min: 0, max: 1, step: 0.05 },
  { kind: 'toggle', key: 'invertY', label: 'Invert look' },
  { kind: 'toggle', key: 'haptics', label: 'Vibration' },
  { kind: 'slider', key: 'masterVolume', label: 'Master volume', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'sfxVolume', label: 'Effects', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'voiceVolume', label: 'Voices', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'musicVolume', label: 'Music', min: 0, max: 1, step: 0.05 },
  { kind: 'slider', key: 'ambienceVolume', label: 'Ambience', min: 0, max: 1, step: 0.05 },
  { kind: 'toggle', key: 'showFps', label: 'Show FPS' },
  // Step 92: accessibility (engine/access.ts; each applies at once)
  { kind: 'head', label: 'Accessibility' },
  { kind: 'toggle', key: 'subtitles', label: 'Subtitles (speech and key sounds)' },
  { kind: 'choice', key: 'textSize', label: 'Text size', options: [['normal', 'Normal'], ['large', 'Large'], ['largest', 'Largest']] },
  { kind: 'choice', key: 'colourBlind', label: 'Colour-blind markers', options: [['off', 'Off'], ['shapes', 'Shapes'], ['colours', 'Shapes + colours']] },
  { kind: 'slider', key: 'shake', label: 'Screen shake', min: 0, max: 1, step: 0.05 },
  { kind: 'toggle', key: 'filmGrain', label: 'Film grain' },
  { kind: 'toggle', key: 'reduceFlashing', label: 'Reduce flashing lights' },
]

/** Phone-only rows (Step 17). */
const TOUCH_ROWS: Row[] = [
  { kind: 'head', label: 'Phone controls' },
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
        <button data-a="resume" class="big" data-back>Resume</button>
        ${onInventory ? '<button data-a="inventory">Inventory</button>' : ''}
        ${onMap ? '<button data-a="map">Field map</button>' : ''}
        <button data-a="settings">Settings</button>
        <button data-a="quit">Main menu</button>
      </div>
      <div class="settings" hidden></div>
      <button data-a="back" class="back" data-back hidden>‹ Back</button>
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

/** Step 91: the Hold the Line start guns on the mode screen (game/rules/loadout.ts decides what is open). */
export interface Loadout {
  /** Nothing but the standard kit open yet: this line says how to open more. */
  locked?: string
  slots: { id: string; label: string; options: { id: string; name: string; why: string }[] }[]
  chosen: Record<string, string>
  note: string
  onChoose(slot: string, id: string): void
}

function loadoutHtml(l: Loadout): string {
  if (l.locked) return `<p class="ld-locked">${l.locked}</p>`
  return `<div class="loadout"><h3>Start with</h3>${l.slots.map((s) => `<div class="ld-row" role="radiogroup" aria-label="${s.label}"><span>${s.label}</span><div class="ld-opts">${s.options.map((c) =>
    `<button data-ld="${s.id}:${c.id}" role="radio" aria-checked="${l.chosen[s.id] === c.id}" class="${l.chosen[s.id] === c.id ? 'on' : ''}"${c.why ? ' disabled' : ''}>${c.name}${c.why ? `<small>🔒 ${c.why}</small>` : ''}</button>`).join('')}</div></div>`).join('')}<p class="ld-note">${l.note}</p></div>`
}

/** The title screen: Play, How to play, Settings, Credits. */
/** The title screen. Play stays greyed out with a progress readout until `ready()` is called. */
export function makeMainMenu(root: HTMLElement, o: { onPlay: (mode: 'hold' | 'stand') => void; best: number; touch: boolean; onTipsAgain?: () => void; onContinue?: () => void; continueLabel?: string; onMode?: (id: string) => void; onRecords?: (el: HTMLElement) => void; difficulties?: { id: string; name: string; line: string }[]; difficulty?: string; onDifficulty?: (id: string) => void; extraModes?: { id: string; title: string; line: string }[]; onExtra?: (id: string) => void; loadout?: Loadout }): { close(): void; progress(f: number): void; ready(): void } {
  const el = document.createElement('div')
  el.className = 'overlay title'
  const how = o.touch
    ? `<p><b>Left thumb</b> anywhere on the left (lower left when upright): move (push to the edge to run).<br><b>Right thumb</b>: drag to look.</p>
       <p><b>FIRE</b> hold to shoot (drag on it to aim) · <b>AIM</b> raise the rifle and aim over the shoulder · <b>R</b> reload · <b>⇄</b> swap gun · <b>▾</b> crouch</p>
       <p><b>Machine guns</b> stand on the parapet either side of you: walk up to one and tap <b>MG</b> to man it (tap again to leave). Fire in bursts or it overheats.</p>`
    : `<p><b>WASD</b> move · <b>Mouse</b> look · <b>Shift</b> run · <b>C</b> crouch · <b>Space</b> jump</p>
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
      </div>
      <div class="page mode" hidden>
        <h2>Choose your night</h2>
        ${o.difficulties ? `<div class="diff" role="radiogroup" aria-label="Difficulty">${o.difficulties.map((d) => `<button data-diff="${d.id}" role="radio" class="diff-btn${d.id === o.difficulty ? ' on' : ''}" aria-checked="${d.id === o.difficulty}"><b>${d.name}</b></button>`).join('')}</div>
        <p class="diff-line">${o.difficulties.find((d) => d.id === o.difficulty)?.line ?? ''}</p>` : ''}
        ${o.loadout ? loadoutHtml(o.loadout) : ''}
        <button data-a="mode-hold" class="big mode-btn">Hold the Line<small>Endless waves, one night. Hold as long as you can.</small></button>
        ${(o.extraModes ?? []).map((m) => `<button data-x="${m.id}" class="mode-btn">${m.title}<small>${m.line}</small></button>`).join('')}
        <button data-a="mode-stand" class="mode-btn">Last Stand<small>A campaign of 14 nights in the line, with a day between. Hold to the last night's Big Push, or blow every nest and hold one more night. ${o.onContinue ? 'Starts a new one: your saved campaign is lost.' : ''}</small></button>
      </div>
      <div class="page how" hidden><h2>How to play</h2>${how}
        <p>Stand on the fire step to see over the sandbags; crouch to duck. Ladders: walk into them.
        Head shots kill outright; shoot limbs off to slow them. Hold until the wave breaks.</p>
        <h3>Hold the Line</h3>
        <p>One night, endless rounds, each harder than the last. Kills earn <b>Pay</b>: spend it on guns from the racks, the supply crate,
        mods, tonics and opening gates to more of the trench. The <b>Daily Challenge</b> gives everyone the same night for that date;
        <b>Start at round 10</b> opens once you have reached round 20.</p>
        <h3>Last Stand</h3>
        <p>Fourteen nights in the line with a day between. By day: feed and arm your men, build defences, answer HQ's orders on the
        field telephone. Men who fall stay dead. Hold to the last night's Big Push, or blow up every nest with charges and hold one night more.</p>
        <p><b>Difficulty</b> (Quiet, Hot, Salient) is picked before you start. Medals open helmet covers and gun finishes under Records.</p>
        <button data-a="tips-again">Show the tips again next game</button></div>
      <div class="page settings" hidden></div>
      <div class="page records" hidden></div>
      <div class="page credits" hidden><h2>Credits</h2>
        <p>Made for Tim. Code, guns, trench, weather and every sound made for Fogline.</p>
        <p>Bodies, faces and clothes: MakeHuman / MPFB (CC0). Animations: Quaternius Universal Animation Library (CC0).
        Some textures and rocks: Poly Haven (CC0). Full list in CREDITS.md.</p></div>
      <button data-a="back" class="back" data-back hidden>‹ Back</button>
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
    if (name === 'settings') { const st = el.querySelector<HTMLElement>('.page.settings')!; buildSettings(st); st.insertAdjacentHTML('afterbegin', '<h2>Settings</h2>') }
    if (name === 'records') o.onRecords?.(el.querySelector<HTMLElement>('.page.records')!)
  }
  el.addEventListener('click', (e) => {
    const dd = (e.target as HTMLElement).closest<HTMLElement>('[data-diff]')?.dataset.diff
    if (dd && o.difficulties) { // Step 87: difficulty on the mode screen
      o.onDifficulty?.(dd)
      for (const b of el.querySelectorAll<HTMLElement>('[data-diff]')) { b.classList.toggle('on', b.dataset.diff === dd); b.setAttribute('aria-checked', String(b.dataset.diff === dd)) }
      el.querySelector<HTMLElement>('.diff-line')!.textContent = o.difficulties.find((d) => d.id === dd)?.line ?? ''
    }
    const ld = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-ld]') // Step 91: Hold the Line start guns
    if (ld && o.loadout && !ld.disabled) {
      const [slot, id] = ld.dataset.ld!.split(':')
      o.loadout.onChoose(slot, id)
      for (const b of el.querySelectorAll<HTMLElement>(`[data-ld^="${slot}:"]`)) { b.classList.toggle('on', b === ld); b.setAttribute('aria-checked', String(b === ld)) }
    }
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
    if (a === 'play' && !play.disabled) show('mode')
    if (a === 'mode-hold') { el.remove(); o.onPlay('hold') }
    const x = (e.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x // Step 89: Daily Challenge, Start at round 10
    if (x) { el.remove(); o.onExtra?.(x) }
    if (a === 'mode-stand') { el.remove(); o.onPlay('stand') }
    if (a === 'continue' && !play.disabled) { el.remove(); o.onContinue?.() }
    if (a === 'how' || a === 'settings' || a === 'credits' || a === 'records') show(a)
    if (a === 'back') show(null)
    if (a === 'mode-blight') o.onMode?.('blight') // Blighthold: other game modes (one line)
    if (a === 'tips-again') { o.onTipsAgain?.(); const b = el.querySelector<HTMLButtonElement>('[data-a=tips-again]')!; b.textContent = 'Done: you will see them next game'; b.disabled = true }
  })
  const play = el.querySelector<HTMLButtonElement>('[data-a=play]')!
  let shown = 0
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
