import './style.css'
import { Game } from './game/game.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const ui = document.querySelector<HTMLElement>('#ui')!
const boot = document.querySelector<HTMLElement>('#boot')!

if (new URLSearchParams(location.search).has('lineup')) {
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
