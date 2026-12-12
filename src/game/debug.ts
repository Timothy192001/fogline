// ?debug overlay (plan Step 7): fps, frame ms, triangles, draw calls, zombies, squad, state, wave and the
// last 5 events, plus test hotkeys. Nothing here is made (and it costs nothing) without ?debug.
//
// Hotkeys (desktop; phones get small buttons in the panel):
//   N next wave   K kill all   Y give all guns   M +5000 Pay (P is pause)   F fog on/off
// Later steps add their own keys through `debugKey()` (J jump to dawn, spawn keys for specials...).
// Step 98: a key the game also uses (M map, G grenade, X shoulder, I inventory, F use) needs Shift held for its
// debug action, so playing a ?debug game doesn't wipe the campaign when you swap shoulder.
import { DROP_KINDS } from './rules/drops.ts'
import type { Game } from './game.ts'
import { GUNS, type GunId } from './guns.ts'
import { DEFAULT_KEYS, FIXED_KEYS } from '../engine/keymap.ts'

/** Step 98: the game's own keys (defaults and fixed extras). */
const GAME_CODES = new Set([...Object.values(DEFAULT_KEYS), ...Object.values(FIXED_KEYS).flat()])

export const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')

type KeyFn = (g: Game) => void
const KEYS: Record<string, { label: string; fn: KeyFn }> = {}

/** Add a debug hotkey (only does anything with ?debug). */
export function debugKey(key: string, label: string, fn: KeyFn): void { KEYS[key.toLowerCase()] = { label, fn } }

debugKey('n', 'next wave', (g) => g.horde.debugNextWave())
debugKey('k', 'kill all', (g) => g.horde.debugKillAll())
debugKey('y', 'all guns', (g) => { for (const id of Object.keys(GUNS) as GunId[]) g.combat.vm.unlock(id); g.combat.vm.resupply() })
debugKey('m', '+5000 Pay', (g) => g.wallet.earn(5000, 'debug'))
debugKey('f', 'fog', (g) => { g.fogOff = !g.fogOff })
debugKey('i', 'radio part', (g) => { g.signal.debugBring(g.player.pos.x, g.player.pos.z, g.player.yaw) })
debugKey('h', 'Howler', (g) => { const p = g.player.pos; g.horde.debugSpawn('howler', p.x, Math.min(p.z, -1) - 35) })
debugKey('b', 'Gasbag', (g) => { const p = g.player.pos; g.horde.debugSpawn('gasbag', p.x, Math.min(p.z, -1) - 20) })
debugKey('u', 'gas round next', (g) => { g.horde.nextGas = g.horde.wave + 1 })
debugKey('l', 'Stalker', (g) => { const p = g.player.pos; g.horde.debugSpawn('stalker', p.x + 8, Math.min(p.z, -1) - 24) })
debugKey('t', 'Brute', (g) => { const p = g.player.pos; const z = g.horde.debugSpawn('tank', p.x, Math.min(p.z, -1) - 16); z?.setBrute(true) })
debugKey('z', 'Mudborn', (g) => g.raiseBoss())
debugKey('j', 'jump to dawn', (g) => g.debugDawn())
debugKey('g', 'Last Stand: to the last night', (g) => g.debugNight(14))
debugKey('x', 'Last Stand: the section falls', (g) => g.debugLose())
debugKey('o', 'drop', (g) => { const p = g.player.pos, k = DROP_KINDS[Math.floor(Math.random() * DROP_KINDS.length)]; g.drops.spawn(k, p.x + Math.sin(g.player.yaw) * -3, p.z + Math.cos(g.player.yaw) * -3) })

export class DebugOverlay {
  private el: HTMLElement
  private text: HTMLElement
  private t = 0
  private frames = 0
  private fps = 0
  private ms = 0

  constructor(private game: Game, ui: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'debug'
    this.text = document.createElement('pre')
    this.el.append(this.text)
    const row = document.createElement('div')
    row.className = 'debug-keys'
    for (const [k, v] of Object.entries(KEYS)) {
      const b = document.createElement('button')
      b.textContent = `${k.toUpperCase()} ${v.label}`
      b.onclick = (e) => { e.stopPropagation(); v.fn(game) }
      row.append(b)
    }
    this.el.append(row)
    ui.append(this.el)
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const taken = GAME_CODES.has(e.code)
      if (taken && !e.shiftKey) return // Step 98: the game's key; Shift for the debug one
      const k = KEYS[e.key.toLowerCase()]
      if (!k) return
      if (taken) e.stopImmediatePropagation() // (and the game doesn't also open its map, throw a grenade...)
      k.fn(game)
    }, true)
  }

  /** Call at the end of each frame with this frame's game time (ms). */
  update(dt: number, frameMs: number): void {
    this.frames++
    this.t += dt
    this.ms += (frameMs - this.ms) * 0.1
    if (this.t < 0.25) return
    this.fps = this.frames / this.t
    this.frames = 0
    this.t = 0
    const g = this.game
    const info = g.stage.renderer.info.render
    const h = g.horde
    const alive = h ? h.aliveCount : 0
    const ev = g.events.recent.map((r) => `  ${r.name} ${short(r.e)}`).join('\n')
    this.text.textContent =
      `fps ${this.fps.toFixed(0)}   game ${this.ms.toFixed(1)} ms   tier ${g.perf.tier}\n` +
      `tris ${(info.triangles / 1000).toFixed(0)}k   draws ${info.calls}\n` +
      `zombies ${alive} alive / ${h ? h.all.length : 0} pooled   squad ${g.squad ? g.squad.aliveCount : 0}\n` +
      `state ${g.state.state} (${g.state.mode})   wave ${h ? h.wave : 0}${h?.inBreak ? ` break ${h.breakT.toFixed(0)}s` : ''}   hp ${g.hp.toFixed(0)}\n` +
      `pos ${g.player.pos.x.toFixed(1)}, ${g.player.pos.y.toFixed(1)}, ${g.player.pos.z.toFixed(1)}${g.fogOff ? '   FOG OFF' : ''}\n` +
      `barricades ${g.barricades ? g.barricades.state.layers.join(' ') : '-'}\n` +
      `pay ${g.wallet.pay} (earned ${g.wallet.earned})   stamina ${g.stamina.value.toFixed(0)}   noise ${g.feet?.kind || '-'} ${g.feet?.radius ?? 0} m   seen from ${g.sightRange.toFixed(0)} m\n` +
      `events:\n${ev}`
  }
}

function short(e: unknown): string {
  if (!e || typeof e !== 'object') return ''
  const o = e as Record<string, unknown>
  return Object.entries(o).filter(([, v]) => typeof v !== 'object').map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v * 10) / 10 : v}`).join(' ')
}
