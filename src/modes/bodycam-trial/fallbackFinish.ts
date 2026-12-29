// Weathered finish for the scaffold's plain corridor batch, used only while it
// is still the hall on screen (for example when a ward texture fails to load).
// Pure logic: no three import, so node can test it. Metres and seconds.
import { generator } from './asylum.ts'

/** Seconds the plain corridor must stay on screen before it is dressed. The
 * asylum normally takes over well inside this, so the dressing never flashes
 * up on a healthy load. */
export const DRESS_DELAY = 2
/** A frame gap longer than this (a hidden tab, a debugger) does not count as
 * the corridor being watched. */
export const MAX_STEP = 0.25
/** While the batch cannot be found, look for it this often, not every frame. */
export const SEARCH_INTERVAL = 0.5
/** Failed builds back off and finally give up. */
export const RETRY_BASE = 4
export const MAX_ATTEMPTS = 3
/** Seed for the locally generated noise. Same seed, same hall, every run. */
export const FINISH_SEED = 0x0f1a57e5

// ---------------------------------------------------------------------------
// Lifecycle

export type FinishPhase = 'watching' | 'preparing' | 'dressed' | 'closed'

/** What the module could see of the scaffold corridor this frame, read after
 * the host has synced the corridor's visibility. */
export interface CorridorView {
  /** Simulation seconds (state.time). */
  time: number
  /** The instanced corridor batch was located in the scene. */
  found: boolean
  /** It has drawable geometry: a position attribute and at least one instance. */
  geometry: boolean
  /** Its material is one this finish knows how to dress. */
  material: boolean
  /** It and every ancestor are visible and attached to the scene. The host
   * hides it as soon as a corridor replacement is healthy. */
  visible: boolean
  /** Its bounds intersect the camera frustum. */
  onScreen: boolean
  /** A replacement layout is in the scene even if the host has not hidden the
   * plain hall yet. */
  replaced: boolean
}

export interface FinishState {
  phase: FinishPhase
  /** Seconds the plain corridor has been continuously on screen. */
  shownFor: number
  /** The previous frame showed the plain corridor; only then does the gap
   * since it count towards shownFor. */
  seen: boolean
  lastTime: number | null
  /** Identifies the build in flight; stale completions are discarded. */
  ticket: number
  /** Failed builds since the last success. */
  attempts: number
  /** No new build starts before this time. */
  retryAt: number
  /** Successful dressings, and restorations, over the whole trial. */
  dressings: number
  restorations: number
  /** Last reason the phase changed, for the debug handle and tests. */
  reason: string
}

/**
 * - `prepare`: build the material (ticket in state) and report back with settle().
 * - `apply`: swap it onto the batch now.
 * - `restore`: put the original material back and release everything owned.
 * - `cancel`: a build is in flight; release whatever it produced.
 * - `discard`: a build finished that is no longer wanted; release it.
 */
export type FinishAction = 'none' | 'prepare' | 'apply' | 'restore' | 'cancel' | 'discard'

export interface Step { state: FinishState; action: FinishAction }

export function initialFinish(): FinishState {
  return {
    phase: 'watching', shownFor: 0, seen: false, lastTime: null, ticket: 0, attempts: 0, retryAt: 0,
    dressings: 0, restorations: 0, reason: 'start',
  }
}

/** The plain hall is the one being drawn, and could carry the finish. */
export function plainHallShown(view: CorridorView): boolean {
  return view.found && view.geometry && view.material && view.visible && !view.replaced
}

/** Advance once per frame with what the host left on screen. */
export function advanceFinish(state: FinishState, view: CorridorView): Step {
  if (state.phase === 'closed') return { state, action: 'none' }
  const step = state.lastTime === null || !Number.isFinite(view.time)
    ? 0 : Math.min(Math.max(view.time - state.lastTime, 0), MAX_STEP)
  const next: FinishState = { ...state, lastTime: Number.isFinite(view.time) ? view.time : state.lastTime }
  const shown = plainHallShown(view)
  next.seen = shown && view.onScreen

  if (state.phase === 'dressed') {
    if (shown) return { state: next, action: 'none' }
    return {
      state: { ...next, phase: 'watching', shownFor: 0, restorations: state.restorations + 1, reason: lostReason(view) },
      action: 'restore',
    }
  }
  if (state.phase === 'preparing') {
    if (shown) return { state: next, action: 'none' }
    return { state: { ...next, phase: 'watching', shownFor: 0, reason: lostReason(view) }, action: 'cancel' }
  }

  // Watching. Only time spent on screen counts; any gap starts the wait again.
  if (!shown || !view.onScreen) {
    return { state: { ...next, shownFor: 0, reason: shown ? 'off screen' : lostReason(view) }, action: 'none' }
  }
  const shownFor = state.seen ? state.shownFor + step : 0
  if (shownFor < DRESS_DELAY || view.time < state.retryAt) {
    const reason = shownFor < DRESS_DELAY ? 'plain hall on screen'
      : state.retryAt === Infinity ? 'gave up' : 'waiting to retry'
    return { state: { ...next, shownFor, reason }, action: 'none' }
  }
  return {
    state: { ...next, shownFor, phase: 'preparing', ticket: state.ticket + 1, reason: 'dressing plain hall' },
    action: 'prepare',
  }
}

/** A build finished, well or badly. */
export function settleFinish(state: FinishState, ticket: number, ok: boolean, time: number): Step {
  if (state.phase !== 'preparing' || ticket !== state.ticket) return { state, action: 'discard' }
  if (ok) {
    return {
      state: { ...state, phase: 'dressed', attempts: 0, dressings: state.dressings + 1, reason: 'dressed' },
      action: 'apply',
    }
  }
  const attempts = state.attempts + 1
  const retryAt = attempts >= MAX_ATTEMPTS ? Infinity : time + RETRY_BASE * 2 ** (attempts - 1)
  return {
    state: { ...state, phase: 'watching', shownFor: 0, seen: false, attempts, retryAt, reason: attempts >= MAX_ATTEMPTS ? 'gave up' : 'build failed' },
    action: 'discard',
  }
}

/** The trial is exiting or the module was stopped. Final. */
export function closeFinish(state: FinishState): Step {
  const action: FinishAction = state.phase === 'dressed' ? 'restore' : state.phase === 'preparing' ? 'cancel' : 'none'
  return {
    state: {
      ...state, phase: 'closed', shownFor: 0, seen: false,
      restorations: state.restorations + (action === 'restore' ? 1 : 0), reason: 'trial exit',
    },
    action,
  }
}

function lostReason(view: CorridorView): string {
  if (!view.found) return 'no corridor batch'
  if (!view.geometry) return 'no corridor geometry'
  if (!view.material) return 'unsupported material'
  if (view.replaced || !view.visible) return 'asylum took over'
  return 'hidden'
}

// ---------------------------------------------------------------------------
// Which surface each box in the batch is

/** Values are written into the per-instance data texture; keep the shader's
 * constants in step (fallbackFinishMaterial.ts). */
export const KIND = { plaster: 0, ceiling: 1, tile: 2, panel: 3, rib: 4, iron: 5, brass: 6 } as const
export type FinishKind = keyof typeof KIND

export interface BoxInfo {
  /** Box size along its own x, y, z, in metres. */
  size: readonly [number, number, number]
  /** Centre in world space. */
  centre: readonly [number, number, number]
  /** Linear instance tint. */
  tint: readonly [number, number, number]
}

export interface BoxFinish {
  kind: FinishKind
  /** The box axis the wood grain or the tile glaze runs along. */
  grain: 0 | 1 | 2
  /** 0..1, varies boards and tiles without a visible pattern. */
  seed: number
}

const luminance = ([r, g, b]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** Colour strength of a linear tint: 0 for grey, towards 1 for a pure hue. */
export function chroma(tint: readonly number[]): number {
  const most = Math.max(...tint), least = Math.min(...tint)
  return most > 1e-6 ? (most - least) / most : 0
}

/**
 * Sort one box by its tint and shape. The batch only carries a matrix and a
 * colour per box, so this is the one place that reads meaning into them:
 * - thin horizontal slabs are floor tiles low down, ceiling plaster high up,
 * - near-black neutral boxes are ironwork, small bright golden ones brass,
 * - pale boxes are plaster,
 * - dark warm boxes are timber: narrow ones (both lesser sides under 0.3 m)
 *   are ribs, rails and mouldings, the rest panelling, doors and frames.
 */
export function classifyBox(box: BoxInfo, index = 0): BoxFinish {
  const [w, h, d] = box.size.map(Math.abs)
  const order = [0, 1, 2].sort((a, b) => [w, h, d][b] - [w, h, d][a]) as (0 | 1 | 2)[]
  const lengths = order.map(i => [w, h, d][i])
  const seed = hash01(index, box.centre[0], box.centre[1], box.centre[2])
  const light = luminance(box.tint), colour = chroma(box.tint)

  const slab = h <= 0.15 && h < w && h < d && Math.min(w, d) >= 0.3
  if (slab) return { kind: box.centre[1] < 0.6 ? 'tile' : 'ceiling', grain: w >= d ? 0 : 2, seed }
  if (light < 0.03 && colour < 0.35) return { kind: 'iron', grain: order[0], seed }
  if (light > 0.12 && colour > 0.6 && lengths[0] < 0.5) return { kind: 'brass', grain: order[0], seed }
  if (light >= 0.2 || colour < 0.25) return { kind: 'plaster', grain: 1, seed }
  if (lengths[1] < 0.3) return { kind: 'rib', grain: order[0], seed }
  // Panelling is boarded upright, whichever way the panel runs.
  return { kind: 'panel', grain: 1, seed }
}

function hash01(...values: number[]): number {
  let h = 0x811c9dc5
  for (const v of values) {
    h = Math.imul(h ^ Math.round(v * 1000), 0x01000193)
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995)
  }
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** RGBA8 rows for the data texture: kind, grain axis, seed, and 255 for a
 * box the finish recognised. Padded to `width` x `height`. */
export function packFinish(finishes: readonly BoxFinish[], width = 256): { data: Uint8Array<ArrayBuffer>; width: number; height: number } {
  const w = Math.max(1, Math.min(width, finishes.length || 1))
  const height = Math.max(1, Math.ceil(finishes.length / w))
  const data = new Uint8Array(w * height * 4)
  finishes.forEach((f, i) => {
    data.set([KIND[f.kind], f.grain, Math.min(255, Math.floor(f.seed * 256)), 255], i * 4)
  })
  return { data, width: w, height }
}

/** Decompose a column-major 4x4 matrix (three's Matrix4.elements) into the
 * per-axis scale and the translation. */
export function boxFromMatrix(e: ArrayLike<number>, offset = 0): { size: [number, number, number]; centre: [number, number, number] } {
  const axis = (c: number) => Math.hypot(e[offset + c * 4], e[offset + c * 4 + 1], e[offset + c * 4 + 2])
  return { size: [axis(0), axis(1), axis(2)], centre: [e[offset + 12], e[offset + 13], e[offset + 14]] }
}

// ---------------------------------------------------------------------------
// Seeded tileable noise

/**
 * Four independent seamless value-noise fields, RGBA8, side x side:
 * - r: broad blotches (plaster mottle, floor dirt),
 * - g: middle detail (stain edges, varnish wear),
 * - b: fine grit (speckles, wood fibre, chips),
 * - a: soft, stretched for water runs and tide lines.
 * Every channel is stretched to the full 0..255 range.
 */
export function finishNoise(seed = FINISH_SEED, side = 256): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(side) || side < 16 || (side & (side - 1))) throw new RangeError('side must be a power of two >= 16')
  const random = generator(seed)
  const pixels = new Uint8Array(side * side * 4)
  const bands: [first: number, last: number, falloff: number][] = [
    [2, side / 16, 0.62], [8, side / 4, 0.55], [side / 8, side / 2, 0.7], [4, side / 8, 0.5],
  ]
  bands.forEach(([first, last, falloff], channel) => {
    const field = new Float32Array(side * side)
    for (let cells = first, weight = 1; cells <= last; cells *= 2, weight *= falloff) {
      const lattice = Float32Array.from({ length: cells * cells }, random)
      for (let y = 0; y < side; y++) {
        const v = y * cells / side, j = Math.floor(v), fy = smooth(v - j)
        const l = (j + 1) % cells
        for (let x = 0; x < side; x++) {
          const u = x * cells / side, i = Math.floor(u), fx = smooth(u - i)
          const k = (i + 1) % cells
          const top = lattice[j * cells + i] + (lattice[j * cells + k] - lattice[j * cells + i]) * fx
          const low = lattice[l * cells + i] + (lattice[l * cells + k] - lattice[l * cells + i]) * fx
          field[y * side + x] += weight * (top + (low - top) * fy)
        }
      }
    }
    let least = Infinity, most = -Infinity
    for (const f of field) { least = Math.min(least, f); most = Math.max(most, f) }
    const range = most - least || 1
    for (let i = 0; i < field.length; i++) pixels[i * 4 + channel] = Math.round(255 * (field[i] - least) / range)
  })
  return pixels
}

function smooth(t: number) { return t * t * (3 - 2 * t) }

/** Noise resolution for a quality setting. */
export function noiseSide(quality: string): number {
  return quality === 'low' ? 128 : 256
}
