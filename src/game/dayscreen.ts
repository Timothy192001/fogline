// Last Stand's day screen (plan Step 56): between two nights. Placeholder tabs for now (Supplies, Squad, Base,
// Raids, Orders; Steps 61-85 fill them) and Stand to, which starts the next night. Plain DOM, styled in style.css.

export interface DayInfo {
  night: number
  nights: number
  menAlive: number
  menAll: number
  /** Names of the men lost so far. */
  lost: string[]
  kills: number
}

const TABS: [string, string][] = [
  ['supplies', 'Supplies'],
  ['squad', 'Squad'],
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

  constructor(root: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'overlay day'
    this.el.hidden = true
    root.append(this.el)
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
      if (!b) return
      const a = b.dataset.a!
      if (a === 'standto') this.onStandTo?.()
      else if (a === 'quit') this.onQuit?.()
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
      case 'supplies': return '<p class="dim">Food, medicine, ammunition, materials and fuel: coming soon.</p>'
      case 'base': return '<p class="dim">Aid Post, Workshop, Field Kitchen and bunks: coming soon.</p>'
      case 'raids': return '<p class="dim">Raids over the top: coming soon.</p>'
      default: return '<p class="dim">Orders from HQ on the field telephone: coming soon.</p>'
    }
  }

  private draw(): void {
    const d = this.info!
    this.el.innerHTML = `
      <section class="panel day-panel">
        <h2>${d.night === 1 ? 'Last Stand' : `Day ${d.night - 1}`}</h2>
        <p class="day-sub">${d.night === 1 ? 'Dusk is coming. The first night in the line.' : `Night ${d.night - 1} held. ${d.kills.toLocaleString('en-GB')} of them put down so far.`}</p>
        <div class="day-tabs">${TABS.map(([id, t]) => `<button data-a="tab-${id}" class="${id === this.tab ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="day-body">${this.body()}</div>
        <button data-a="standto" class="big">Stand to · Night ${d.night} of ${d.nights}</button>
        <button data-a="quit" class="day-quit">Main menu (saved)</button>
      </section>`
  }
}
