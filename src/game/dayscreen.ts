// Last Stand's day screen (plan Step 56): between two nights. Placeholder tabs for now (Supplies, Squad, Base,
// Raids, Orders; Steps 61-85 fill them) and Stand to, which starts the next night. Plain DOM, styled in style.css.
import type { CraftRow, RecipeId } from './crafting.ts'
import { craftHtml } from './craftview.ts'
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
  /** Step 62: the crafting list. */
  craft: CraftRow[]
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
  private info: DayInfo | null = null
  onStandTo: (() => void) | null = null
  onQuit: (() => void) | null = null
  onHandIn: (() => void) | null = null
  onCraft: ((id: RecipeId) => void) | null = null
  onTake: ((id: string) => void) | null = null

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
      else if (a.startsWith('tab-')) { this.tab = a.slice(4); this.draw() }
    })
  }

  get isOpen(): boolean { return !this.el.hidden }

  open(info: DayInfo): void {
    this.info = info
    this.el.hidden = false
    this.draw()
  }

  close(): void { this.el.hidden = true }

  private body(): string {
    const d = this.info!
    switch (this.tab) {
      case 'squad':
        return `<p>${d.menAlive} of ${d.menAll} men still in the line.</p>` +
          (d.lost.length ? `<p class="dim">Lost: ${d.lost.join(', ')}.</p>` : '<p class="dim">No one lost yet.</p>') +
          '<p class="dim">The dead stay dead. Names, traits and skills come later.</p>'
      case 'supplies': {
        const h = d.handIn, gain = SUPPLY_IDS.filter((k) => h[k] > 0).map((k) => `+${fmt(h[k])} ${SUPPLIES.names[k].toLowerCase()}`)
        return `<table class="sup-table">${SUPPLY_IDS.map((k) => `<tr class="${d.short.includes(k) ? 'short' : ''}"><td>${SUPPLIES.names[k]}</td><td>${fmt(d.supplies[k])}</td><td>${this.left(k)}</td></tr>`).join('')}</table>` +
          (d.short.length ? `<p class="warn">Ran short last night: ${d.short.map((k) => SUPPLIES.names[k].toLowerCase()).join(', ')}.${d.short.includes('ammo') ? ' The men are counting their rounds.' : ''}${d.short.includes('food') ? ' Hungry men start the night weak.' : ''}</p>` : '') +
          (gain.length || d.storeIn ? `<button data-a="handin" class="handin">Put your finds in the dump${gain.length ? ': ' + gain.join(', ') : ''}${d.storeIn ? `${gain.length ? ', ' : ': '}${d.storeIn} other thing${d.storeIn === 1 ? '' : 's'} into its store` : ''}</button>` : '<p class="dim">Nothing you carry for the dump. Search the line and no-man\'s-land at night, then drop off at the supply dump in the support trench.</p>') +
          `<h3 class="day-h">In the dump</h3>` + (d.store.length ? `<div class="craft-list">${d.store.map((s) => `<div class="craft-row"><span class="craft-name">${s.name}${s.n > 1 ? ` <b>×${s.n}</b>` : ''}</span><button data-a="take-${s.id}">Take</button></div>`).join('')}</div>` : '<p class="dim">Nothing but the section\'s supplies. Crafting here uses what\'s in the dump too.</p>')
      }
      case 'make': return '<p class="dim">Make things from what you carry. Some need a facility in the line.</p>' + craftHtml(d.craft)
      case 'base': return '<p class="dim">Aid Post, Workshop, Field Kitchen and bunks: coming soon.</p>'
      case 'raids': return '<p class="dim">Raids over the top: coming soon.</p>'
      default: return '<p class="dim">Orders from HQ on the field telephone: coming soon.</p>'
    }
  }

  /** "3 nights" left of supply k at tonight's rate. */
  private left(k: Supply): string {
    const d = this.info!, men = d.menAlive + 1
    const per = k === 'food' ? men * SUPPLIES.foodPerMan : k === 'fuel' ? SUPPLIES.fuelPerNight : k === 'ammo' ? men * SUPPLIES.ammoPerMan : 0
    if (!per) return k === 'materials' ? 'for building' : 'for the wounded'
    const n = nightsLeft(d.supplies[k], per)
    return n === 0 ? 'none left' : `${n} night${n === 1 ? '' : 's'}`
  }

  private draw(): void {
    const d = this.info!
    this.el.innerHTML = `
      <section class="panel day-panel">
        <h2>${d.night === 1 ? 'Last Stand' : `Day ${d.night - 1}`}</h2>
        <p class="day-sub">${d.night === 1 ? 'Dusk is coming. The first night in the line.' : `Night ${d.night - 1} held. ${d.kills.toLocaleString('en-GB')} of them put down so far.`}</p>
        <div class="sup-bar">${SUPPLY_IDS.map((k) => `<span class="${d.short.includes(k) || this.left(k) === 'none left' ? 'short' : ''}"><b>${SUPPLIES.names[k]}</b>${fmt(d.supplies[k])}<small>${this.left(k)}</small></span>`).join('')}</div>
        <div class="day-tabs">${TABS.map(([id, t]) => `<button data-a="tab-${id}" class="${id === this.tab ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="day-body">${this.body()}</div>
        <button data-a="standto" class="big">Stand to · Night ${d.night} of ${d.nights}</button>
        <button data-a="quit" class="day-quit">Main menu (saved)</button>
      </section>`
  }
}

const fmt = (x: number): string => (Math.round(x * 10) / 10).toLocaleString('en-GB')
