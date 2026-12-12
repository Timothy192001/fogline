// Subtitles on screen (plan Step 92; the words and timing: rules/subtitles.ts). Call-outs and officers' lines with
// who is speaking, and key sounds in brackets with the side they came from ("[Howler screams, left]"). Shown only
// with Settings > Subtitles on. Every sound goes through Audio.onPlay; a call site passes `cap` when one sound name
// means several things.
import * as THREE from 'three'
import type { Audio, PlayOpts } from '../engine/audio.ts'
import { settings, onSettings } from '../engine/settings.ts'
import { SUBS, SubQueue, sideOf } from './rules/subtitles.ts'
import { bus } from './events.ts'

export class Subtitles {
  readonly q = new SubQueue()
  private el: HTMLElement
  private cam: THREE.Camera | null = null
  private v = new THREE.Vector3()
  private f = new THREE.Vector3()

  constructor(ui: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'subs'
    this.el.setAttribute('aria-live', 'polite')
    ui.append(this.el)
    onSettings((s) => { if (!s.subtitles && this.q.lines.length) { this.q.clear(); this.draw() } })
  }

  /** Caption the sounds `audio` plays, sides judged from `cam`. */
  listen(audio: Audio, cam: THREE.Camera): void {
    this.cam = cam
    audio.onPlay = (name, o) => this.hear(name, o)
    bus.on('gasBurst', (b) => this.hear('gasBurst', { at: new THREE.Vector3(b.at.x, b.at.y, b.at.z) })) // makes no sound of its own
  }

  /** Someone speaks (hud.callout sends these here while subtitles are on). */
  say(who: string, text: string): void {
    if (!settings.subtitles) return
    this.q.say(who, text)
    this.draw()
  }

  /** A sound was played. */
  hear(name: string, o: PlayOpts): void {
    if (!settings.subtitles) return
    const id = o.cap ?? name
    let side = null
    if (o.at && this.cam) {
      this.cam.getWorldPosition(this.v)
      const dx = o.at.x - this.v.x, dz = o.at.z - this.v.z
      if (Math.hypot(dx, dz) > SUBS.near) {
        this.cam.getWorldDirection(this.f)
        side = sideOf(dx, dz, this.f.x, this.f.z)
      }
    }
    if (this.q.sound(id, side, o.volume ?? 1)) this.draw()
  }

  tick(dt: number): void {
    if (this.q.tick(dt)) this.draw()
  }

  private draw(): void {
    const esc = (t: string) => t.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'))
    this.el.innerHTML = this.q.lines.map((l) => l.who ? `<p><b>${esc(l.who)}:</b>${esc(l.text)}</p>` : `<p class="snd">${esc(l.text)}</p>`).join('')
  }
}
