import './style.css'
import { Game } from './game/game.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const ui = document.querySelector<HTMLElement>('#ui')!
const boot = document.querySelector<HTMLElement>('#boot')!

const mode = new URLSearchParams(location.search).get('mode')
if (mode === 'blight') {
  // Blighthold: the WW1 game is never built on this page (BLIGHTHOLD_MASTER_PLAN 0b)
  boot.hidden = true
  ui.innerHTML = `<div class="overlay title"><section class="panel menu"><h1>Blighthold</h1><p class="sub">Coming soon: hold Thornwick through the plague night.</p><div class="main"><button class="big" onclick="location.replace('?')">Back</button></div></section></div>`
} else if (new URLSearchParams(location.search).has('lineup')) {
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
