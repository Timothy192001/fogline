// Genre C17: the dawn screen and the end screen. At each dawn the day is run (campaign.ts dawn()) and saved, and this
// screen shows the night's report, stock (days left), the people, the build queue, research, a map of Ridgeway
// (outposts, nests, the next swarm's side and countdown) and tonight's omens. The end screen shows how it ended.
// Phone-sized buttons; the clock stands still while either is open.
import { BLOCKS } from './ridgeway.ts'
import { BUILDINGS } from './buildings.ts'
import { RESEARCH, daysLeft as researchDays, pointsPerDay } from './research.ts'
import { daysLeft, SUPPLIES } from './colony.ts'
import { HOLDFAST_DIFFICULTY, type Side } from './swarms.ts'
import { epitaph, type HoldfastSave } from './campaign.ts'
import { OMEN_CARDS } from '../../director/omens.ts'
import type { Tracker } from '../../genre/track.ts'

export interface DayHost {
  ui: HTMLElement
  save(): HoldfastSave
  /** The next swarm not yet met: its sides, hours from now, size, and whether it is the last. */
  nextSwarm(): { sides: Side[]; inHours: number; size: number; final: boolean } | null
  researchers(): number
  openRoster(): void
  openResearch(): void
  onToggle(open: boolean): void
  /** The end screen's button: back to the Holdfast card. */
  quit(): void
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const BTN = 'min-height:44px;padding:0 16px;border-radius:9px;border:1px solid #8a7a5a;background:#2a2620;color:#efe6d2;font:600 15px system-ui'
const BOX = 'flex:1 1 250px;min-width:0;margin:0;padding:8px 10px;border:1px solid #4a4236;border-radius:10px;background:#1e1b17'
const SHORT: Record<string, string> = { 'Car park': 'Car park', 'The Holdfast': 'Holdfast', 'Police Post': 'Police', 'Playing field': 'Field' }
const SIDE_NAME: Record<Side, string> = { N: 'the north', E: 'the east', S: 'the south', W: 'the west' }

export class DayScreen {
  readonly el: HTMLElement
  private report: string[] = []
  private readonly h: DayHost
  /** 'day' (dawn) or 'end' (won or lost). */
  kind: 'day' | 'end' = 'day'

  constructor(h: DayHost, t: Tracker) {
    this.h = h
    this.el = t.track(document.createElement('div'))
    this.el.className = 'overlay genre-day'
    this.el.hidden = true
    this.el.style.cssText = 'position:fixed;inset:0;z-index:9;background:rgba(14,12,10,.95);color:#efe6d2;font:14px system-ui,sans-serif;overflow-y:auto;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))'
    this.el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
      if (a === 'go') this.close()
      if (a === 'roster') { this.close(); h.openRoster() }
      if (a === 'research') { this.close(); h.openResearch() }
      if (a === 'quit') { this.close(); h.quit() }
    })
    h.ui.append(this.el)
  }

  get isOpen(): boolean { return !this.el.hidden }
  /** Dawn: show the day's report. */
  open(report: string[]): void { this.kind = 'day'; this.report = report; this.render(); this.el.hidden = false; this.h.onToggle(true) }
  /** The campaign is over. */
  end(): void { this.kind = 'end'; this.renderEnd(); this.el.hidden = false; this.h.onToggle(true) }
  close(): void { if (this.el.hidden) return; this.el.hidden = true; this.h.onToggle(false) }

  render(): void {
    const s = this.h.save(), c = s.colony
    const left = daysLeft(c)
    const stock = SUPPLIES.map((k) => {
      const d = left[k]
      const warn = d < 2 ? '#e89a7a' : d < 4 ? '#e8d8a8' : '#cfc4ac'
      return `<li><b>${Math.floor(c.stock[k])}</b> ${k}<small style="color:${warn}">${isFinite(d) ? ` · ${Math.floor(d)} day${Math.floor(d) === 1 ? '' : 's'} left` : ''}</small></li>`
    }).join('')
    const people = c.people.map((p) => `<li>${esc(p.name)}${s.leader?.name === p.name ? ' (leader)' : ''} · ${esc(p.job)}${p.injured > 0 ? ` · <span style="color:#e8b090">hurt ${Math.round(p.injured)}%</span>` : ''}${p.infected ? ' · <span style="color:#e89a7a">bitten</span>' : ''}</li>`).join('')
    const queue = s.placed.filter((p) => !p.done).map((p) => `<li>${esc(BUILDINGS[p.id].name)} · ${Math.round((p.bpDone / BUILDINGS[p.id].bp) * 100)}%</li>`).join('') || '<li>Nothing being built. Plan mode places buildings.</li>'
    const r = s.research
    const per = pointsPerDay({ researchers: this.h.researchers(), schools: s.outposts.filter((o) => o === 'school').length, hasBench: s.placed.some((p) => p.id === 'bench' && p.done) && c.power })
    const res = r.current ? `${esc(RESEARCH[r.current].name)}: ${Math.round(r.points)} points${per > 0 ? ` · ${researchDays(r, per)} day${researchDays(r, per) === 1 ? '' : 's'} left` : ' · no points coming in'}` : 'Nothing being researched.'
    const omens = OMEN_CARDS.filter((o) => s.omens.includes(o.id)).map((o) => `<li><b>${esc(o.name)}</b>: ${esc(o.text)}</li>`).join('') || '<li>Nothing in the air tonight.</li>'
    const sw = this.h.nextSwarm()
    const swarmLine = sw ? `${sw.final ? 'The last swarm' : `A swarm of about ${sw.size}`} from ${sw.final ? 'every side' : SIDE_NAME[sw.sides[0]]} in ${sw.inHours < 24 ? `${Math.max(1, Math.round(sw.inHours))} hours` : `${Math.floor(sw.inHours / 24)} day${Math.floor(sw.inHours / 24) === 1 ? '' : 's'}`}` : 'No more swarms.'
    const report = this.report.length ? this.report.map((l) => `<li>${esc(l)}</li>`).join('') : '<li>A quiet night.</li>'
    this.el.innerHTML = `<div style="max-width:960px;margin:0 auto"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <h2 style="margin:0;flex:1">Dawn, day ${c.day}<small style="font-weight:400;color:#cfc4ac"> · ${HOLDFAST_DIFFICULTY[s.difficulty].name} · morale ${Math.round(c.morale)} · saved</small></h2>
      <button data-a="roster" style="${BTN}">Roster</button><button data-a="research" style="${BTN}">Research</button><button data-a="go" class="genre-day-go" style="${BTN};background:#3a4a32">Start the day</button></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px">
      <section style="${BOX}" data-part="report"><h3 style="margin:2px 0">Report</h3><ul style="margin:4px 0;padding-left:18px">${report}</ul></section>
      <section style="${BOX}" data-part="stock"><h3 style="margin:2px 0">Stock</h3><ul style="margin:4px 0;padding-left:18px">${stock}</ul></section>
      <section style="${BOX}" data-part="people"><h3 style="margin:2px 0">People (${c.people.length})</h3><ul style="margin:4px 0;padding-left:18px">${people}</ul></section>
      <section style="${BOX}" data-part="build"><h3 style="margin:2px 0">Build queue</h3><ul style="margin:4px 0;padding-left:18px">${queue}</ul><h3 style="margin:8px 0 2px">Research</h3><p style="margin:2px 0">${res}</p></section>
      <section style="${BOX}" data-part="map"><h3 style="margin:2px 0">Ridgeway</h3>${this.map(s, sw)}<p style="margin:4px 0" data-part="swarm">${esc(swarmLine)}</p></section>
      <section style="${BOX}" data-part="omens"><h3 style="margin:2px 0">Omens for tonight</h3><ul style="margin:4px 0;padding-left:18px">${omens}</ul></section>
      </div></div>`
  }

  /** A 3 x 3 map: blocks, outposts (green), nests (red; crossed out when destroyed), the swarm's side. */
  private map(s: HoldfastSave, sw: ReturnType<DayHost['nextSwarm']>): string {
    const cell = 56, pad = 22, w = cell * 3 + pad * 2
    const parts: string[] = []
    for (const b of BLOCKS) {
      const x = pad + (b.gx + 1) * cell, y = pad + (b.gz + 1) * cell
      const out = s.outposts.includes(b.id as never), nest = s.nests.find((n) => n.block === b.id)
      const fill = b.id === 'holdfast' ? '#5a4a2a' : out ? '#2e4a30' : nest && !nest.dead ? '#4a2422' : '#2a2620'
      parts.push(`<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="5" fill="${fill}" stroke="#6a5e48"/>`)
      parts.push(`<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" font-size="9" fill="#efe6d2">${esc(SHORT[b.name] ?? b.name)}</text>`)
      if (nest) parts.push(nest.dead ? `<path d="M${x + 10} ${y + 10}L${x + cell - 10} ${y + cell - 10}M${x + cell - 10} ${y + 10}L${x + 10} ${y + cell - 10}" stroke="#8a8070" stroke-width="2"/>` : `<circle cx="${x + cell / 2}" cy="${y + 14}" r="5" fill="#d04030"/>`)
      if (out) parts.push(`<path d="M${x + cell / 2} ${y + 8}v12l7-4z" fill="#8ad080"/>`)
    }
    if (sw) for (const side of sw.sides) {
      const m = w / 2, e = 4
      const p = side === 'N' ? `M${m - 9} ${e}L${m + 9} ${e}L${m} ${pad - 3}z` : side === 'S' ? `M${m - 9} ${w - e}L${m + 9} ${w - e}L${m} ${w - pad + 3}z`
        : side === 'W' ? `M${e} ${m - 9}L${e} ${m + 9}L${pad - 3} ${m}z` : `M${w - e} ${m - 9}L${w - e} ${m + 9}L${w - pad + 3} ${m}z`
      parts.push(`<path d="${p}" fill="#ff8040"/>`)
    }
    return `<svg viewBox="0 0 ${w} ${w}" width="${w}" height="${w}" style="display:block;margin:4px auto;max-width:100%">${parts.join('')}</svg>`
  }

  renderEnd(): void {
    const s = this.h.save(), e = epitaph(s)
    const won = s.over === 'won'
    this.el.innerHTML = `<div style="max-width:640px;margin:0 auto;text-align:center" class="genre-end" data-over="${s.over ?? ''}">
      <h2 style="margin:14px 0 4px;font-size:26px">${won ? 'Ridgeway held' : 'The Holdfast fell'}</h2>
      <p style="margin:0 0 12px;color:#cfc4ac">${HOLDFAST_DIFFICULTY[s.difficulty].name} · ${e.daysHeld} day${e.daysHeld === 1 ? '' : 's'} held · ${e.swarms} swarm${e.swarms === 1 ? '' : 's'} held · ${e.nests} nest${e.nests === 1 ? '' : 's'} destroyed</p>
      <p style="margin:0 0 14px;font-style:italic;font-size:16px">${esc(e.line)}</p>
      <div style="display:flex;flex-wrap:wrap;gap:10px;text-align:left">
      <section style="${BOX}"><h3 style="margin:2px 0">${won ? 'Saved' : 'Still standing'}</h3><ul style="margin:4px 0;padding-left:18px">${e.saved.map((n) => `<li>${esc(n)}</li>`).join('') || '<li>No one.</li>'}</ul></section>
      <section style="${BOX}"><h3 style="margin:2px 0">Lost</h3><ul style="margin:4px 0;padding-left:18px">${e.lost.map((n) => `<li>${esc(n)}</li>`).join('') || '<li>No one.</li>'}</ul></section></div>
      <p style="margin-top:16px"><button data-a="quit" class="genre-end-quit" style="${BTN}">Back to the Holdfast card</button></p></div>`
  }
}
