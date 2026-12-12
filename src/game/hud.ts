// On-screen bits: hit marker, ammo, health, wave and zombies left, wave banners, the red edge when
// hurt, and the game-over panel.
export type Mark = 'hit' | 'kill' | 'head'
import { STATUS_TIP, type StatusIcon, type StatusId } from './rules/status.ts'
import { stripMarks } from './rules/compass.ts'
import { Subtitles } from './subtitles.ts'
import { HUD, hudScale, roundView, tallyStrokes, tallyWidth } from './rules/hudview.ts'
import { settings, onSettings } from '../engine/settings.ts'

/** Step 72: original simple pictograms (24x24, drawn in the HUD's thin line). */
const ICON: Record<StatusId, string> = {
  bleeding: '<path d="M12 3c3 4.5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6.5 6-11z" class="f"/>',
  rot: '<circle cx="12" cy="12" r="7"/><circle cx="10" cy="10" r="1.3" class="d"/><circle cx="14.5" cy="12.5" r="1.6" class="d"/><circle cx="10.5" cy="15" r="1" class="d"/>',
  hungry: '<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 9c0-2 2-2 2-4M14 9c0-2 2-2 2-4"/>',
  thirsty: '<path d="M7 5h10l-1.5 15h-7z"/><path d="M8 10c2.5 1 5.5-1 8 0"/>',
  tired: '<path d="M15 4a8 8 0 1 0 5 13 7 7 0 0 1-5-13z"/>',
  shaken: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.5-7 10-7 10z"/><path d="M8 11.5h2l1-2 2 4 1-2h2"/>',
  gassed: '<path d="M7 16h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1A3.5 3.5 0 0 0 7 16z"/><path d="M8 19.5h.01M12 19.5h.01M16 19.5h.01"/>',
  winded: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7"/>',
}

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
    box.innerHTML = '<b></b><span></span><small></small><em></em>'
    this.ammo = box.querySelector('b')!
    this.gunName = box.querySelector('small')!
    this.tip = document.createElement('div')
    this.tip.className = 'tip'
    ui.append(this.mark, box, this.tip)
    // Step 90: the HUD size setting, live: every readout in style.css scales by --hud (the crosshair doesn't)
    const size = (): void => ui.style.setProperty('--hud', String(hudScale(settings.hudSize)))
    size(); onSettings(size)
    ;(box.querySelector('span') as HTMLElement).textContent = ''
    this.spare = box.querySelector('span')!
  }
  private spare: HTMLElement
  private promptEl: HTMLElement | null = null
  private heatEl: HTMLElement | null = null
  private waveEl!: HTMLElement
  private bannerEl!: HTMLElement
  private hpEl!: HTMLElement
  private hpFill!: HTMLElement
  private hurtEl!: HTMLElement
  private bannerT = 0
  private reportEl!: HTMLElement
  private reportT = 0
  private reportWait = 0
  private hurtK = 0

  /** Second half of the set-up (wave, health, banners). */
  more(ui: HTMLElement): void {
    this.waveEl = document.createElement('div')
    this.waveEl.className = 'wave'
    this.bannerEl = document.createElement('div')
    this.bannerEl.className = 'banner'
    this.hpEl = document.createElement('div')
    this.hpEl.className = 'hp'
    this.hpEl.innerHTML = '<i></i>'
    this.hpFill = this.hpEl.querySelector('i')!
    this.stEl = document.createElement('b')
    this.stEl.className = 'stamina'
    this.hpEl.append(this.stEl)
    this.hurtEl = document.createElement('div')
    this.hurtEl.className = 'hurt'
    this.reportEl = document.createElement('div')
    this.reportEl.className = 'report'
    ui.append(this.hurtEl, this.waveEl, this.bannerEl, this.hpEl, this.reportEl)
    this.subs = new Subtitles(ui)
  }

  /** Step 92: the subtitle lines (call-outs go there while Settings > Subtitles is on). */
  subs!: Subtitles

  private callEl: HTMLElement | null = null
  private callT = 0
  /** A soldier shouts something: shown bottom-left for a few seconds. */
  callout(who: string, text: string): void {
    if (settings.subtitles && this.subs) { this.subs.say(who, text); return } // Step 92: one place for every line
    if (!this.callEl) {
      this.callEl = document.createElement('div')
      this.callEl.className = 'callout'
      this.hpEl.parentElement!.append(this.callEl)
    }
    this.callEl.innerHTML = `<b>${who}:</b> ${text}`
    this.callEl.classList.add('on')
    this.callT = Math.max(3.2, text.length * 0.065) // long lines (the Signal Quest's hints) stay up longer
  }

  private waveKey = '-'
  /** Step 90: the Hold the Line round counter, top left: a small ROUND label, chalk tally marks for rounds 1-5 (then
   *  the number) and "8 left" / "held · next in 12" beside it. `from`: the round the run started at (Step 89). */
  setWave(n: number, left: number, breakIn: number | null, from = 1): void {
    const v = roundView(n, left, breakIn, from)
    const key = `${v.label}|${v.tally}|${v.num}|${v.line}`
    if (key === this.waveKey) return
    this.waveKey = key
    this.waveEl.classList.remove('night')
    this.waveEl.hidden = !v.label
    const h = HUD.tally.h + 2
    const mark = v.tally
      ? `<svg class="tally" viewBox="-1 0 ${tallyWidth(v.tally) + 1} ${h}" style="width:${tallyWidth(v.tally) + 1}px;height:${h}px"><filter id="chalk"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter><g filter="url(#chalk)">${tallyStrokes(v.tally).map(([a, b, c, d]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`).join('')}</g></svg>`
      : v.num ? `<b>${v.num}</b>` : ''
    this.waveEl.innerHTML = `<small>${v.label}</small><span class="rc">${mark}<em>${v.line}</em></span>`
  }

  /** Last Stand (Step 56): the night's line in place of the round counter ("Night 2 · Fog · 7:41 to dawn"): Step 90
   *  shows its first part as the small label, like ROUND, and the rest beside it. */
  setNight(txt: string): void {
    const key = 'n|' + txt
    if (key === this.waveKey) return
    this.waveKey = key
    this.waveEl.classList.add('night')
    this.waveEl.hidden = !txt
    const cut = txt.indexOf(' · ')
    this.waveEl.innerHTML = cut > 0 ? `<small>${txt.slice(0, cut)}</small><span class="rc"><em>${txt.slice(cut + 3)}</em></span>` : `<span class="rc"><em>${txt}</em></span>`
  }

  private tonicEl: HTMLElement | null = null
  /** Field Tonic badges (Step 29): small coloured tags beside the health bar. */
  setTonics(list: { short: string; color: string; name: string }[]): void {
    if (!this.tonicEl) {
      this.tonicEl = document.createElement('div')
      this.tonicEl.className = 'tonics'
      this.hpEl.append(this.tonicEl)
    }
    this.tonicEl.innerHTML = list.map((t) => `<span title="${t.name}" style="--c:${t.color}">${t.short}</span>`).join('')
  }

  private buffEl: HTMLElement | null = null
  private buffKey = ''
  /** Timed drops running (Step 31): a ring each that empties as its time runs out, top centre under the wave line. */
  private scopeEl: HTMLElement | null = null
  /** The scope view (Step 39): dark round the lens, a post and side bars; the crosshair goes while it's up. */
  setScope(on: boolean): void {
    if (!this.scopeEl) {
      if (!on) return
      this.scopeEl = document.createElement('div')
      this.scopeEl.className = 'scope'
      this.scopeEl.innerHTML = '<i class="post"></i><i class="bar l"></i><i class="bar r"></i>'
      this.waveEl.parentElement!.prepend(this.scopeEl)
    }
    this.scopeEl.classList.toggle('on', on)
    document.body.classList.toggle('scoping', on)
  }

  private wheelEl: HTMLElement | null = null
  private wheelKey = ''
  /** The weapon wheel (Step 45): the guns you carry round a circle, `sel` lit (-1: none); null hides it. */
  setWheel(items: { name: string; ammo: string; held: boolean }[] | null, sel: number, orders = false): void {
    if (!items) { if (this.wheelEl) this.wheelEl.classList.remove('on'); this.wheelKey = ''; return }
    if (!this.wheelEl) {
      this.wheelEl = document.createElement('div')
      this.wheelEl.className = 'wheel'
      this.waveEl.parentElement!.append(this.wheelEl)
    }
    this.wheelEl.classList.toggle('orders', orders) // Step 76: the order wheel (wider, one line each)
    const key = JSON.stringify(items) + sel
    if (key !== this.wheelKey) {
      this.wheelKey = key
      const n = items.length
      this.wheelEl.innerHTML = '<i class="hub"></i>' + items.map((it, i) => {
        const a = (i / n) * Math.PI * 2
        return `<div class="slot${i === sel ? ' sel' : ''}${it.held ? ' held' : ''}" style="left:calc(50% + ${(Math.sin(a) * 100).toFixed(1)}% * var(--wr));top:calc(50% - ${(Math.cos(a) * 100).toFixed(1)}% * var(--wr))"><b>${it.name}</b>${it.ammo ? `<span>${it.ammo}</span>` : ''}</div>`
      }).join('')
    }
    this.wheelEl.classList.add('on')
  }

  /** Step 82: the compass strip at the top: ticks and letters for `head` (degrees; null hides it), and markers
   *  (`at` 0..1 along the strip; `edge` −1 / 1 when it's off to the left / right, pinned there with an arrow). */
  setCompass(head: number | null, marks: { at: number; edge: number; label: string; dist: string; kind: string }[]): void {
    if (!this.compassEl) {
      this.compassEl = document.createElement('div')
      this.compassEl.className = 'compass'
      this.waveEl.parentElement!.append(this.compassEl)
    }
    const key = head === null ? '' : `${Math.round(head * 2)}|${marks.map((m) => `${Math.round(m.at * 400)}${m.edge}${m.label}${m.dist}`).join()}`
    if (key === this.compassKey) return
    this.compassKey = key
    this.compassEl.hidden = head === null
    if (head === null) return
    const ticks = stripMarks(head).map(([at, l]) => `<i style="left:${(at * 100).toFixed(2)}%" class="${l ? (l === 'N' ? 'pt n' : 'pt') : ''}">${l}</i>`).join('')
    const mk = marks.map((m) => `<b class="mk ${m.kind}${m.edge < 0 ? ' edge l' : m.edge > 0 ? ' edge r' : ''}" style="left:${(m.at * 100).toFixed(2)}%">${m.edge < 0 ? '◂ ' : ''}${m.label}${m.edge > 0 ? ' ▸' : ''}<small>${m.dist}</small></b>`).join('')
    this.compassEl.innerHTML = `<div class="cmp-in">${ticks}</div><i class="cmp-mid"></i>${mk}`
  }

  /** Step 72: the small status pictograms on the right edge (rules/status.ts decides which and how bad); a tap or
   *  hover shows what one means. */
  setStatus(list: StatusIcon[]): void {
    const key = list.map((s) => s.id + s.level).join()
    if (key === this.statusKey) return
    this.statusKey = key
    if (!this.statusEl) {
      this.statusEl = document.createElement('div')
      this.statusEl.className = 'status'
      this.statusTip = document.createElement('div')
      this.statusTip.className = 'status-tip'
      const show = (e: Event): void => {
        const t = (e.target as HTMLElement).closest('[data-st]') as HTMLElement | null
        if (!t) return
        e.stopPropagation()
        this.statusTip!.textContent = STATUS_TIP[t.dataset.st as StatusId]
        this.statusTip!.style.top = `${t.offsetTop + t.offsetHeight / 2}px`
        this.statusTip!.classList.add('on')
        clearTimeout(this.statusTipT)
        this.statusTipT = setTimeout(() => this.statusTip!.classList.remove('on'), 2600)
      }
      this.statusEl.addEventListener('pointerdown', show)
      this.statusEl.addEventListener('pointerover', show)
      this.statusEl.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.statusTip!.classList.remove('on') }) // (a finger 'leaves' as it lifts)
      this.statusEl.append(this.statusTip)
      this.waveEl.parentElement!.append(this.statusEl)
    }
    this.statusEl.querySelectorAll('[data-st]').forEach((e) => e.remove())
    this.statusEl.insertAdjacentHTML('afterbegin', list.map((s) => `<span data-st="${s.id}" class="l${s.level}" title="${STATUS_TIP[s.id]}"><svg viewBox="0 0 24 24">${ICON[s.id]}</svg></span>`).join(''))
  }
  private statusEl: HTMLElement | null = null
  private statusTip: HTMLElement | null = null
  private statusKey = '-'
  private compassEl: HTMLDivElement | null = null
  private compassKey = '-'
  private statusTipT = 0 as unknown as ReturnType<typeof setTimeout>

  setBuffs(list: { short: string; color: string; name: string; f: number }[]): void {
    if (!this.buffEl) {
      if (!list.length) return
      this.buffEl = document.createElement('div')
      this.buffEl.className = 'buffs'
      this.waveEl.parentElement!.append(this.buffEl)
    }
    const key = list.map((b) => b.short).join()
    if (key !== this.buffKey) {
      this.buffKey = key
      this.buffEl.innerHTML = list.map((b) => `<span title="${b.name}" style="--c:${b.color}"><i>${b.short}</i></span>`).join('')
    }
    const spans = this.buffEl.children
    list.forEach((b, i) => (spans[i] as HTMLElement).style.setProperty('--f', `${Math.round(b.f * 360)}deg`))
    this.buffEl.hidden = !list.length
  }

  private objEl: HTMLElement | null = null
  /** The current objective (Step 28: "Start the generator"), or null to hide it. */
  setObjective(text: string | null): void {
    if (!this.objEl) {
      if (!text) return
      this.objEl = document.createElement('div')
      this.objEl.className = 'objective'
      this.waveEl.parentElement!.append(this.objEl)
    }
    this.objEl.hidden = !text
    if (text && this.objEl.textContent !== text) this.objEl.textContent = text
  }

  banner(title: string, sub = '', secs = 3): void {
    this.bannerEl.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`
    this.bannerEl.classList.add('on')
    this.bannerT = secs
  }

  /** Short wave report during the break: shown after `wait` seconds (once the banner has gone), for `secs`. */
  report(title: string, lines: [string, string][], foot = '', wait = 3, secs = 9): void {
    this.reportEl.innerHTML = `<b>${title}</b><table>${lines.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>${foot ? `<span>${foot}</span>` : ''}`
    this.reportEl.classList.remove('on')
    this.reportWait = wait
    this.reportT = secs
  }

  hideReport(): void {
    this.reportEl.classList.remove('on'); this.reportT = 0; this.reportWait = 0
  }

  private stEl!: HTMLElement
  /** Stamina under the health bar, only while it isn't full (Step 10). */
  setStamina(share: number, spent: boolean): void {
    this.stEl.style.opacity = share >= HUD.staminaFull ? '0' : '1'
    this.stEl.style.width = `${Math.max(0, share) * 100}%`
    this.stEl.classList.toggle('spent', spent)
  }

  private downEl: HTMLElement | null = null
  /** Downed (Step 15): red-grey edges closing in, and how long until you bleed out. 0 hides it. */
  setDowned(k: number, secs: number): void {
    if (!this.downEl) {
      this.downEl = document.createElement('div')
      this.downEl.className = 'downed'
      this.downEl.innerHTML = '<span></span>'
      this.hpEl.parentElement?.append(this.downEl)
    }
    this.downEl.style.opacity = String(k)
    this.downEl.style.display = k > 0 ? 'block' : 'none'
    this.downEl.querySelector('span')!.textContent = k > 0 ? `Bleeding out  ${Math.max(0, Math.ceil(secs))}` : ''
  }

  private holdEl: HTMLElement | null = null
  /** Hold-to-use ring around the crosshair (Step 16): 0 hides it. */
  setHold(k: number): void {
    if (!this.holdEl) { this.holdEl = document.createElement('div'); this.holdEl.className = 'holdring'; this.hpEl.parentElement?.append(this.holdEl) }
    this.holdEl.style.display = k > 0 ? 'block' : 'none'
    this.holdEl.style.setProperty('--k', String(k))
  }

  private bleedEl: HTMLElement | null = null
  /** Step 68: a small red BLEEDING tag by the health bar while open wounds bleed (faster: brighter), BANDAGING while you
   *  put one on. Step 72's status icons will take over. */
  setBleed(rate: number, bandaging: number): void {
    if (!this.bleedEl) { this.bleedEl = document.createElement('div'); this.bleedEl.className = 'bleed'; this.hpEl.append(this.bleedEl) }
    const txt = bandaging > 0 ? `Bandaging ${Math.ceil(bandaging)}` : rate > 0 ? 'Bleeding' : ''
    if (this.bleedEl.textContent !== txt) this.bleedEl.textContent = txt
    this.bleedEl.classList.toggle('bad', rate >= 1)
    this.bleedEl.classList.toggle('wrap', bandaging > 0)
  }

  setHealth(hp: number): void {
    this.hpFill.style.width = `${Math.max(0, hp)}%`
    this.hpEl.classList.toggle('low', hp < 35)
  }

  hurt(k: number): void {
    this.hurtK = Math.min(1, this.hurtK + k)
  }

  tick(dt: number, hp: number): void {
    if (this.reportWait > 0) {
      this.reportWait -= dt
      if (this.reportWait <= 0) this.reportEl.classList.add('on')
    } else if (this.reportT > 0) {
      this.reportT -= dt
      if (this.reportT <= 0) this.reportEl.classList.remove('on')
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt
      if (this.bannerT <= 0) this.bannerEl.classList.remove('on')
    }
    this.subs?.tick(dt)
    if (this.callT > 0) {
      this.callT -= dt
      if (this.callT <= 0) this.callEl?.classList.remove('on')
    }
    this.hurtK = Math.max(0, this.hurtK - dt * 1.6)
    // red edges: a flash when hit, and a steady glow when badly hurt
    const steady = hp < 40 ? (40 - hp) / 40 * 0.55 : 0
    this.hurtEl.style.opacity = String(Math.min(1, this.hurtK + steady))
  }

  gameOver(lines: [string, string][], onRestart: () => void, note = '', title = 'Overrun', again = 'Try again', end?: { headline?: string; epitaph?: string; onShare?: () => Promise<string> }): void {
    // clear anything still on screen so it doesn't show through the panel
    this.bannerEl.classList.remove('on'); this.bannerT = 0
    this.hideReport()
    this.callEl?.classList.remove('on'); this.callT = 0
    const o = document.createElement('div')
    o.className = 'overlay'
    // Step 88: a headline ("You held for 6 nights"), an epitaph, and a Share button beside the main one
    o.innerHTML = `<div class="panel over"><h2>${title}</h2>${end?.headline ? `<p class="head">${end.headline}</p>` : ''}${note ? `<p class="note">${note}</p>` : ''}${end?.epitaph ? `<p class="epitaph">“${end.epitaph}”</p>` : ''}<table>${lines.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table><div class="over-buttons"><button class="big again">${again}</button>${end?.onShare ? '<button class="big share">Share</button>' : ''}</div></div>`
    o.querySelector('button.again')!.addEventListener('click', onRestart)
    const sh = o.querySelector<HTMLButtonElement>('button.share')
    if (sh && end?.onShare) {
      const share = end.onShare
      sh.addEventListener('click', () => {
        sh.disabled = true
        void share().then((r) => { sh.textContent = r === 'saved' ? 'Saved' : r === 'shared' ? 'Shared' : r === 'failed' ? 'Could not share' : 'Share' }).finally(() => { sh.disabled = false; setTimeout(() => { sh.textContent = 'Share' }, 2500) })
      })
    }
    this.hurtEl.parentElement!.append(o)
  }

  hit(kind: Mark): void {
    const m = this.mark
    m.classList.remove('show', 'hit', 'kill', 'head')
    void m.offsetWidth // restart the animation
    m.classList.add('show', kind)
  }

  /** A short line under the crosshair ("E  man the machine gun"); null hides it. */
  prompt(text: string | null): void {
    if (!this.promptEl) {
      this.promptEl = document.createElement('div')
      this.promptEl.className = 'prompt'
      this.tip.parentElement!.append(this.promptEl)
    }
    const t = text ?? ''
    if (this.promptEl.textContent !== t) this.promptEl.textContent = t
    this.promptEl.classList.toggle('on', !!text)
  }

  /** Manning a machine gun: the ammo corner shows the barrel heat instead (null = back to the rifle). */
  setHeat(heat: number | null, over: boolean): void {
    if (!this.heatEl) {
      this.heatEl = document.createElement('div')
      this.heatEl.className = 'heat'
      this.heatEl.innerHTML = '<small>Heavy machine gun</small><div class="bar"><i></i></div><span></span>'
      this.tip.parentElement!.append(this.heatEl)
    }
    const on = heat !== null
    this.heatEl.classList.toggle('on', on)
    this.ammo.parentElement!.style.visibility = on ? 'hidden' : ''
    if (!on) { this.last = ''; return }
    ;(this.heatEl.querySelector('i') as HTMLElement).style.width = `${Math.round(heat * 100)}%`
    this.heatEl.classList.toggle('hot', heat > 0.7 || over)
    const t = over ? 'Overheated: let it cool' : heat > 0.7 ? 'Barrel hot: short bursts' : ''
    const sp = this.heatEl.querySelector('span') as HTMLElement
    if (sp.textContent !== t) sp.textContent = t
  }

  // ---- Pay (Step 20): the total above the ammo, and "+60" / "-950" floating up beside it.
  private payEl: HTMLElement | null = null
  private payNum: HTMLElement | null = null
  private floatEl: HTMLElement | null = null
  private floatSum = 0
  private floatT = 0

  /** Show or hide the Pay readout (Hold the Line only). */
  showPay(on: boolean, ui: HTMLElement): void {
    if (on && !this.payEl) {
      this.payEl = document.createElement('div')
      this.payEl.className = 'pay'
      this.payEl.innerHTML = '<small>PAY</small><b>0</b><i></i>'
      this.payNum = this.payEl.querySelector('b')
      this.floatEl = this.payEl.querySelector('i')
      ui.append(this.payEl)
    }
    if (this.payEl) this.payEl.hidden = !on
  }

  setPay(total: number): void {
    if (this.payNum) { const t = total.toLocaleString('en-GB'); if (this.payNum.textContent !== t) this.payNum.textContent = t }
  }

  /** An award or a spend. Several close together add up into one number instead of a stack of them. */
  payFloat(amount: number): void {
    const f = this.floatEl
    if (!f) return
    const same = this.floatT > 0 && Math.sign(this.floatSum) === Math.sign(amount)
    this.floatSum = same ? this.floatSum + amount : amount
    this.floatT = 1.1
    f.textContent = (this.floatSum > 0 ? '+' : '−') + Math.abs(this.floatSum).toLocaleString('en-GB')
    f.classList.toggle('spend', this.floatSum < 0)
    // restart the float-up animation
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go')
  }

  /** Each frame: the floating number fades away. */
  updatePay(dt: number): void {
    if (this.floatT > 0) { this.floatT -= dt; if (this.floatT <= 0) { this.floatSum = 0; this.floatEl?.classList.remove('go') } }
  }

  private grenKey = ''
  /** Grenades left (Step 40): a line under the gun's name, and the count on the phone's button. */
  setGrenades(n: number, name: string): void {
    const key = `${n}|${name}`
    if (key === this.grenKey) return
    this.grenKey = key
    const em = this.gunName.parentElement!.querySelector('em')
    if (em) em.textContent = `${'●'.repeat(n)}${'○'.repeat(Math.max(0, 4 - n))}  ${name.toLowerCase()}s`
    const btn = document.querySelector('.tb.grenade')
    if (btn) { btn.querySelector('b')!.textContent = String(n); btn.classList.toggle('none', n === 0) }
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
