// Genre C9.2: the Roster screen. Everyone in the colony: a face badge (initials, until Character Forge faces), traits,
// standing, morale, health, a job picker, home; "Play as" switches you to anyone at the Holdfast; "Call on the
// radio" (a Radio Mast with power, once a day) may bring someone in.
import { JOB_IDS, MODERN_TRAITS, type JobId, type Survivor } from './people.ts'
import { TRAITS } from '../../game/rules/people.ts'
import type { Tracker } from '../../genre/track.ts'

export interface RosterHost {
  ui: HTMLElement
  people(): Survivor[]
  playing(): string
  /** Radio: null when it can't be used today (why), otherwise call it. */
  radio(): { can: boolean; why: string }
  callRadio(): string
  playAs(name: string): void
  /** Opened / closed (the world pauses its controls). */
  onToggle(open: boolean): void
  /** C16: the colony's leader, choosing one (a Pillar) or none; the leader roles. */
  leader?(): { name: string; role: string } | null
  makeLeader?(name: string | null, role: string | null): string
  roles?: { id: string; name: string; does: string }[]
  /** C16: the Broker's Market Stall (null when there is none): the rate today, and a trade. */
  market?(): { give: number; trader: boolean } | null
  trade?(give: string, get: string): string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const JOB_NAMES: Record<JobId, string> = { idle: 'Resting', scavenger: 'Scavenger', builder: 'Builder', guard: 'Guard', farmer: 'Farmer', medic: 'Medic', mechanic: 'Mechanic', researcher: 'Researcher' }

export class Roster {
  readonly el: HTMLElement
  readonly btn: HTMLButtonElement
  private readonly h: RosterHost
  private note = ''

  constructor(h: RosterHost, t: Tracker) {
    this.h = h
    this.btn = t.track(document.createElement('button'))
    this.btn.className = 'genre-roster-btn'
    this.btn.textContent = 'Roster'
    this.btn.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));top:max(62px,calc(env(safe-area-inset-top) + 52px));z-index:6;padding:10px 16px;font:600 15px system-ui,sans-serif;color:#f0e8d4;background:rgba(30,28,24,.82);border:1px solid #8a7a5a;border-radius:10px'
    this.btn.addEventListener('click', () => this.open())
    h.ui.append(this.btn)
    this.el = t.track(document.createElement('div'))
    this.el.className = 'overlay genre-roster'
    this.el.hidden = true
    this.el.style.cssText = 'position:fixed;inset:0;z-index:8;background:rgba(14,12,10,.94);color:#efe6d2;font:14px system-ui,sans-serif;overflow-y:auto;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))'
    this.el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
      if (!a) return
      if (a.dataset.a === 'close') this.close()
      if (a.dataset.a === 'radio') { this.note = this.h.callRadio(); this.render() }
      if (a.dataset.a === 'lead' && a.dataset.n && this.h.makeLeader) {
        const sel = this.el.querySelector<HTMLSelectElement>(`select[data-role="${CSS.escape(a.dataset.n)}"]`)
        this.note = this.h.makeLeader(a.dataset.n, sel?.value ?? null); this.render()
      }
      if (a.dataset.a === 'unlead' && this.h.makeLeader) { this.note = this.h.makeLeader(null, null); this.render() }
      if (a.dataset.a === 'trade' && this.h.trade) {
        const g = this.el.querySelector<HTMLSelectElement>('select[data-give]'), w = this.el.querySelector<HTMLSelectElement>('select[data-get]')
        if (g && w) { this.note = this.h.trade(g.value, w.value); this.render() }
      }
      if (a.dataset.a === 'play' && a.dataset.n) { this.h.playAs(a.dataset.n); this.note = `You are playing as ${a.dataset.n === 'You' ? 'yourself' : a.dataset.n}.`; this.render() }
    })
    this.el.addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement
      if (sel.dataset.job === undefined) return
      const p = this.h.people().find((x) => x.name === sel.dataset.job)
      if (p) { p.job = sel.value as JobId; this.note = `${p.name} is now ${JOB_NAMES[p.job].toLowerCase()}.`; this.render() }
    })
    h.ui.append(this.el)
  }

  get isOpen(): boolean { return !this.el.hidden }
  open(): void { this.note = ''; this.render(); this.el.hidden = false; this.h.onToggle(true) }
  close(): void { this.el.hidden = true; this.h.onToggle(false) }

  render(): void {
    const ps = this.h.people(), me = this.h.playing(), r = this.h.radio()
    const lead = this.h.leader?.() ?? null, roles = this.h.roles ?? []
    const btn = 'min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #8a7a5a;background:#2a2620;color:#efe6d2'
    const leadRow = (p: Survivor) => {
      if (!this.h.makeLeader || !roles.length) return ''
      if (lead?.name === p.name) return `<div style="display:flex;gap:8px;margin-top:6px;align-items:center"><span style="flex:1"><b style="color:#e8c870">Leader: ${esc(roles.find((x) => x.id === lead.role)?.name ?? lead.role)}</b></span><button data-a="unlead" style="${btn}">Step down</button></div>`
      if (p.standing !== 'pillar') return ''
      const opts = roles.map((x) => `<option value="${x.id}">${esc(x.name)}: ${esc(x.does)}</option>`).join('')
      return `<div style="display:flex;gap:8px;margin-top:6px"><select data-role="${esc(p.name)}" style="flex:1;min-width:0;min-height:44px;font:13px system-ui;background:#2e2822;color:#efe6d2;border:1px solid #6a5e48;border-radius:8px">${opts}</select><button data-a="lead" data-n="${esc(p.name)}" style="${btn}">Make leader</button></div>`
    }
    const mk = this.h.market?.() ?? null
    const sup = ['food', 'medicine', 'ammo', 'materials', 'fuel']
    const supOpts = (sel: string) => sup.map((s) => `<option value="${s}"${s === sel ? ' selected' : ''}>${s}</option>`).join('')
    const sel = 'flex:1;min-width:0;min-height:44px;font:14px system-ui;background:#2e2822;color:#efe6d2;border:1px solid #6a5e48;border-radius:8px'
    const market = mk ? `<div style="padding:10px;margin:8px 0;border:1px solid #6a5a3a;border-radius:10px;background:#28241c"><b>Market Stall</b> <small>· ${mk.give} for 1${mk.trader ? ' (a trader is here today)' : ''}</small>
      <div style="display:flex;gap:8px;margin-top:6px;align-items:center"><select data-give style="${sel}">${supOpts('food')}</select><span>for 1</span><select data-get style="${sel}">${supOpts('medicine')}</select><button data-a="trade" style="${btn}">Trade</button></div></div>` : ''
    const card = (p: Survivor) => {
      const ini = p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
      const traits = [...p.traits.map((t) => TRAITS[t]?.name ?? t), ...p.modern.map((t) => MODERN_TRAITS[t].name)].join(', ')
      const opts = JOB_IDS.map((j) => `<option value="${j}"${j === p.job ? ' selected' : ''}>${JOB_NAMES[j]}</option>`).join('')
      return `<div style="display:flex;gap:10px;align-items:flex-start;padding:10px;margin:8px 0;border:1px solid #5a4e3a;border-radius:10px;background:#221e1a">
        <div style="flex:0 0 44px;height:44px;border-radius:50%;background:#6a5a40;display:grid;place-items:center;font-weight:700">${esc(ini)}</div>
        <div style="flex:1;min-width:0"><b>${esc(p.name)}</b>${p.name === me ? ' <small>(you play)</small>' : ''} <small>· ${p.standing} (${Math.floor(p.standingXp)})</small><br>
        <small>${esc(traits) || 'no traits'}</small><br>
        <small>health ${Math.round(p.health)} · morale ${Math.round(p.morale)}${p.injured ? ` · hurt ${Math.round(p.injured)}` : ''}${p.infected ? ' · <b style="color:#e07050">bitten</b>' : ''} · home ${p.home ? esc(p.home) : 'none'}</small>
        <div style="display:flex;gap:8px;margin-top:6px"><select data-job="${esc(p.name)}" style="flex:1;min-height:44px;font:14px system-ui;background:#2e2822;color:#efe6d2;border:1px solid #6a5e48;border-radius:8px">${opts}</select>
        ${p.name === me ? '' : `<button data-a="play" data-n="${esc(p.name)}" style="min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #8a7a5a;background:#2a2620;color:#efe6d2">Play as</button>`}</div>${leadRow(p)}</div></div>`
    }
    this.el.innerHTML = `<div style="max-width:560px;margin:0 auto"><div style="display:flex;align-items:center;gap:10px"><h2 style="margin:0;flex:1">Roster · ${ps.length}</h2>
      <button data-a="close" style="min-height:44px;padding:0 16px;border-radius:9px;border:1px solid #8a7a5a;background:#2a2620;color:#efe6d2;font:600 15px system-ui">Back</button></div>
      <p style="margin:8px 0;color:#cfc4ac">${esc(this.note || 'Pick each person\'s job. Builders put up what you mark out in Plan mode; scavengers bring supplies home.')}</p>
      <button data-a="radio" ${r.can ? '' : 'disabled'} style="width:100%;min-height:46px;border-radius:9px;border:1px solid #8a7a5a;background:${r.can ? '#3a4a5a' : '#2a2620'};color:#efe6d2;font:600 15px system-ui">Call on the radio${r.can ? '' : ` (${esc(r.why)})`}</button>
      ${market}${ps.map(card).join('')}</div>`
  }
}

