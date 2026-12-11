// The crafting list's HTML (plan Step 62), shared by the Kit screen and the day screen. Rows you can make now come
// first with a Make button; the rest say what they're short of. Buttons carry data-craft="<recipe id>".
import type { CraftRow } from './crafting.ts'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

export function craftHtml(rows: CraftRow[]): string {
  if (!rows.length) return ''
  return `<div class="craft-list">${rows.map((r) => `
    <div class="craft-row${r.why ? ' no' : ''}">
      <span class="craft-name">${esc(r.name)}${r.n > 1 ? ` <b>×${r.n}</b>` : ''}${r.times > 1 ? `<small>can make ${r.times}</small>` : ''}
        <i>${esc(r.needs)}</i>${r.why ? `<em>${esc(r.why)}</em>` : ''}</span>
      ${r.why ? '' : `<button data-craft="${r.id}">Make</button>`}
    </div>`).join('')}</div>`
}
