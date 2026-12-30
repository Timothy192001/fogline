// Loose patient records on the hall floor, and the air that moves them.
// Metres, seconds and radians, Y up, the floor at y = 0. No three import, so
// node can test it.
import { generator } from './asylum.ts'

export const RECORDS = {
  width: 0.21,
  length: 0.297,
  /** Where a sheet can come to rest: inside the skirting, short of both doors. */
  side: 1.95,
  near: 4.7,
  far: -7.7,
  /** Terminal speed of a sheet falling flat, m/s. */
  sink: 0.85,
  /** Nothing is lifted any further than this. */
  ceiling: 0.9,
  /** Metres from the middle of a muzzle blast to its edge, and how far ahead
   * of the shooter's feet that middle is. The hall is a tube, so it carries.
   * Any nearer and the wearer's own arms would hide it. */
  blast: 4,
  ahead: 2.2,
  /** A body slower than this leaves the paper lying. A shamble or a walk does. */
  stir: 2.3,
  /** Reach of the air dragged along behind a runner. */
  wake: 0.8,
  /** Seconds from the killing shot until the body hits the floor. */
  drop: 0.45,
  thud: 1.7,
} as const

export function recordCount(quality: string): number {
  return quality === 'low' ? 14 : 30
}

export interface Sheet {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  /** Its own resting height, so overlapping sheets never fight for depth. */
  rest: number
  yaw: number; spin: number
  /** Where it is in its side-to-side flutter, and which way that runs. */
  phase: number; sway: number
  /** Damp paper is slower to lift. 0 to 1, 1 is dry. */
  dry: number
  page: number
  resting: boolean
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

export function scatter(count: number, seed = 1911): Sheet[] {
  const random = generator(seed)
  return Array.from({ length: count }, (_, i) => {
    // Dropped in armfuls: most lie near one of three spills.
    const spill = [[-0.4, -4.4], [0.4, -2.6], [-0.4, 1.2]][i % 3]
    const loose = i % 5 === 4
    const spread = () => (random() + random() - 1) * 1.15
    return {
      x: clamp(loose ? (random() * 2 - 1) * 1.8 : spill[0] + spread(), -RECORDS.side, RECORDS.side),
      y: 0, z: clamp(loose ? RECORDS.far + random() * (RECORDS.near - RECORDS.far) : spill[1] + spread(), RECORDS.far, RECORDS.near),
      vx: 0, vy: 0, vz: 0,
      rest: 0.011 + i * 0.0004, yaw: random() * 6.283, spin: 0,
      phase: random() * 6.283, sway: random() * 6.283,
      dry: 0.45 + 0.55 * random(), page: i % 4, resting: true,
    }
  }).map(sheet => ({ ...sheet, y: sheet.rest }))
}

/** Push a sheet, in m/s. Lift also sets it turning. The air is thrown up off
 * the floor, so it loses its hold as a sheet rises. */
function push(s: Sheet, x: number, lift: number, z: number) {
  const up = lift * Math.max(0, 1 - s.y / RECORDS.ceiling)
  s.vx = clamp(s.vx + x * s.dry, -3, 3)
  s.vz = clamp(s.vz + z * s.dry, -3, 3)
  s.vy = Math.min(3.2, s.vy + up * s.dry)
  s.spin = clamp(s.spin + up * s.dry * 2.2 * Math.sin(s.phase * 3), -5, 5)
  s.resting = false
}

/** Muzzle gas rolling down onto the tiles. (fx, fz) is the way the shooter
 * faces along the floor, a unit vector. */
export function blast(sheets: readonly Sheet[], x: number, z: number, fx: number, fz: number): void {
  const cx = x + fx * RECORDS.ahead, cz = z + fz * RECORDS.ahead
  for (const s of sheets) {
    const dx = s.x - cx, dz = s.z - cz, d = Math.hypot(dx, dz)
    if (d >= RECORDS.blast) continue
    // The shooter's own body shelters what is behind them.
    const open = clamp(0.5 + (s.x - x) * fx + (s.z - z) * fz, 0, 1)
    if (!open) continue
    const w = open * (1 - d / RECORDS.blast) ** 1.4, out = 1 / Math.max(d, 0.25)
    push(s, w * (1.5 * fx + 0.9 * dx * out), 4.2 * w, w * (1.5 * fz + 0.9 * dz * out))
  }
}

/** The ring of air squeezed out from under a falling body. */
export function thud(sheets: readonly Sheet[], x: number, z: number): void {
  for (const s of sheets) {
    const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz)
    if (d >= RECORDS.thud) continue
    const w = 1 - d / RECORDS.thud, out = 1 / Math.max(d, 0.25)
    push(s, 1.7 * w * dx * out, 1.5 * w, 1.7 * w * dz * out)
  }
}

/** Air dragged after a runner at (x, z) moving at (vx, vz). Call every step. */
export function wake(sheets: readonly Sheet[], x: number, z: number, vx: number, vz: number, dt: number): void {
  const speed = Math.hypot(vx, vz)
  if (speed <= RECORDS.stir) return
  const force = Math.min(1.5, speed - RECORDS.stir) * dt * 14
  for (const s of sheets) {
    const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz)
    if (d >= RECORDS.wake) continue
    const w = force * (1 - d / RECORDS.wake), out = 0.6 / Math.max(d, 0.2)
    push(s, w * (vx / speed + dx * out), 1.3 * w, w * (vz / speed + dz * out))
  }
}

/** How far it has tipped in its flutter. Flat again by the time it lands. */
export function tilt(s: Sheet): number {
  return 0.75 * Math.min(1, Math.max(0, s.y - s.rest) / 0.16) * Math.sin(s.phase)
}

/** Height of the middle that keeps a tipped sheet's low edge off the floor. */
export function clearance(s: Sheet): number {
  return s.y + Math.abs(Math.sin(tilt(s))) * RECORDS.length / 2
}

function step(s: Sheet, dt: number) {
  const aloft = s.y > s.rest + 1e-4 || s.vy > 0
  if (aloft) {
    // All area and no weight: it takes the air's speed almost at once, then
    // sinks in slips from side to side.
    s.vy += (-RECORDS.sink - s.vy) * (1 - Math.exp(-dt / 0.24))
    const drag = Math.exp(-dt / 0.5)
    s.vx *= drag
    s.vz *= drag
    s.spin *= Math.exp(-dt / 0.9)
    s.phase += 7.5 * dt
    const slip = 0.55 * Math.cos(s.phase) * Math.min(1, (s.y - s.rest) / 0.16) * dt
    s.x += slip * Math.sin(s.sway)
    s.z += slip * Math.cos(s.sway)
  } else {
    const drag = Math.exp(-dt / 0.09)
    s.vx *= drag
    s.vz *= drag
    s.spin *= drag
  }
  s.x += s.vx * dt
  s.y += s.vy * dt
  s.z += s.vz * dt
  s.yaw += s.spin * dt
  if (Math.abs(s.x) > RECORDS.side) {
    s.x = clamp(s.x, -RECORDS.side, RECORDS.side)
    s.vx *= -0.2
  }
  if (s.z > RECORDS.near || s.z < RECORDS.far) {
    s.z = clamp(s.z, RECORDS.far, RECORDS.near)
    s.vz *= -0.2
  }
  if (s.y <= s.rest) {
    s.y = s.rest
    s.vy = 0
    if (Math.hypot(s.vx, s.vz) < 0.02) {
      s.vx = s.vz = s.spin = 0
      s.resting = true
    }
  }
}

/** Fixed small steps, so a slow frame lands a sheet in the same place. */
export function flutter(s: Sheet, dt: number): void {
  const steps = Math.max(1, Math.ceil(dt * 60 - 1e-6))
  for (let i = 0; i < steps && !s.resting; i++) step(s, dt / steps)
}

/** Four typed ward forms, two by two in one greyscale picture. 255 is bare
 * paper. Nothing on them can be read, only recognised as writing. */
export function recordPages(side = 256): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(side * side * 4).fill(255), random = generator(0x3f0d)
  const half = side / 2
  const ink = (page: number, x: number, y: number, w: number, h: number, value: number) => {
    const ox = (page % 2) * half, oy = (page >> 1) * half
    // Whole pixels, and at least one, so a hairline rule stays a hairline.
    const left = Math.round(x * half), right = Math.min(half, left + Math.max(1, Math.round(w * half)))
    const top = Math.round(y * half), bottom = Math.min(half, top + Math.max(1, Math.round(h * half)))
    for (let j = top; j < bottom; j++) {
      for (let i = left; i < right; i++) {
        const at = ((oy + j) * side + ox + i) * 4
        for (let c = 0; c < 3; c++) pixels[at + c] = Math.min(pixels[at + c], value)
      }
    }
  }
  const line = 1 / half
  for (let page = 0; page < 4; page++) {
    ink(page, 0.24, 0.07, 0.52, 0.03, 60) // the hospital's name
    ink(page, 0.09, 0.14, 0.82, line, 90)
    const photo = page === 1
    if (photo) ink(page, 0.66, 0.18, 0.24, 0.24, 95)
    for (let row = 0; row < 17; row++) {
      const y = 0.19 + row * 0.044
      if (page === 2) ink(page, 0.09, y + 0.026, 0.82, line, 150) // a ruled chart
      if (random() < 0.14) continue
      const end = (photo && y < 0.44 ? 0.6 : 0.9) - 0.25 * random() ** 3
      for (let x = 0.1; x < end;) {
        const word = Math.min(end - x, 0.03 + 0.1 * random())
        ink(page, x, y, word, 0.014, 70 + 60 * random())
        x += word + 0.024
      }
    }
    if (page === 2) for (const x of [0.3, 0.55]) ink(page, x, 0.18, line, 0.76, 120)
    if (page === 3) ink(page, 0.58, 0.84, 0.3, 0.06, 105) // a stamp
  }
  return pixels
}
