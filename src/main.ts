import './style.css'
import { Game } from './game/game.ts'
import { settings } from './engine/settings.ts'
import { startPadNav } from './engine/padnav.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const ui = document.querySelector<HTMLElement>('#ui')!
const boot = document.querySelector<HTMLElement>('#boot')!
startPadNav(ui) // controller menus in every mode

const mode = import.meta.env.MODE === 'swarm' ? null : new URLSearchParams(location.search).get('mode')
if (mode === 'blight') {
  // Blighthold: the WW1 game is never built on this page (BLIGHTHOLD_MASTER_PLAN 0b)
  boot.hidden = true
  const quit = () => location.replace('?')
  const panel = document.createElement('div')
  panel.className = 'overlay title'
  panel.innerHTML = `<section class="panel menu"><h1>Blighthold</h1><p class="sub">Opening the gates of Thornwick…</p><div class="main"><button class="big" disabled style="--p:0">Loading… 0%</button><button data-a="back">Back</button></div></section>`
  const bar = panel.querySelector<HTMLButtonElement>('.big')!
  const progress = (f: number) => { bar.textContent = `Loading… ${Math.round(f * 100)}%`; bar.style.setProperty('--p', String(f)) }
  panel.querySelector('[data-a=back]')!.addEventListener('click', quit)
  ui.append(panel)
  void import('./blight/mode.ts').then((m) => m.enterBlight({ canvas, ui, settings, progress, quit })).then(() => panel.remove(), (err) => {
    bar.textContent = 'Blighthold could not load. Tap Back.'
    throw err
  })
} else if (mode === 'bodycam-trial') {
  boot.hidden = true
  const quit = () => location.replace('?')
  const panel = document.createElement('div')
  panel.className = 'overlay title'
  panel.innerHTML = `<section class="panel menu"><h1>Bodycam Trial</h1><p class="sub">Entering the asylum…</p><div class="main"><button class="big" disabled style="--p:0">Loading… 0%</button><button data-a="back">Back</button></div></section>`
  const bar = panel.querySelector<HTMLButtonElement>('.big')!
  const progress = (f: number) => { bar.textContent = `Loading… ${Math.round(f * 100)}%`; bar.style.setProperty('--p', String(f)) }
  panel.querySelector('[data-a=back]')!.addEventListener('click', quit)
  ui.append(panel)
  void import('./modes/bodycam-trial/index.ts').then((m) => m.enterBodycamTrial({ canvas, ui, settings, progress, quit })).then(() => panel.remove(), (err) => {
    bar.textContent = 'Bodycam Trial could not load. Tap Back.'
    console.error(err)
  })
} else if (mode === 'bodycam-trench-warfare' || mode === 'bodycam-trench-zombies') {
  const infected = mode === 'bodycam-trench-zombies' || new URLSearchParams(location.search).get('enemy') === 'zombies'
  boot.hidden = true
  const quit = () => location.replace('?')
  const panel = document.createElement('div')
  panel.className = 'overlay title'
  panel.innerHTML = `<section class="panel menu"><h1>${infected ? 'Bodycam Trench Zombies' : 'Bodycam Trench Warfare'}</h1><p class="sub">Going down into the line…</p><div class="main"><button class="big" disabled style="--p:0">Loading… 0%</button><button data-a="back">Back</button></div></section>`
  const bar = panel.querySelector<HTMLButtonElement>('.big')!
  const progress = (f: number) => { bar.textContent = `Loading… ${Math.round(f * 100)}%`; bar.style.setProperty('--p', String(f)) }
  panel.querySelector('[data-a=back]')!.addEventListener('click', quit)
  ui.append(panel)
  void import('./modes/bodycam-trench-warfare/index.ts').then((m) => m.enterBodycamTrenchWarfare({ infected, canvas, ui, settings, progress, quit })).then(() => panel.remove(), (err) => {
    bar.textContent = (infected ? 'Bodycam Trench Zombies' : 'Bodycam Trench Warfare') + ' could not load. Tap Back.'
    console.error(err)
  })
} else if (mode === 'holdfast' || mode === 'chronicle' || mode === 'endure') {
  // Genre plan Step A1 (lane: routes): each new mode is its own chunk, loaded only once picked
  boot.hidden = true
  const quit = () => location.replace('?')
  const title = mode === 'holdfast' ? 'Holdfast' : mode === 'chronicle' ? 'The Chronicle' : 'Endure'
  const panel = document.createElement('div')
  panel.className = 'overlay title'
  panel.innerHTML = `<section class="panel menu"><h1>${title}</h1><p class="sub">Loading…</p><div class="main"><button class="big" disabled style="--p:0">Loading… 0%</button><button data-a="back">Back</button></div></section>`
  const bar = panel.querySelector<HTMLButtonElement>('.big')!
  const progress = (f: number) => { bar.textContent = `Loading… ${Math.round(f * 100)}%`; bar.style.setProperty('--p', String(f)) }
  panel.querySelector('[data-a=back]')!.addEventListener('click', quit)
  ui.append(panel)
  const host = { canvas, ui, settings, progress, quit }
  const enter = mode === 'holdfast' ? import('./eras/modern/mode.ts').then((m) => m.enterHoldfast(host))
    : mode === 'chronicle' ? import('./chronicle/mode.ts').then((m) => m.enterChronicle(host))
      : import('./genre/placeholder.ts').then((m) => m.enterEndure(host))
  void enter.then(() => panel.remove(), (err) => {
    bar.textContent = `${title} could not load. Tap Back.`
    throw err
  })
} else if (import.meta.env.MODE !== 'swarm' && new URLSearchParams(location.search).has('lineup')) {
  void import('./game/lineup.ts').then((m) => m.runLineup(canvas, ui)).then(() => { boot.hidden = true })
} else try {
  const game = new Game(canvas, ui)
  ;(window as unknown as { fogline: Game }).fogline = game
  game.init()
  boot.hidden = true
} catch (err) {
  boot.textContent = err instanceof Error ? err.message : 'Fogline could not start.'
  throw err
}
