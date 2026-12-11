// The inventory screen (plan Step 58): a plain list grouped by type, big touch rows on phones. Tap a row to see what
// it's for; each row's buttons use / load / wear / equip / drop. Plain DOM, styled in style.css.
import { ITEMS, type ItemId } from './inventory.ts'
import type { CraftRow, RecipeId } from './crafting.ts'
import { craftHtml } from './craftview.ts'

export interface InvRow {
  /** 'gun:<id>' for a carried gun, else an item id. */
  key: string
  name: string
  n: number
  kg: number
  note: string
  /** Buttons: [action, label]; actions are passed back to `onAction`. */
  acts: [string, string][]
}

export interface InvView {
  groups: { label: string; rows: InvRow[] }[]
  kg: number
  limit: number
  /** "The game goes on while you look" (Last Stand) or paused (Hold the Line). */
  live: boolean
  /** Step 62: the crafting list (what you can make now first). */
  craft: CraftRow[]
}

export class InvScreen {
  private el: HTMLDivElement
  private open_ = false
  private sel = ''
  /** Step 62: 'kit' (what you carry) or 'make' (crafting). */
  private tab: 'kit' | 'make' = 'kit'
  private last: InvView | null = null
  onCraft: ((id: RecipeId) => void) | null = null
  onAction: ((key: string, act: string) => void) | null = null
  onClose: (() => void) | null = null

  constructor(root: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'overlay inv'
    this.el.hidden = true
    root.append(this.el)
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement
      const c = t.closest<HTMLElement>('[data-craft]')
      if (c) { this.onCraft?.(c.dataset.craft as RecipeId); return }
      const tb = t.closest<HTMLElement>('[data-tab]')
      if (tb) { this.tab = tb.dataset.tab === 'make' ? 'make' : 'kit'; if (this.last) this.draw(this.last); return }
      const b = t.closest<HTMLElement>('[data-act]')
      if (b) { this.onAction?.(b.dataset.key!, b.dataset.act!); return }
      if (t.closest('[data-close]')) { this.onClose?.(); return }
      const row = t.closest<HTMLElement>('[data-row]')
      if (row) { this.sel = this.sel === row.dataset.row ? '' : row.dataset.row!; this.el.querySelectorAll('.inv-row').forEach((r) => r.classList.toggle('sel', (r as HTMLElement).dataset.row === this.sel)) }
      else if (t === this.el) this.onClose?.() // tap outside the panel
    })
  }

  get isOpen(): boolean { return this.open_ }

  open(v: InvView): void { this.open_ = true; this.el.hidden = false; this.draw(v) }
  close(): void { this.open_ = false; this.el.hidden = true; this.sel = '' }

  draw(v: InvView): void {
    if (!this.open_) return
    this.last = v
    const over = v.kg > v.limit
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    const kg = (x: number) => (x >= 10 ? x.toFixed(0) : x.toFixed(1))
    this.el.innerHTML = `
      <section class="panel inv-panel">
        <div class="inv-head"><h2>Kit</h2>
          <span class="inv-kg${over ? ' over' : ''}">${kg(v.kg)} / ${kg(v.limit)} kg${over ? ' · slowed' : ''}</span>
          <button data-close class="inv-x" aria-label="Close">✕</button></div>
        ${v.live ? '<p class="inv-live">The fight goes on while you look</p>' : ''}
        <div class="inv-tabs"><button data-tab="kit" class="${this.tab === 'kit' ? 'on' : ''}">Kit</button><button data-tab="make" class="${this.tab === 'make' ? 'on' : ''}">Make${v.craft.filter((r) => !r.why).length ? ` (${v.craft.filter((r) => !r.why).length})` : ''}</button></div>
        <div class="inv-list">
        ${this.tab === 'make' ? craftHtml(v.craft) : v.groups.length ? v.groups.map((g) => `<h3>${g.label}</h3>` + g.rows.map((r) => `
          <div class="inv-row${r.key === this.sel ? ' sel' : ''}" data-row="${r.key}">
            <span class="inv-name">${esc(r.name)}${r.n > 1 ? ` <b>×${r.n}</b>` : ''}<small>${kg(r.kg)} kg</small><i>${esc(r.note)}</i></span>
            <span class="inv-acts">${r.acts.map(([a, l]) => `<button data-key="${r.key}" data-act="${a}">${l}</button>`).join('')}</span>
          </div>`).join('')).join('') : '<p class="inv-live">Nothing carried</p>'}
        </div>
      </section>`
  }
}

/** The buttons an item's row gets. */
export function itemActs(id: ItemId, worn: boolean): [string, string][] {
  const t = ITEMS[id].type
  const acts: [string, string][] = []
  if (t === 'ammo') acts.push(['use', 'Load'])
  else if (t === 'medical' && id !== 'sample') acts.push(['use', 'Use'])
  else if (t === 'food') acts.push(['use', id === 'water' ? 'Drink' : id === 'rum' ? 'Drink' : 'Eat'])
  else if (id === 'haversack' || id === 'largePack') acts.push(['use', worn ? 'Take off' : 'Wear'])
  acts.push(['drop', 'Drop'])
  return acts
}
