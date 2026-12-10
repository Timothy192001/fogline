// On-screen bits for Stage 4: hit marker and ammo. (Health, wave and the rest come in Stage 9.)
export type Mark = 'hit' | 'kill' | 'head'

export class Hud {
  private mark: HTMLElement
  private ammo: HTMLElement
  private gunName: HTMLElement
  private tip: HTMLElement
  private last = ''
  constructor(ui: HTMLElement) {
    this.mark = document.createElement('div')
    this.mark.className = 'hitmark'
    this.mark.innerHTML = '<i></i><i></i><i></i><i></i>'
    const box = document.createElement('div')
    box.className = 'ammo'
    box.innerHTML = '<b></b><span></span><small></small>'
    this.ammo = box.querySelector('b')!
    this.gunName = box.querySelector('small')!
    this.tip = document.createElement('div')
    this.tip.className = 'tip'
    ui.append(this.mark, box, this.tip)
    ;(box.querySelector('span') as HTMLElement).textContent = ''
    this.spare = box.querySelector('span')!
  }
  private spare: HTMLElement

  hit(kind: Mark): void {
    const m = this.mark
    m.classList.remove('show', 'hit', 'kill', 'head')
    void m.offsetWidth // restart the animation
    m.classList.add('show', kind)
  }

  setAmmo(name: string, ammo: number, spare: number, reloading: boolean, touch: boolean): void {
    const key = `${name}|${ammo}|${spare}|${reloading}`
    if (key === this.last) return
    this.last = key
    this.ammo.textContent = String(ammo)
    this.spare.textContent = ` / ${spare}`
    this.gunName.textContent = name
    this.ammo.classList.toggle('low', ammo === 0)
    this.tip.textContent = reloading ? 'Reloading…' : ammo === 0 ? (spare > 0 ? (touch ? 'Tap R to reload' : 'Press R to reload') : 'Out of ammo') : ''
  }
}
