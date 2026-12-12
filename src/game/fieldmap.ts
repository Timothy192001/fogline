// The field map (plan Step 82): a pencil-and-ink sketch on squared paper, north (the enemy) up. The line with its
// traverses, the wire belts, the communication trench, the support line and the HQ dugout, the ruined farm, some shell
// holes, and the places you know: tonight's raid targets, the dump, the Crate. You: a red arrow, pointing the way you
// face. All drawn in code as SVG (the wobble comes from a seeded random, so it's the same sketch every time).
// Rules (projection, headings): rules/compass.ts.
import { T } from './map.ts'
import { NET } from './rules/trenchnet.ts'
import { RUIN } from './rules/ruin.ts'
import { DUGOUT } from './rules/dugout.ts'
import { COMPASS, toMap, heading } from './rules/compass.ts'

export interface MapPlace { x: number; z: number; label: string; kind: 'raid' | 'done' | 'site' | 'dump' | 'crate' | 'nest' }

const INK = '#3a2e22', PENCIL = '#6d604c', RED = '#a2281c'

function rnd(seed: number): () => number {
  let a = seed
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** A hand-drawn line through world points: every segment split and nudged a little. */
function sketch(pts: [number, number][], r: () => number, wob = 2.2): string {
  const out: string[] = []
  pts.forEach(([x, z], i) => {
    const [u, v] = toMap(x, z)
    if (i === 0) { out.push(`M${u.toFixed(1)} ${v.toFixed(1)}`); return }
    const [pu, pv] = toMap(pts[i - 1][0], pts[i - 1][1]), n = Math.max(1, Math.round(Math.hypot(u - pu, v - pv) / 26))
    for (let k = 1; k <= n; k++) { const f = k / n, j = k === n ? 0 : wob; out.push(`L${(pu + (u - pu) * f + (r() - 0.5) * j).toFixed(1)} ${(pv + (v - pv) * f + (r() - 0.5) * j).toFixed(1)}`) }
  })
  return out.join('')
}

let base = ''
/** The fixed part of the map (built once). */
function sketchBase(): string {
  if (base) return base
  const r = rnd(1916), M = COMPASS.map, s: string[] = []
  // squared paper
  for (let x = 0; x <= M.w; x += 40) s.push(`<line x1="${x}" y1="0" x2="${x}" y2="${M.h}" class="sq"/>`)
  for (let y = 0; y <= M.h; y += 40) s.push(`<line x1="0" y1="${y}" x2="${M.w}" y2="${y}" class="sq"/>`)
  // shell holes, pencilled
  for (let i = 0; i < 60; i++) {
    const x = T.x0 + r() * (T.x1 - T.x0), z = -6 - Math.pow(r(), 0.8) * 115, [u, v] = toMap(x, z)
    s.push(`<ellipse cx="${u.toFixed(0)}" cy="${v.toFixed(0)}" rx="${(4 + r() * 9).toFixed(1)}" ry="${(3 + r() * 6).toFixed(1)}" class="hole"/>`)
  }
  // the wire: dashed belts with crosses
  for (const z of T.wire) {
    s.push(`<path d="${sketch([[T.x0, z], [T.x1, z]], r, 3)}" class="wire"/>`)
    for (let x = T.x0 + 3; x < T.x1; x += 9) { const [u, v] = toMap(x, z); s.push(`<path d="M${u - 3} ${v - 3}L${u + 3} ${v + 3}M${u + 3} ${v - 3}L${u - 3} ${v + 3}" class="x"/>`) }
  }
  // the fire trench: a line of traverses (bays and buttresses)
  const fire: [number, number][] = []
  for (let x = T.x0; x <= T.x1; x += 8) fire.push([x, 0], [x + 4, 0], [x + 4, 2.2], [x + 8, 2.2])
  s.push(`<path d="${sketch(fire, r, 1.2)}" class="trench"/>`)
  // communication trench, support line, the HQ dugout
  s.push(`<path d="${sketch(NET.comm, r, 1.2)}" class="trench thin"/>`)
  s.push(`<path d="${sketch([[NET.support.x0, NET.support.z], [NET.support.x1, NET.support.z]], r, 1.5)}" class="trench"/>`)
  { const d = DUGOUT.room, [u0, v0] = toMap(d.x0, d.z0), [u1, v1] = toMap(d.x1, d.z1); s.push(`<rect x="${u0}" y="${v0}" width="${u1 - u0}" height="${v1 - v0}" class="hut"/>`) }
  // the ruined farm: broken walls
  s.push(`<path d="${sketch([[RUIN.x0, RUIN.z1], [RUIN.x0, RUIN.z0], [RUIN.x1, RUIN.z0], [RUIN.x1, RUIN.z1], [RUIN.door.x + RUIN.door.w / 2, RUIN.z1]], r, 1.5)}" class="ruin"/>`)
  // words
  const word = (x: number, z: number, t: string, cls = 'lbl') => { const [u, v] = toMap(x, z); s.push(`<text x="${u.toFixed(0)}" y="${v.toFixed(0)}" class="${cls}">${t}</text>`) }
  word(-60, 6.5, 'Fire trench'); word(9, 14, 'Comm. trench', 'lbl sm'); word(-26, NET.support.z + 6, 'Support line'); word(-12, DUGOUT.room.z1 + 3, 'HQ', 'lbl sm')
  word((RUIN.x0 + RUIN.x1) / 2, RUIN.z1 + 6, 'farm (ruin)', 'lbl sm'); word(-78, -40, "No man's land", 'lbl big')
  word(0, -120, 'to the enemy line, in the fog', 'lbl sm')
  // north arrow and a scale bar (50 m)
  s.push(`<g transform="translate(${M.w - 60} 70)"><path d="M0 -36L10 8L0 0L-10 8Z" class="north"/><text y="28" class="lbl">N</text></g>`)
  { const [u0, v] = toMap(T.x1 - 62, 48), [u1] = toMap(T.x1 - 12, 48); s.push(`<path d="M${u0} ${v}H${u1}M${u0} ${v - 6}V${v + 6}M${u1} ${v - 6}V${v + 6}" class="scale"/><text x="${(u0 + u1) / 2}" y="${v - 10}" class="lbl sm">50 m</text>`) }
  base = s.join('')
  return base
}

/** The whole map as an SVG string: the sketch, the places, and you (if `me`). */
export function fieldMapSvg(places: MapPlace[], me?: { x: number; z: number; yaw: number }): string {
  const M = COMPASS.map
  const marks = places.map((p) => {
    const [u, v] = toMap(p.x, p.z)
    const icon = p.kind === 'nest' ? `<path d="M-9 3C-9 -8 9 -8 9 3C4 6 -4 6 -9 3Z" class="blob"/>`
      : p.kind === 'crate' ? `<rect x="-7" y="-6" width="14" height="12" class="ic"/>`
      : p.kind === 'dump' ? `<path d="M-8 6L0 -7L8 6Z" class="ic"/>`
      : p.kind === 'done' ? `<path d="M-7 0L-2 6L8 -6" class="ic tick"/>`
      : `<circle r="9" class="ic ring"/><path d="M-6 -6L6 6M6 -6L-6 6" class="ic"/>`
    return `<g transform="translate(${u.toFixed(1)} ${v.toFixed(1)})" class="place ${p.kind}">${icon}<text y="-16" class="lbl sm">${p.label}</text></g>`
  }).join('')
  let you = ''
  if (me) {
    const [u, v] = toMap(Math.max(M.x0, Math.min(M.x1, me.x)), Math.max(M.z0, Math.min(M.z1, me.z)))
    you = `<g transform="translate(${u.toFixed(1)} ${v.toFixed(1)}) rotate(${heading(me.yaw).toFixed(1)})" class="you"><circle r="13" fill="none" stroke="${RED}" stroke-width="2"/><path d="M0 -20L8 8L0 3L-8 8Z" fill="${RED}"/></g>`
  }
  return `<svg class="fmap" viewBox="0 0 ${M.w} ${M.h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Field map">
    <style>.sq{stroke:#b8a77f;stroke-width:.6;opacity:.45}.hole{fill:none;stroke:${PENCIL};stroke-width:1;opacity:.55}
    .wire{fill:none;stroke:${PENCIL};stroke-width:1.3;stroke-dasharray:6 5}.x{stroke:${PENCIL};stroke-width:1.2}
    .trench{fill:none;stroke:${INK};stroke-width:4;stroke-linejoin:round}.trench.thin{stroke-width:3}
    .hut{fill:${INK};opacity:.75}.ruin{fill:none;stroke:${INK};stroke-width:2.5;stroke-dasharray:14 5}
    .lbl{font:italic 25px Georgia,'Times New Roman',serif;fill:${INK};text-anchor:middle}.lbl.sm{font-size:20px}.lbl.big{font-size:34px;opacity:.6}
    .north{fill:${INK}}.scale{stroke:${INK};stroke-width:2;fill:none}
    .ic{fill:none;stroke:${RED};stroke-width:2.5}.done .ic{stroke:#3d6b34}.dump .ic,.crate .ic,.site .ic{stroke:${INK}}.site{opacity:.7}.blob{fill:#5a1a12;stroke:${INK};stroke-width:1.5}.nest .lbl{fill:#5a1a12}.place .lbl{fill:${RED}}.done .lbl{fill:#3d6b34}.dump .lbl,.crate .lbl,.site .lbl{fill:${INK}}</style>
    <rect width="${M.w}" height="${M.h}" fill="#dccca4"/>${sketchBase()}${marks}${you}</svg>`
}

/** The map as a screen (M, or Pause > Field map). */
export class FieldMapScreen {
  private el: HTMLDivElement
  onClose: (() => void) | null = null

  constructor(root: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'overlay fieldmap'
    this.el.hidden = true
    root.append(this.el)
    this.el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a="close"]')) this.onClose?.() })
  }

  get isOpen(): boolean { return !this.el.hidden }

  open(places: MapPlace[], me: { x: number; z: number; yaw: number }, note: string): void {
    this.el.innerHTML = `<section class="panel map-panel"><h2>Field map</h2>${fieldMapSvg(places, me)}<p class="dim">${note}</p><button data-a="close" class="big" data-back>‹ Back</button></section>`
    this.el.hidden = false
  }

  close(): void { this.el.hidden = true }
}
