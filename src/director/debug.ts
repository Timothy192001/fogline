// Genre B5: the Director debug overlay. Only with ?debug&director, only in Hold the Line, and it only WATCHES:
// it feeds Intensity and a Director from the game's own events and shows what the Director would do
// (state, intensity, spawn multiplier, mobs / specials / bosses it would send). Nothing in the game changes.
// Loaded with a dynamic import, so it costs nothing without the flags.
import { Intensity, INTENSITY } from './intensity.ts'
import { Director, DIRECTOR, type DirectorOutput } from './director.ts'

interface XZ { x: number; z: number }
/** What the overlay needs from the game (game.ts passes these; kept small so the game file barely changes). */
export interface Watched {
  on(name: 'playerHurt', fn: (e: { dmg: number; hp: number }) => void): () => void
  on(name: 'playerDowned', fn: (e: { times: number }) => void): () => void
  on(name: 'zombieKilled', fn: (e: { at: XZ }) => void): () => void
  player(): XZ
  maxHp(): number
  zombies(): Iterable<{ alive: boolean; pos: XZ }>
  /** The wave's own cap on zombies up at once. */
  maxAlive(): number
}

/** Tim: overlay look. history = seconds of intensity shown in the strip; marks = letters for each state. */
export const DIRECTOR_DEBUG = {
  historySec: 60,
  sampleSec: 1,
  marks: { BUILD_UP: 'b', SUSTAIN: 'S', FADE: 'f', RELAX: '.' } as Record<string, string>,
}

/** One sample of the strip: intensity 0..100 and the state letter. */
export interface Sample { v: number; s: string }

/** Plain text for the panel (pure, tested). */
export function panelText(o: DirectorOutput, intensity: number, d: { secs: number; peaks: number }, log: readonly string[], hist: readonly Sample[]): string {
  const bars = ' ▁▂▃▄▅▆▇█'
  const strip = hist.map((h) => bars[Math.min(8, Math.round((h.v / INTENSITY.max) * 8))]).join('')
  const states = hist.map((h) => h.s).join('')
  const lines = [
    `DIRECTOR (watching only)  t ${Math.floor(d.secs)}s  peaks ${d.peaks}`,
    `state ${o.state}  intensity ${intensity.toFixed(0)}/${INTENSITY.max}  peak at ${DIRECTOR.peak}`,
    `spawn x${o.spawnMul.toFixed(2)}  music ${o.musicLayer}${o.wanderCapPerMin === null ? '' : `  wander cap ${o.wanderCapPerMin}/min`}`,
    strip,
    states,
    ...log,
  ]
  return lines.join('\n')
}

export class DirectorWatch {
  readonly intensity = new Intensity()
  readonly director: Director
  out: DirectorOutput | null = null
  readonly log: string[] = []
  readonly hist: Sample[] = []
  private offs: (() => void)[] = []
  private el: HTMLElement | null = null
  private sampleT = 0
  private drawT = 0
  /** Seconds watched. */
  secs = 0

  private readonly g: Watched

  constructor(g: Watched, parent: HTMLElement | null, seed = 1) {
    this.g = g
    this.director = new Director(seed)
    this.offs.push(g.on('playerHurt', (e) => this.intensity.hurt((e.dmg / Math.max(1, g.maxHp())) * 100)))
    this.offs.push(g.on('playerDowned', () => this.intensity.downed()))
    this.offs.push(g.on('zombieKilled', (e) => { const p = g.player(); this.intensity.killNear(Math.hypot(e.at.x - p.x, e.at.z - p.z)) }))
    if (parent && typeof document !== 'undefined') {
      const el = document.createElement('pre')
      el.className = 'director-debug'
      el.style.cssText = 'position:absolute;right:8px;top:44px;margin:0;padding:6px 8px;background:rgba(0,0,0,.6);color:#cfe;font:11px/1.3 monospace;pointer-events:none;z-index:40;white-space:pre'
      parent.appendChild(el)
      this.el = el
    }
  }

  private note(s: string): void { this.log.unshift(`${Math.floor(this.secs)}s ${s}`); this.log.length = Math.min(this.log.length, 5) }

  update(dt: number): void {
    this.secs += dt
    const p = this.g.player()
    let near = false, eng = false
    for (const z of this.g.zombies()) {
      if (!z.alive) continue
      const d = Math.hypot(z.pos.x - p.x, z.pos.z - p.z)
      if (d <= INTENSITY.engageM) eng = true
      if (d <= DIRECTOR.fadeClearM) near = true
    }
    this.intensity.update(dt, eng)
    const was = this.out?.state
    const o = this.director.update({ dt, intensity: this.intensity.value, zombieNear: near, progressM: null, maxAlive: this.g.maxAlive() })
    this.out = o
    if (was && was !== o.state) this.note(`-> ${o.state}`)
    if (o.mobNow) this.note(`would send a mob of ${o.mobNow} (${o.mobBehind} behind)`)
    if (o.specialNow) this.note(`would send a ${o.specialNow}`)
    if (o.bossNow) this.note(`would raise ${o.bossNow}`)
    this.sampleT += dt
    while (this.sampleT >= DIRECTOR_DEBUG.sampleSec) {
      this.sampleT -= DIRECTOR_DEBUG.sampleSec
      this.hist.push({ v: this.intensity.value, s: DIRECTOR_DEBUG.marks[o.state] ?? '?' })
      if (this.hist.length > DIRECTOR_DEBUG.historySec / DIRECTOR_DEBUG.sampleSec) this.hist.shift()
    }
    this.drawT -= dt
    if (this.el && this.drawT <= 0) { this.drawT = 0.25; this.el.textContent = panelText(o, this.intensity.value, { secs: this.secs, peaks: this.director.peaks }, this.log, this.hist) }
  }

  dispose(): void { for (const off of this.offs) off(); this.offs = []; this.el?.remove(); this.el = null }
}
