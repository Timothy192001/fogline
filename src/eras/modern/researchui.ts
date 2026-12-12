// Genre C15: the Research screen. The 12 nodes in their three tiers: done, being worked on (points and days left),
// open to start, or locked (and why). Points come in at dawn from researchers and School outposts, at a powered
// Research Bench (research.ts). Tap a node to work on it; switching loses the points so far. Phone-sized buttons.
import { RESEARCH, RESEARCH_IDS, nodeState, startResearch, daysLeft, pointsPerDay, RESEARCH_COST, type ResearchId, type ResearchState } from './research.ts'
import type { Tracker } from '../../genre/track.ts'

export interface ResearchHost {
  ui: HTMLElement
  state(): ResearchState
  /** Researchers working, School outposts, and whether a Research Bench stands with power. */
  sources(): { researchers: number; schools: number; bench: boolean; power: boolean }
  onToggle(open: boolean): void
  /** A node was started (the world may react). */
  started?(id: ResearchId): void
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export class ResearchScreen {
  readonly el: HTMLElement
  readonly btn: HTMLButtonElement
  private note = ''
  private readonly h: ResearchHost

  constructor(h: ResearchHost, t: Tracker) {
    this.h = h
    this.btn = t.track(document.createElement('button'))
    this.btn.className = 'genre-research-btn'
    this.btn.textContent = 'Research'
    this.btn.style.cssText = 'position:fixed;left:calc(max(12px,env(safe-area-inset-left)) + 98px);top:max(62px,calc(env(safe-area-inset-top) + 52px));z-index:6;padding:10px 14px;font:600 15px system-ui,sans-serif;color:#f0e8d4;background:rgba(30,28,24,.82);border:1px solid #8a7a5a;border-radius:10px'
    this.btn.addEventListener('click', () => this.open())
    h.ui.append(this.btn)
    this.el = t.track(document.createElement('div'))
    this.el.className = 'overlay genre-research'
    this.el.hidden = true
    this.el.style.cssText = 'position:fixed;inset:0;z-index:8;background:rgba(14,12,10,.94);color:#efe6d2;font:14px system-ui,sans-serif;overflow-y:auto;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))'
    this.el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
      if (!a) return
      if (a.dataset.a === 'close') this.close()
      if (a.dataset.a === 'node' && a.dataset.id) this.pick(a.dataset.id as ResearchId)
    })
    h.ui.append(this.el)
  }

  get isOpen(): boolean { return !this.el.hidden }
  open(): void { this.note = ''; this.render(); this.el.hidden = false; this.h.onToggle(true) }
  close(): void { this.el.hidden = true; this.h.onToggle(false) }

  private pick(id: ResearchId): void {
    const s = this.h.state(), n = nodeState(s, id)
    if (n.state === 'locked') { this.note = `${RESEARCH[id].name} ${n.why}.`; this.render(); return }
    if (n.state === 'done' || n.state === 'current') return
    const lost = s.current && s.points > 0 ? ` (${Math.round(s.points)} points on ${RESEARCH[s.current].name} lost)` : ''
    if (startResearch(s, id)) { this.note = `Working on ${RESEARCH[id].name}${lost}.`; this.h.started?.(id) }
    this.render()
  }

  render(): void {
    const s = this.h.state(), src = this.h.sources()
    const per = pointsPerDay({ researchers: src.researchers, schools: src.schools, hasBench: src.bench && src.power })
    const why = !src.bench ? 'Build a Research Bench (Plan mode) to research.' : !src.power ? 'The Research Bench needs power (a Generator with fuel).' : `${per} points a day (${src.researchers} researcher${src.researchers === 1 ? '' : 's'} x ${RESEARCH_COST.perResearcher}${src.schools ? `, ${src.schools} School x ${RESEARCH_COST.perSchool}` : ''}). Points come in at dawn.`
    const cur = s.current ? `<b>${esc(RESEARCH[s.current].name)}</b>: ${Math.round(s.points)}/${nodeState(s, s.current).cost}${per > 0 ? ` · ${daysLeft(s, per)} day${daysLeft(s, per) === 1 ? '' : 's'} left` : ''}` : 'Nothing being researched: pick one.'
    const node = (id: ResearchId) => {
      const n = nodeState(s, id), r = RESEARCH[id]
      const bg = n.state === 'done' ? '#2e4430' : n.state === 'current' ? '#3a4a5a' : n.state === 'open' ? '#2a2620' : '#1c1a17'
      const tag = n.state === 'done' ? 'done' : n.state === 'current' ? `${Math.round(n.points ?? 0)}/${n.cost}` : n.state === 'open' ? `${n.cost} pts` : 'locked'
      const bar = n.state === 'current' ? `<div style="height:4px;margin-top:6px;border-radius:2px;background:#1a1816"><div style="height:4px;border-radius:2px;background:#8ab0d0;width:${Math.round(((n.points ?? 0) / n.cost) * 100)}%"></div></div>` : ''
      return `<button data-a="node" data-id="${id}" style="display:block;width:100%;min-height:58px;margin:6px 0;padding:8px 10px;text-align:left;border-radius:10px;border:1px solid ${n.state === 'locked' ? '#3e372c' : '#6a5e48'};background:${bg};color:${n.state === 'locked' ? '#8f8674' : '#efe6d2'};font:14px system-ui,sans-serif">
        <span style="display:flex;gap:8px"><b style="flex:1">${esc(r.name)}</b><small>${tag}</small></span><small>${esc(r.does)}</small>${bar}</button>`
    }
    const tier = (t: 1 | 2 | 3) => `<div style="flex:1 1 220px;min-width:0"><h3 style="margin:8px 0 2px;font-size:14px;color:#cfc4ac">Tier ${t} · ${RESEARCH_COST.tierCost[t]} points${t > 1 ? ` · needs ${RESEARCH_COST.needFromTierBelow} of tier ${t - 1}` : ''}</h3>${RESEARCH_IDS.filter((id) => RESEARCH[id].tier === t).map(node).join('')}</div>`
    this.el.innerHTML = `<div style="max-width:900px;margin:0 auto"><div style="display:flex;align-items:center;gap:10px"><h2 style="margin:0;flex:1">Research</h2>
      <button data-a="close" style="min-height:44px;padding:0 16px;border-radius:9px;border:1px solid #8a7a5a;background:#2a2620;color:#efe6d2;font:600 15px system-ui">Back</button></div>
      <p style="margin:8px 0 2px;color:#cfc4ac">${esc(why)}</p><p style="margin:2px 0 6px">${cur}</p>${this.note ? `<p style="margin:2px 0 6px;color:#e8d8a8">${esc(this.note)}</p>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:12px">${tier(1)}${tier(2)}${tier(3)}</div></div>`
  }
}
