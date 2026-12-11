// One way to use things (plan Step 16): anything usable registers here with where it is, how close you must
// be, a label, an optional cost and hold time, and what happens. E / phone context button / controller LB.
// Of everything in reach, the one you're looking at wins (rules/interact.ts).
import * as THREE from 'three'
import { pickUsable, holdStep } from './rules/interact.ts'

export interface Usable {
  id: string
  /** Where it is (read each frame, so it can move). */
  at: THREE.Vector3
  /** In reach? Default: within `radius` (flat) and 1.3 m up or down. */
  inReach?: (p: THREE.Vector3) => boolean
  radius?: number
  /** Can it be used right now (not taken, has power...)? Default yes. */
  enabled?: () => boolean
  /** What the prompt says: "man the machine gun", "Lewis gun"... */
  label: () => string
  /** Short word for the phone's context button. */
  button?: string
  /** Pay it costs (Step 19 on); shown in the prompt. */
  cost?: () => number
  /** Seconds to hold use (0: a press); a function where it changes (the entrenching tool digs faster, Step 42). */
  hold?: number | (() => number)
  /** Do it. Return a line for the HUD banner, or nothing. */
  use: () => string | void
}

export class Interact {
  readonly list: Usable[] = []
  /** What a press would use now. */
  current: Usable | null = null
  /** Hold-to-use progress 0..1. */
  progress = 0
  private cands: { x: number; z: number; ok: boolean }[] = []

  add(u: Usable): Usable { this.list.push(u); return u }
  remove(id: string): void { const i = this.list.findIndex((u) => u.id === id); if (i >= 0) this.list.splice(i, 1) }

  /** Pick what's in reach and in view; use it on a press (or a finished hold). */
  update(dt: number, p: THREE.Vector3, yaw: number, press: boolean, held: boolean): string | null {
    this.cands.length = 0
    for (const u of this.list) {
      const reach = u.inReach ? u.inReach(p) : Math.abs(p.y - u.at.y) < 1.3 && Math.hypot(p.x - u.at.x, p.z - u.at.z) < (u.radius ?? 1.35)
      this.cands.push({ x: u.at.x, z: u.at.z, ok: reach && (u.enabled ? u.enabled() : true) })
    }
    const i = pickUsable(this.cands, p.x, p.z, -Math.sin(yaw), -Math.cos(yaw))
    const u = i >= 0 ? this.list[i] : null
    if (u !== this.current) this.progress = 0
    this.current = u
    if (!u) return null
    const hold = typeof u.hold === 'function' ? u.hold() : u.hold ?? 0
    const step = holdStep(this.progress, hold > 0 ? held : press, hold, dt)
    this.progress = step.progress
    if (!step.done) return null
    this.progress = 0
    return u.use() ?? ''
  }

  /** The prompt line for the current thing. `device`: what the player last used; `key`: the name of the
   *  use button on it (E or what they bound, LB on a controller); phones show the context button's word. */
  prompt(device: 'kb' | 'touch' | 'pad', key: string): string | null {
    const u = this.current
    if (!u) return null
    const cost = u.cost?.() ?? 0
    const what = u.label() + (cost > 0 ? `  (${cost})` : '')
    const btn = device === 'touch' ? u.button ?? 'USE' : key
    const how = u.hold ? `Hold ${btn}` : device === 'touch' ? `Tap ${btn}` : btn
    return `${how}  ${what}`
  }
}
