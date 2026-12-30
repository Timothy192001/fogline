// When each handling sound plays. Guns announce what their hands do as
// window events: the low-held pistol (modules/weapon.ts) sends
// 'bodycam-weapon' with { beat }, the arsenal guns and their switcher send
// 'fogline-arsenal' with { id, event }. A gun that never announces its
// handling still sounds right: its reload and pump follow a schedule cut to
// the host's reload timer. Seconds. No three, no Web Audio, no DOM.
import { GUNS, gunFamily, type CasingKind, type GunId } from './profiles.ts'
import type { HandlingKind } from './synth.ts'
import type { VoiceClass } from './voices.ts'

export type Cue =
  | { type: 'handling'; kind: HandlingKind; delay: number; volume: number }
  | { type: 'casing'; kind: CasingKind; delay: number; volume: number; count: number }
  | { type: 'magazine'; rifle: boolean; delay: number; volume: number }

export const cueClass = (cue: Cue): VoiceClass => (cue.type === 'handling' ? 'handling' : 'casing')
/** Stable name for de-duplicating one cue against itself. */
export const cueKey = (cue: Cue): string =>
  cue.type === 'handling' ? cue.kind : cue.type === 'casing' ? `case:${cue.kind}` : `mag:${cue.rifle ? 'rifle' : 'pistol'}`

const h = (kind: HandlingKind, delay = 0, volume = 1): Cue => ({ type: 'handling', kind, delay, volume })
const mag = (rifle: boolean, delay: number, volume = 0.8): Cue => ({ type: 'magazine', rifle, delay, volume })
const cases = (kind: CasingKind, delay: number, count = 1, volume = 0.6): Cue => ({ type: 'casing', kind, delay, volume, count })
const isPump = (cue: Cue) => cue.type === 'casing' ? cue.kind === 'hull' :
  cue.type === 'handling' && (cue.kind === 'pumpBack' || cue.kind === 'pumpForward')

/** A magazine let go at the hip reaches the floor this much later. */
export const MAG_FALL = Math.sqrt((2 * 1.05) / 9.81)

/** Every canonical event each gun understands, and what it sounds like.
 * Delays are from the event. */
export const EVENT_CUES: Record<GunId, Record<string, readonly Cue[]>> = {
  pistol: {
    pouch: [h('pouch', 0, 0.8)],
    release: [h('magRelease', 0, 0.75), mag(false, MAG_FALL)],
    seat: [h('magSeat', 0, 0.85)],
    grab: [h('slideGrab', 0, 0.6)],
    rack: [h('slideBack', 0, 0.65), h('slideHome', 0.07, 0.9)],
    'slide-release': [h('slideHome', 0, 0.9)],
    ready: [h('grip', 0, 0.45)],
    dry: [h('dryFire', 0, 0.8)],
  },
  shotgun: {
    pump: [h('pumpBack', 0, 0.95), cases('hull', 0.62), h('pumpForward', 0.17, 1)],
    'pump-back': [h('pumpBack', 0, 0.95), cases('hull', 0.6)],
    'pump-forward': [h('pumpForward', 0, 1)],
    'reload-start': [h('shellHandle', 0, 0.7)],
    shell: [h('shellInsert', 0, 0.85)],
    eject: [cases('hull', 0.5)],
    ready: [h('grip', 0, 0.45)],
    dry: [h('dryFire', 0, 0.8)],
  },
  revolver: {
    cock: [h('hammerCock', 0, 0.7)],
    open: [h('cylinderOpen', 0, 0.85)],
    // Count is filled in from the spent rounds when the event is heard.
    eject: [h('ejectorRod', 0, 0.85), cases('brassRevolver', 0.4, 6, 0.55)],
    load: [h('speedLoader', 0, 0.85)],
    close: [h('cylinderClose', 0, 0.95)],
    ready: [h('grip', 0, 0.45)],
    dry: [h('hammerCock', 0, 0.5), h('dryFire', 0.05, 0.85)],
  },
  carbine: {
    pouch: [h('pouch', 0, 0.8)],
    release: [h('rifleMagOut', 0, 0.8), mag(true, MAG_FALL, 0.85)],
    seat: [h('rifleMagIn', 0, 0.9)],
    charge: [h('chargePull', 0, 0.75), h('chargeRelease', 0.2, 0.95)],
    'charge-back': [h('chargePull', 0, 0.75)],
    'charge-forward': [h('chargeRelease', 0, 0.95)],
    ready: [h('grip', 0, 0.45)],
    dry: [h('dryFire', 0, 0.8)],
  },
}

/** Switching guns: the old one goes down, the new one comes up (~0.45 s). */
export const SWITCH_CUES: readonly Cue[] = [h('holster', 0, 0.6), h('draw', 0.24, 0.7)]

/** Names other modules may use for the same moment, by gun. */
const ALIASES: Record<string, string> = {
  // magazines
  'mag-release': 'release', 'mag-out': 'release', 'magazine-out': 'release', drop: 'release', 'mag-drop': 'release',
  'mag-in': 'seat', 'magazine-in': 'seat', insert: 'seat', 'mag-seat': 'seat', reach: 'pouch', fetch: 'pouch',
  // slides, bolts and handles
  'slide-back': 'grab', 'slide-forward': 'slide-release', 'slide-home': 'slide-release', slide: 'rack',
  'charging-handle': 'charge', 'bolt-back': 'charge-back', 'bolt-release': 'charge-forward', 'bolt-forward': 'charge-forward',
  // pump gun
  rack: 'rack', 'pump-rack': 'pump', 'shell-in': 'shell', 'shell-insert': 'shell', 'load-shell': 'shell',
  'reload-begin': 'reload-start', 'start-reload': 'reload-start',
  // revolver
  'cylinder-open': 'open', 'swing-out': 'open', extract: 'eject', 'ejector': 'eject', speedloader: 'load',
  'speed-loader': 'load', 'cylinder-close': 'close', hammer: 'cock', 'hammer-cock': 'cock',
  // general
  regrip: 'ready', done: 'ready', 'reload-end': 'ready', empty: 'dry', click: 'dry', 'dry-fire': 'dry',
  equip: 'draw', raise: 'draw', unequip: 'holster', lower: 'holster',
}

/** 'Mag_Out', 'magOut' and 'mag out' all become 'mag-out', then its alias. */
export function normalizeEvent(raw: unknown, gun: GunId): string {
  if (typeof raw !== 'string') return ''
  const kebab = raw.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[\s_:./]+/g, '-')
  if (Object.hasOwn(EVENT_CUES[gun], kebab)) return kebab
  const alias = Object.hasOwn(ALIASES, kebab) ? ALIASES[kebab] : undefined
  // A pump gun's 'rack' is its pump; a carbine's is its charging handle.
  if (kebab === 'rack' || alias === 'rack') return gun === 'shotgun' ? 'pump' : gun === 'carbine' ? 'charge' : 'rack'
  if (alias === 'grab' && gun === 'carbine') return 'charge-back'
  if (alias === 'slide-release' && gun === 'carbine') return 'charge-forward'
  return alias ?? kebab
}

export interface GunEvent { gun: GunId | null; event: string; id?: string }

/** Read either event shape. `gun` is null when the event names no gun. */
export function parseWeaponEvent(type: string, detail: unknown, active: GunId = 'pistol'): GunEvent | null {
  if (type !== 'bodycam-weapon' && type !== 'fogline-arsenal') return null
  if (!detail || typeof detail !== 'object') return null
  const d = detail as { beat?: unknown; id?: unknown; event?: unknown }
  // The hidden pistol still animates the shared reload timer for other guns.
  if (type === 'bodycam-weapon' && typeof d.beat === 'string') {
    return active === 'pistol' ? { gun: 'pistol', event: normalizeEvent(d.beat, 'pistol') } : null
  }
  if (typeof d.event !== 'string') return null
  const gun = typeof d.id === 'string' && d.id ? gunFamily(d.id) : null
  return { gun, event: normalizeEvent(d.event, gun ?? active), id: typeof d.id === 'string' ? d.id : undefined }
}

/** Not handling: the shot is the host's, a switch is the switcher's. */
const NOT_HANDLING = new Set(['shot', 'fire', 'switch', 'draw', 'holster', 'select', 'eject-shot'])

/** Fractions of the host reload for guns that do not announce their hands.
 * The pistol's are the chest-mic foley's (foley.ts RELOAD), which were cut
 * to the pistol's own hands. */
export const PISTOL_RELOAD = { pouch: 0.03, release: 0.16, floor: 0.5, seat: 0.7, slide: 0.77 } as const
export const REVOLVER_RELOAD = { open: 0.08, eject: 0.22, load: 0.52, close: 0.8 } as const
export const CARBINE_RELOAD = { release: 0.12, pouch: 0.28, seat: 0.56, charge: 0.78 } as const
export const SHOTGUN_RELOAD = { handle: 0.03, first: 0.12, last: 0.8, pump: 0.88 } as const
/** After a shot, a pump gun that does not announce its pump is worked here. */
export const SHOTGUN_PUMP = { after: 0.3 } as const

export interface Scheduled { at: number; gun: GunId; cue: Cue }

export interface ReloadInfo { reloadTime: number; ammo: number; capacity: number }

/** Keeps the queue of handling cues and which guns speak for themselves. */
export class GunCuePlanner {
  active: GunId = 'pistol'
  /** Guns that announce their own reloads. A pump may be announced separately. */
  readonly publishers = new Set<GunId>()
  private pumpAnnounced = false
  readonly spent: Record<GunId, number> = { pistol: 0, shotgun: 0, revolver: 0, carbine: 0 }
  private queue: Scheduled[] = []
  private last = new Map<string, number>()
  /** Two cues of the same name this close together are one sound. */
  static readonly DEDUPE = 0.08

  /** An announced event. Returns cues timed from `now`. */
  event(e: GunEvent, now: number): Scheduled[] {
    const gun = e.gun ?? this.active
    if (e.event === 'switch') {
      const from = this.active
      this.active = gun
      if (from === gun) return []
      this.cancel(from)
      return this.accept(SWITCH_CUES.map(cue => ({ at: now + cue.delay, gun, cue })))
    }
    if (e.event === 'draw' || e.event === 'holster') {
      const cue = SWITCH_CUES[e.event === 'draw' ? 1 : 0]
      return this.accept([{ at: now, gun, cue: { ...cue, delay: 0 } }])
    }
    if (NOT_HANDLING.has(e.event) || !Object.hasOwn(EVENT_CUES[gun], e.event)) return []
    const cues = EVENT_CUES[gun][e.event]
    if (gun === 'shotgun' && e.event === 'eject') {
      this.queue = this.queue.filter(s => s.gun !== gun || s.cue.type !== 'casing')
    } else if (gun === 'shotgun' && e.event.startsWith('pump')) {
      this.pumpAnnounced = true
      this.queue = this.queue.filter(s => s.gun !== gun || !isPump(s.cue))
    } else if (e.event !== 'dry' && e.event !== 'ready' && e.event !== 'cock' && !this.publishers.has(gun)) {
      this.publishers.add(gun)
      this.cancel(gun)
    }
    return this.accept(cues.flatMap(cue => {
      if (cue.type === 'casing' && gun === 'revolver') {
        const count = Math.min(6, this.spent.revolver)
        this.spent.revolver = 0
        return count ? [{ at: now + cue.delay, gun, cue: { ...cue, count } }] : []
      }
      return [{ at: now + cue.delay, gun, cue }]
    }))
  }

  /** The host fired `gun`. Returns the cases and (for a pump gun that does
   * not announce it) the pump, timed from `now`. */
  shot(gun: GunId, now: number, random: () => number = Math.random): Scheduled[] {
    this.spent[gun] = Math.min(99, this.spent[gun] + 1)
    const out: Scheduled[] = []
    const casing = GUNS[gun].casing
    if (casing) {
      const [a, b] = casing.lands
      out.push({ at: now + a + (b - a) * random(), gun, cue: cases(casing.kind, 0) })
    }
    if (gun === 'shotgun' && !this.pumpAnnounced) {
      for (const cue of EVENT_CUES.shotgun.pump) this.queue.push({ at: now + SHOTGUN_PUMP.after + cue.delay, gun, cue })
      this.queue.sort((a, b) => a.at - b.at)
    }
    return this.accept(out)
  }

  /** The host started a reload. Schedules the hands for a gun that does not
   * announce them. Nothing is returned now; `due` hands them out on time. */
  reload(gun: GunId, now: number, info: ReloadInfo): void {
    if (this.publishers.has(gun)) return
    this.queue = this.queue.filter(s => s.gun !== gun)
    const T = Math.max(0.2, info.reloadTime), empty = info.ammo <= 0
    const at = (u: number, cues: readonly Cue[]) => {
      for (const cue of cues) this.queue.push({ at: now + u * T + cue.delay, gun, cue })
    }
    const E = EVENT_CUES[gun]
    if (gun === 'pistol') {
      const R = PISTOL_RELOAD
      at(R.pouch, E.pouch)
      at(R.release, [E.release[0]])
      at(R.floor, [mag(false, 0)])
      at(R.seat, E.seat)
      if (empty) at(R.slide, E['slide-release'])
    } else if (gun === 'carbine') {
      const R = CARBINE_RELOAD
      at(R.release, E.release)
      at(R.pouch, E.pouch)
      at(R.seat, E.seat)
      if (empty) at(R.charge, E.charge)
    } else if (gun === 'revolver') {
      const R = REVOLVER_RELOAD
      at(R.open, E.open)
      const count = Math.min(6, this.spent.revolver)
      // Keep the rounds until the ejection actually plays. A rig can take
      // over the fallback schedule when it announces its first cylinder beat.
      at(R.eject, count ? E.eject.map(c => (c.type === 'casing' ? { ...c, count } : c)) : [E.eject[0]])
      at(R.load, E.load)
      at(R.close, E.close)
    } else {
      const R = SHOTGUN_RELOAD
      const missing = Math.max(1, Math.round(info.capacity - info.ammo))
      at(R.handle, E['reload-start'])
      for (let n = 0; n < missing; n++) at(missing === 1 ? R.first : R.first + (R.last - R.first) * n / (missing - 1), E.shell)
      if (empty && !this.pumpAnnounced) at(R.pump, E.pump)
    }
    if (gun !== 'revolver') this.spent[gun] = 0
    this.queue.sort((a, b) => a.at - b.at)
  }

  /** Scheduled cues due before `until` (now plus a little look-ahead, so the
   * audio clock can place them exactly). */
  due(until: number): Scheduled[] {
    if (!this.queue.length || this.queue[0].at > until) return []
    let n = 0
    while (n < this.queue.length && this.queue[n].at <= until) n++
    const due = this.accept(this.queue.splice(0, n))
    if (due.some(s => s.cue.type === 'casing' && s.cue.kind === 'brassRevolver')) this.spent.revolver = 0
    return due
  }

  /** Anything still waiting, e.g. for the headless checks. */
  pending(): readonly Scheduled[] {
    return this.queue
  }

  /** Cancel everything scheduled for a gun (it was put away mid-reload). */
  cancel(gun: GunId): void {
    this.queue = this.queue.filter(s => s.gun !== gun)
  }

  clear(): void {
    this.queue.length = 0
    this.last.clear()
  }

  /** Drop a cue heard a moment ago from another source. */
  private accept(list: Scheduled[]): Scheduled[] {
    return list.filter(s => {
      const key = `${s.gun}:${cueKey(s.cue)}`
      const previous = this.last.get(key)
      if (previous !== undefined && Math.abs(s.at - previous) < GunCuePlanner.DEDUPE) return false
      this.last.set(key, s.at)
      return true
    })
  }
}
