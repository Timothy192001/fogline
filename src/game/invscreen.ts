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
  /** Step 68: your wounds, drawn on a small body outline. */
  wounds: { part: string; kind: string; bandaged: boolean }[]
  /** Step 70: "Hungry · Very thirsty" (Last Stand), or ''. */
  needs: string
  /** Step 71: '' when steady. */
  nerve: string
  /** Step 75: your skills ('' none yet). */
  skills: string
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
        <div class="inv-head">${bodyHtml(v.wounds)}<h2>Kit</h2>
          <span class="inv-kg${over ? ' over' : ''}">${kg(v.kg)} / ${kg(v.limit)} kg${over ? ' · slowed' : ''}</span>
          <button data-close data-back class="inv-x" aria-label="Close">✕</button></div>
        ${v.live ? '<p class="inv-live">The fight goes on while you look</p>' : ''}
        ${v.skills ? `<p class="inv-skills">${v.skills}</p>` : ''}
        ${v.nerve ? `<p class="inv-needs">Nerve: ${v.nerve}. Stay near lanterns and your men${v.live ? ', or take a tot of rum' : ''}</p>` : ''}
        ${v.needs ? `<p class="inv-needs">${v.needs}: eat a ration, drink from a water can</p>` : ''}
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

/** Step 68: a small body outline, each part tinted by its worst wound (cut red, bite purple, scratch sand; bandaged pale). */
const PART_SHAPE: Record<string, string> = {
  head: '<circle cx="15" cy="6" r="5"/>', torso: '<rect x="9" y="12" width="12" height="17" rx="2"/>',
  armR: '<rect x="3" y="12" width="5" height="17" rx="2"/>', armL: '<rect x="22" y="12" width="5" height="17" rx="2"/>',
  legR: '<rect x="9" y="30" width="5.5" height="19" rx="2"/>', legL: '<rect x="15.5" y="30" width="5.5" height="19" rx="2"/>',
}
const RANK: Record<string, number> = { scratch: 1, cut: 2, bite: 3 }
export function bodyHtml(wounds: { part: string; kind: string; bandaged: boolean }[]): string {
  const worst = new Map<string, { kind: string; bandaged: boolean }>()
  for (const w of wounds) { const o = worst.get(w.part); if (!o || RANK[w.kind] > RANK[o.kind] || (RANK[w.kind] === RANK[o.kind] && !w.bandaged)) worst.set(w.part, w) }
  const label = wounds.length ? wounds.map((w) => `${w.kind}${w.bandaged ? ' (bandaged)' : ''}`).join(', ') : 'no wounds'
  return `<svg class="body" viewBox="0 0 30 50" role="img" aria-label="Wounds: ${label}"><title>Wounds: ${label}</title>${Object.entries(PART_SHAPE).map(([p, sh]) => {
    const w = worst.get(p), c = w ? `w-${w.kind}${w.bandaged ? ' band' : ''}` : ''
    return sh.replace('/>', ` class="${c}"/>`)
  }).join('')}</svg>`
}

/** The buttons an item's row gets. */
export function itemActs(id: ItemId, worn: boolean): [string, string][] {
  const t = ITEMS[id].type
  const acts: [string, string][] = []
  if (t === 'ammo') acts.push(['use', 'Load'])
  else if (t === 'medical' && id !== 'sample') acts.push(['use', 'Use'])
  else if (t === 'food') acts.push(['use', id === 'water' ? 'Drink' : id === 'rum' ? 'Drink' : 'Eat'])
  else if (id === 'manual') acts.push(['use', 'Read'])
  else if (id === 'haversack' || id === 'largePack') acts.push(['use', worn ? 'Take off' : 'Wear'])
  acts.push(['drop', 'Drop'])
  return acts
}
