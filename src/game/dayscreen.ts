// Last Stand's day screen (plan Step 56): between two nights. Placeholder tabs for now (Supplies, Squad, Base,
// Raids, Orders; Steps 61-85 fill them) and Stand to, which starts the next night. Plain DOM, styled in style.css.
import type { CraftRow, RecipeId } from './crafting.ts'
import { craftHtml } from './craftview.ts'
import { BASE, FACILITY_IDS, slotSize, slotAt, whyNot, nextCost, beds, jobs, type BaseData, type FacilityId } from './base.ts'
import { KITCHEN } from './rules/kitchen.ts'
import { SUPPLIES, SUPPLY_IDS, nightsLeft, type Stock, type Supply } from './rules/supplies.ts'

export interface DayInfo {
  night: number
  nights: number
  menAlive: number
  menAll: number
  /** Names of the men lost so far. */
  lost: string[]
  kills: number
  /** Step 61: the section's supplies, what ran short last night, and what handing in your finds would add. */
  supplies: Stock
  short: Supply[]
  handIn: Stock
  /** Step 63: what dropping off at the dump would put in its store, and what's in it. */
  storeIn: number
  store: { id: string; name: string; n: number }[]
  /** Step 64: the base's slots and facilities. */
  base: BaseData
  /** Step 65: wounded men (health %), and the Aid Post (level, what each level heals a day, medicine left). */
  wounded: { name: string; pct: number }[]
  aid: { level: number; heal: number[]; medicine: boolean }
  /** What the facilities use a day (counted into nights left). */
  upkeep: Stock
  /** Step 66: the Workshop: what it says, and a row per carried weapon (condition, and buttons: [action, label, why not]). */
  shop: { note: string; rows: { name: string; cond: string; acts: [string, string, string][] }[]; kitchen: [string, string, string][]; kitchenNote: string }
  /** Step 67: food used a night x this (the kitchen), and what's wrong in the line (shown on every tab). */
  foodMul: number
  problems: string[]
  /** Step 62: the crafting list. */
  craft: CraftRow[]
  /** Step 74: everyone in the section (traits, health %, nerve word, a bunk or not), what their traits are doing, and
   *  who came up the line this dawn. */
  people: { rows: { name: string; traits: string[]; skills: string; pct: number; nerve: string; bunk: boolean; alive: boolean }[]; works: string[]; me: string; who: string }
  arrived: string
  /** Step 80: a row per defence socket: where, what stands there (pct -1: empty), and buttons [action, label, cost, why not]. */
  defences: { where: string; name: string; does: string; pct: number; acts: [string, string, string, string][] }[]
  /** Step 81: the raid targets (chosen for tonight or not, how far out), how many may be chosen, the clock time to be back by, raids done. */
  /** Step 84: today's orders from HQ (title, what it says, the reward, taken or not), what HQ said at dawn, medals. */
  orders: { rows: { id: string; title: string; line: string; reward: string; taken: boolean }[]; note: string[]; medals: number; fail: number }
  raids: { rows: { id: string; name: string; says: string; chosen: boolean; far: number }[]; max: number; back: string; done: number; map: string; nests: { left: number; gone: number; extra: number; charges: number } }
}

const TABS: [string, string][] = [
  ['supplies', 'Supplies'],
  ['squad', 'Squad'],
  ['make', 'Make'],
  ['base', 'Base'],
  ['raids', 'Raids'],
  ['orders', 'Orders'],
]

export class DayScreen {
  private el: HTMLDivElement
  private tab = 'squad'
  /** Step 91: the tabs you came through, so Back (Esc, swipe, controller B) goes back one at a time. */
  private tabsBack: string[] = []
  private info: DayInfo | null = null
  onStandTo: (() => void) | null = null
  onQuit: (() => void) | null = null
  onHandIn: (() => void) | null = null
  onCraft: ((id: RecipeId) => void) | null = null
  onTake: ((id: string) => void) | null = null
  /** Step 66: a Workshop button (repair or mod). */
  onShop: ((act: string) => void) | null = null
  /** Step 77: play as the man at place `i` in the line. */
  onPlayAs: ((i: number) => void) | null = null
  /** Step 80: place ('p-socket-kind') or repair ('r-socket') a defence. */
  onDefence: ((act: string) => void) | null = null
  /** Step 81: choose or drop a raid target. */
  onRaid: ((id: string) => void) | null = null
  /** Step 84: take (or drop) an order from HQ. */
  onOrder: ((id: string) => void) | null = null
  /** Step 64: order work at a slot (a new facility, or the next level when `id` is missing). */
  onBuild: ((slot: number, id?: FacilityId) => void) | null = null

  constructor(root: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'overlay day'
    this.el.hidden = true
    root.append(this.el)
    this.el.addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-craft]')
      if (c) { this.onCraft?.(c.dataset.craft as RecipeId); return }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
      if (!b) return
      const a = b.dataset.a!
      if (a === 'standto') this.onStandTo?.()
      else if (a === 'quit') this.onQuit?.()
      else if (a === 'handin') this.onHandIn?.()
      else if (a.startsWith('take-')) this.onTake?.(a.slice(5))
      else if (a.startsWith('wk-')) this.onShop?.(a.slice(3))
      else if (a.startsWith('hq-')) this.onOrder?.(a.slice(3))
      else if (a.startsWith('raid-')) this.onRaid?.(a.slice(5))
      else if (a.startsWith('def-')) this.onDefence?.(a.slice(4))
      else if (a.startsWith('play-')) this.onPlayAs?.(Number(a.slice(5)))
      else if (a.startsWith('build-')) { const [, i, id] = a.split('-'); this.onBuild?.(Number(i), (id || undefined) as FacilityId | undefined) }
      else if (a.startsWith('tab-')) { const t = a.slice(4); if (t !== this.tab) { this.tabsBack = [...this.tabsBack, this.tab].slice(-8); this.tab = t; this.draw() } }
      else if (a === 'tabback' && this.tabsBack.length) { this.tab = this.tabsBack[this.tabsBack.length - 1]; this.tabsBack = this.tabsBack.slice(0, -1); this.draw() }
    })
  }

  get isOpen(): boolean { return !this.el.hidden }

  open(info: DayInfo): void {
    if (this.el.hidden) this.tabsBack = [] // a new day: no tabs to go back through
    this.info = info
    this.el.hidden = false
    this.draw()
  }

  close(): void { this.el.hidden = true }

  private body(): string {
    const d = this.info!
    switch (this.tab) {
      case 'squad': {
        const P = d.people
        return `<p>${d.menAlive} of ${d.menAll} men still in the line.${d.lost.length ? ` <span class="dim">Lost: ${d.lost.join(', ')}. The dead stay dead.</span>` : ''}</p>` +
          (d.arrived ? `<p class="good">${d.arrived}</p>` : '') +
          `<p class="dim">${d.aid.level ? `Aid Post level ${d.aid.level}: wounds heal ${Math.round(d.aid.heal[d.aid.level] * 100)}% a day${d.aid.medicine ? '' : ' <span class="warn">but there is no medicine</span>'}.` : `No Aid Post: wounds heal ${Math.round(d.aid.heal[0] * 100)}% a day. Build one on the Base tab.`}${d.wounded.length ? ` ${d.wounded.length} wounded ${d.wounded.length === 1 ? 'man starts' : 'men start'} the night hurt.` : ''}</p>` +
          (P.works.length ? `<h3 class="day-h">Traits at work</h3><ul class="traits">${P.works.map((w) => `<li>${w}</li>`).join('')}</ul>` : '') +
          `<h3 class="day-h">You: ${P.who}</h3><p class="dim">${P.me}</p>` +
          `<h3 class="day-h">The section</h3><div class="men">${P.rows.map((m, i) => `<div class="man${m.alive ? '' : ' dead'}"><b>${m.name}</b><span class="dim">${m.traits.join(' · ')}${m.skills ? `<br><i>${m.skills}</i>` : ''}</span>${m.alive ? `<span class="${m.pct < 60 ? 'warn' : ''}">${m.pct}%</span><span class="${m.nerve === 'Shaken' || m.nerve === 'Panicking' ? 'warn' : 'dim'}">${m.nerve}</span><span class="dim">${m.bunk ? 'bunk' : 'no bunk'}</span><button data-a="play-${i}" class="play-as" title="Play as ${m.name}: you take his place, he takes yours">Play as</button>` : '<span class="dim">fallen</span>'}</div>`).join('')}</div>` +
          '<p class="dim">A new man comes up the line every few nights to fill a dead man\'s place.</p>'
      }
      case 'supplies': {
        const h = d.handIn, gain = SUPPLY_IDS.filter((k) => h[k] > 0).map((k) => `+${fmt(h[k])} ${SUPPLIES.names[k].toLowerCase()}`)
        return `<table class="sup-table">${SUPPLY_IDS.map((k) => `<tr class="${d.short.includes(k) ? 'short' : ''}"><td>${SUPPLIES.names[k]}</td><td>${fmt(d.supplies[k])}</td><td>${this.left(k)}</td></tr>`).join('')}</table>` +
          (d.short.length ? `<p class="warn">Ran short last night: ${d.short.map((k) => SUPPLIES.names[k].toLowerCase()).join(', ')}.${d.short.includes('ammo') ? ' The men are counting their rounds.' : ''}${d.short.includes('food') ? ' Hungry men start the night weak.' : ''}</p>` : '') +
          (gain.length || d.storeIn ? `<button data-a="handin" class="handin">Put your finds in the dump${gain.length ? ': ' + gain.join(', ') : ''}${d.storeIn ? `${gain.length ? ', ' : ': '}${d.storeIn} other thing${d.storeIn === 1 ? '' : 's'} into its store` : ''}</button>` : '<p class="dim">Nothing you carry for the dump. Search the line and no-man\'s-land at night, then drop off at the supply dump in the support trench.</p>') +
          `<h3 class="day-h">In the dump</h3>` + (d.store.length ? `<div class="craft-list">${d.store.map((s) => `<div class="craft-row"><span class="craft-name">${s.name}${s.n > 1 ? ` <b>×${s.n}</b>` : ''}</span><button data-a="take-${s.id}">Take</button></div>`).join('')}</div>` : '<p class="dim">Nothing but the section\'s supplies. Crafting here uses what\'s in the dump too.</p>')
      }
      case 'make': return '<p class="dim">Make things from what you carry and what\'s in the dump. Some need a facility in the line.</p>' + craftHtml(d.craft) +
        `<h3 class="day-h">Workshop</h3><p class="dim">${d.shop.note}</p>` +
        (d.shop.rows.length ? `<div class="craft-list">${d.shop.rows.map((r) => `<div class="craft-row shop"><span class="craft-name">${r.name} <i>${r.cond}</i></span><span class="slot-opts">${r.acts.map(([a, l, why]) => `<button data-a="wk-${a}"${why ? ' disabled' : ''} title="${why}">${l}</button>`).join('')}</span></div>`).join('')}</div>` : '') +
        `<h3 class="day-h">Field Kitchen</h3><p class="dim">${d.shop.kitchenNote}</p>` + (d.shop.kitchen.length ? `<div class="slot-opts">${d.shop.kitchen.map(([a, l, why]) => `<button data-a="wk-${a}"${why ? ' disabled' : ''} title="${why}">${l}</button>`).join('')}</div>` : '')
      case 'base': return this.baseTab()
      case 'raids': return this.raidsTab()
      default: return this.ordersTab()
    }
  }

  /** Step 64: the slots along the support trench: what stands in each, what it does, and work to order. */
  private baseTab(): string {
    const d = this.info!, b = d.base
    const cost = (c: Partial<Stock> | null) => (c ? SUPPLY_IDS.filter((k) => c[k]).map((k) => `${c[k]} ${SUPPLIES.names[k].toLowerCase()}`).join(' + ') : '')
    const up = (u: Partial<Stock>) => SUPPLY_IDS.filter((k) => u[k]).map((k) => `${u[k]} ${SUPPLIES.names[k].toLowerCase()}`).join(' + ')
    const where = (i: number) => { const x = slotAt(i)[0]; return x < -10 ? 'west end' : x > 10 ? 'east end' : 'by the comm trench' }
    const work = jobs(b).length, men = this.info!.menAlive + 1, bed = beds(b)
    const rows = b.slots.map((s, i) => {
      const size = slotSize(i)
      if (!s) {
        const opts = FACILITY_IDS.filter((id) => BASE.facilities[id].size === size).map((id) => {
          const why = whyNot(b, i, d.supplies, id)
          return `<button data-a="build-${i}-${id}"${why ? ' disabled' : ''} title="${why}">${BASE.facilities[id].name}<small>${cost(nextCost(b, i, id))}</small></button>`
        }).join('')
        return `<div class="slot empty"><span class="slot-name">${size === 'large' ? 'Large' : 'Small'} slot · ${where(i)}</span><div class="slot-opts">${opts}</div></div>`
      }
      const f = BASE.facilities[s.id], lv = s.level ? f.levels[s.level - 1] : null
      const nxt = s.next ? `<em>Being built tonight${s.level ? ` (to level ${s.next})` : ''}: ${BASE.workers} men off the line</em>` : ''
      const why = s.next ? '' : whyNot(b, i, d.supplies)
      const upBtn = s.next || s.level >= f.levels.length ? '' : `<button data-a="build-${i}"${why ? ' disabled' : ''} title="${why}">Level ${s.level + 1}<small>${cost(nextCost(b, i))}</small></button>`
      return `<div class="slot"><span class="slot-name">${f.name}${s.level ? ` · level ${s.level}` : ''}<i>${lv ? lv.does + (up(lv.upkeep) ? ` · uses ${up(lv.upkeep)} a day` : '') : f.levels[0].does}</i>${nxt}</span><div class="slot-opts">${upBtn}</div></div>`
    }).join('')
    return `<p class="dim">Build in the slots along the support trench with materials. Work is done in the next night by a party of ${BASE.workers} men a job, off the fire step till dawn.</p>` +
      `<p>Beds: ${bed + KITCHEN.startBeds} for ${men} men (${KITCHEN.startBeds} in the line's dugouts)${bed + KITCHEN.startBeds < men ? ' <span class="warn">(short)</span>' : ''}${work ? ` · ${work} job${work === 1 ? '' : 's'} tonight` : ''}</p>` +
      `<div class="slots">${rows}</div>` + this.defenceRows()
  }

  /** Step 81: choose tonight's raid targets. */
  private raidsTab(): string {
    const R = this.info!.raids, n = R.rows.filter((r) => r.chosen).length
    return `<p>Choose up to ${R.max} targets for tonight. Go over the top by the ladders, search everything there, and be back in the line by <b>${R.back} to dawn</b>: the small hours bring the Big Push out of the fog.</p>` +
      R.map + '<p class="dim">Take a man with you (hold use for Orders: Follow me). He searches with you, quicker, and carries a find of his own home, if he lives.</p>' +
      `<div class="slots">${R.rows.map((r) => `<div class="slot${r.chosen ? '' : ' empty'}"><span class="slot-name">${r.name} · ${r.far} m out<i>${r.says}</i></span><div class="slot-opts"><button data-a="raid-${r.id}"${!r.chosen && n >= R.max ? ' disabled title="Two a night"' : ''} class="${r.chosen ? 'on' : ''}">${r.chosen ? 'Chosen ✓' : 'Raid it'}</button></div></div>`).join('')}</div>` +
      (R.done ? `<p class="dim">Raids brought home so far: ${R.done}.</p>` : '') +
      `<h3 class="day-h">Nests</h3><p>${R.nests.left ? `${R.nests.left} nest${R.nests.left === 1 ? '' : 's'} growing out in no-man's-land (marked on the map), sending about <b>${R.nests.extra}</b> more of them a night.` : 'No nests growing out there now.'}${R.nests.gone ? ` ${R.nests.gone} blown up so far.` : ''}</p>` +
      `<p class="dim">Blow one with a demolition charge: hold use on the nest to plant it, then get clear and hold off what it sends until it goes up. Charges are made at the Workshop (Make tab) or found. You have ${R.nests.charges}.</p>`
  }

  /** Step 84: the field telephone: today's orders from HQ. All optional. */
  private ordersTab(): string {
    const O = this.info!.orders
    return (O.note.length ? `<div class="hq-note">${O.note.map((n) => `<p>${n}</p>`).join('')}</div>` : '') +
      (O.rows.length
        ? `<p>The field telephone rang at first light. Orders from HQ for tonight. Take the ones you want: done by dawn, HQ sends the reward; taken and not done, the section's nerve takes a knock (−${O.fail}).</p>` +
          `<div class="slots">${O.rows.map((r) => `<div class="slot${r.taken ? '' : ' empty'}"><span class="slot-name">${r.title}<i>${r.line}</i><em>Reward: ${r.reward}</em></span><div class="slot-opts"><button data-a="hq-${r.id}" class="${r.taken ? 'on' : ''}">${r.taken ? 'Taken ✓' : 'Accept'}</button></div></div>`).join('')}</div>`
        : '<p class="dim">No orders from HQ today. The telephone is quiet.</p>') +
      (O.medals ? `<p class="dim">Medals won by the section: ${O.medals}.</p>` : '')
  }

  /** Step 80: the defence sockets out in no-man's-land and on the fire step. */
  private defenceRows(): string {
    const btn = ([a, l, c, why]: [string, string, string, string]) => `<button data-a="def-${a}"${why ? ' disabled' : ''} title="${why}">${l}<small>${c}</small></button>`
    return '<h3 class="day-h">Defences</h3><p class="dim">Put defences in the sockets out past the wire and on the fire step. They stand from tonight, take a beating, and cost materials to put right.</p>' +
      `<div class="slots">${this.info!.defences.map((r) => r.pct < 0
        ? `<div class="slot empty"><span class="slot-name">Empty · ${r.where}</span><div class="slot-opts">${r.acts.map(btn).join('')}</div></div>`
        : `<div class="slot"><span class="slot-name">${r.name} · <span class="${r.pct < 50 ? 'warn' : ''}">${r.pct <= 0 ? 'wrecked' : r.pct + '%'}</span><i>${r.where}: ${r.does}</i></span><div class="slot-opts">${r.acts.map(btn).join('')}</div></div>`).join('')}</div>`
  }

  /** "3 nights" left of supply k at tonight's rate. */
  private left(k: Supply): string {
    const d = this.info!, men = d.menAlive + 1
    const per = (k === 'food' ? men * SUPPLIES.foodPerMan * d.foodMul : k === 'fuel' ? SUPPLIES.fuelPerNight : k === 'ammo' ? men * SUPPLIES.ammoPerMan : 0) + (d.upkeep[k] ?? 0)
    if (!per) return k === 'materials' ? 'for building' : 'for the wounded'
    const n = nightsLeft(d.supplies[k], per)
    return n === 0 ? (d.supplies[k] > 0 ? 'under a night' : 'none left') : `${n} night${n === 1 ? '' : 's'}`
  }

  private draw(): void {
    const d = this.info!
    this.el.innerHTML = `
      <section class="panel day-panel">
        <div class="day-top"><h2>${d.night === 1 ? 'Last Stand' : `Day ${d.night - 1}`}</h2>${this.tabsBack.length ? `<button data-a="tabback" data-back class="day-back">‹ ${TABS.find(([id]) => id === this.tabsBack[this.tabsBack.length - 1])?.[1] ?? 'Back'}</button>` : ''}</div>
        <p class="day-sub">${d.night === 1 ? 'Dusk is coming. The first night in the line.' : `Night ${d.night - 1} held. ${d.kills.toLocaleString('en-GB')} of them put down so far.`}</p>
        <div class="sup-bar">${SUPPLY_IDS.map((k) => `<span class="${d.short.includes(k) || ['none left', 'under a night'].includes(this.left(k)) ? 'short' : ''}"><b>${SUPPLIES.names[k]}</b>${fmt(d.supplies[k])}<small>${this.left(k)}</small></span>`).join('')}</div>
        ${d.problems.map((p) => `<p class="day-problem">${p}</p>`).join('')}
        <div class="day-tabs" role="tablist">${TABS.map(([id, t]) => `<button data-a="tab-${id}" role="tab" aria-selected="${id === this.tab}" class="${id === this.tab ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="day-body">${this.body()}</div>
        <button data-a="standto" class="big">Stand to · Night ${d.night} of ${d.nights}</button>
        <button data-a="quit" class="day-quit">Main menu (saved)</button>
      </section>`
  }
}

const fmt = (x: number): string => (Math.round(x * 10) / 10).toLocaleString('en-GB')
