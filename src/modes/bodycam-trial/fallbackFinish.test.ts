import assert from 'node:assert/strict'
import {
  DRESS_DELAY, FINISH_SEED, KIND, MAX_ATTEMPTS, MAX_STEP,
  advanceFinish, boxFromMatrix, chroma, classifyBox, closeFinish, finishNoise, initialFinish, noiseSide, packFinish,
  plainHallShown, settleFinish,
  type BoxInfo, type CorridorView, type FinishAction, type FinishState,
} from './fallbackFinish.ts'

// ---------------------------------------------------------------------------
// Plain state snapshots, one per rendered frame, after the host's corridor sync.

const plain = (time: number, over: Partial<CorridorView> = {}): CorridorView => ({
  time, found: true, geometry: true, material: true, visible: true, onScreen: true, replaced: false, ...over,
})
/** The host hides the plain hall the frame a corridor replacement is healthy. */
const takenOver = (time: number): CorridorView => plain(time, { visible: false, replaced: true })

interface Run { state: FinishState; actions: { time: number; action: FinishAction }[] }

/** Drive the lifecycle frame by frame. A build reports back `buildFrames`
 * frames after it starts, with `ok`. */
function run(frames: CorridorView[], options: { buildFrames?: number; ok?: boolean | ((ticket: number) => boolean) } = {}): Run {
  let state = initialFinish()
  const actions: Run['actions'] = []
  let pending: { ticket: number; due: number } | undefined
  frames.forEach((view, frame) => {
    const step = advanceFinish(state, view)
    state = step.state
    if (step.action !== 'none') actions.push({ time: view.time, action: step.action })
    if (step.action === 'prepare') pending = { ticket: state.ticket, due: frame + (options.buildFrames ?? 1) }
    if (step.action === 'cancel') pending = undefined
    if (pending && frame >= pending.due) {
      const ok = typeof options.ok === 'function' ? options.ok(pending.ticket) : options.ok ?? true
      const settled = settleFinish(state, pending.ticket, ok, view.time)
      state = settled.state
      actions.push({ time: view.time, action: settled.action })
      pending = undefined
    }
  })
  return { state, actions }
}
const frames = (from: number, to: number, dt: number, make: (t: number) => CorridorView) => {
  const out: CorridorView[] = []
  for (let t = from; t <= to + 1e-9; t += dt) out.push(make(+t.toFixed(6)))
  return out
}
const names = (r: Run) => r.actions.map(a => a.action)

// Delayed loading: the asylum is slow but arrives before the delay is up. The
// plain hall is never dressed, so the healthy look never flickers.
{
  const r = run([...frames(0, 1.8, 1 / 30, plain), ...frames(1.8 + 1 / 30, 8, 1 / 30, takenOver)])
  assert.deepEqual(names(r), [])
  assert.equal(r.state.phase, 'watching')
  assert.equal(r.state.dressings, 0)
  assert.equal(r.state.shownFor, 0)
  assert.equal(r.state.reason, 'asylum took over')
}

// Permanent failure (a ward texture 404s): dressed once two seconds in, kept
// for the whole trial, restored on exit.
{
  const r = run(frames(0, 60, 1 / 30, plain), { buildFrames: 3 })
  const prepare = r.actions.find(a => a.action === 'prepare')!
  assert.ok(prepare.time >= DRESS_DELAY && prepare.time < DRESS_DELAY + 0.05, `dressed at ${prepare.time}`)
  assert.deepEqual(names(r), ['prepare', 'apply'])
  assert.equal(r.state.phase, 'dressed')
  assert.equal(r.state.dressings, 1)
  const exit = closeFinish(r.state)
  assert.equal(exit.action, 'restore')
  assert.equal(exit.state.phase, 'closed')
  assert.equal(exit.state.restorations, 1)
  // Closed is final: nothing more happens, even if the hall still shows.
  assert.equal(advanceFinish(exit.state, plain(61)).action, 'none')
  assert.equal(closeFinish(exit.state).action, 'none')
}

// Slow frames: the delay is in simulation seconds and a long stall (a hidden
// tab) does not count as being watched.
{
  const r = run([plain(0), plain(10), plain(10.1)])
  assert.deepEqual(names(r), [])
  assert.ok(Math.abs(r.state.shownFor - (MAX_STEP + 0.1)) < 1e-9)
  const steady = run(frames(0, 2.2, 0.075, plain))
  assert.deepEqual(names(steady).slice(0, 1), ['prepare'])
}

// The two seconds must be continuous: a glimpse, a gap, then the full wait.
{
  const r = run([
    ...frames(0, 1.5, 0.1, plain),
    ...frames(1.6, 1.9, 0.1, t => plain(t, { onScreen: false })),
    ...frames(2.0, 3.9, 0.1, plain),
  ])
  assert.deepEqual(names(r), [])
  const later = run([...frames(0, 1.5, 0.1, plain), plain(1.6, { onScreen: false }), ...frames(1.7, 3.8, 0.1, plain)])
  assert.equal(later.actions[0]?.action, 'prepare')
  assert.ok(later.actions[0].time >= 1.7 + DRESS_DELAY - 1e-9)
}

// Missing geometry: no batch, a batch without positions, or a material the
// finish cannot clone. Nothing is ever prepared.
{
  for (const over of [{ found: false }, { geometry: false }, { material: false }] as Partial<CorridorView>[]) {
    const r = run(frames(0, 10, 0.1, t => plain(t, over)))
    assert.deepEqual(names(r), [], JSON.stringify(over))
    assert.equal(r.state.phase, 'watching')
    assert.equal(r.state.shownFor, 0)
  }
  assert.equal(run(frames(0, 5, 0.1, t => plain(t, { found: false }))).state.reason, 'no corridor batch')
  assert.equal(run(frames(0, 5, 0.1, t => plain(t, { geometry: false }))).state.reason, 'no corridor geometry')
  // Geometry appears late (the batch is found on a later search): the wait starts then.
  const r = run([...frames(0, 3, 0.1, t => plain(t, { found: false })), ...frames(3.1, 6, 0.1, plain)])
  assert.ok(r.actions[0].time >= 3.1 + DRESS_DELAY - 1e-9)
  // Geometry lost while dressed: the original goes straight back.
  const lost = run([...frames(0, 4, 0.1, plain), plain(4.1, { geometry: false })])
  assert.deepEqual(names(lost), ['prepare', 'apply', 'restore'])
  assert.equal(lost.state.reason, 'no corridor geometry')
}

// Late handoff: the asylum arrives after the hall was dressed. The original is
// restored on the very first frame the host hides the plain hall.
{
  const r = run([...frames(0, 6.9, 1 / 30, plain), ...frames(7, 9, 1 / 30, takenOver)])
  assert.deepEqual(names(r), ['prepare', 'apply', 'restore'])
  assert.equal(r.actions[2].time, 7)
  assert.equal(r.state.phase, 'watching')
  assert.equal(r.state.restorations, 1)
  // A replacement in the scene counts even before the host's next sync hides the hall.
  const early = run([...frames(0, 4, 0.1, plain), plain(4.1, { replaced: true })])
  assert.deepEqual(names(early), ['prepare', 'apply', 'restore'])
}

// Handoff while the material is still compiling: the build is cancelled, and
// when it reports back anyway its result is discarded, never applied.
{
  let state = initialFinish()
  for (const view of frames(0, DRESS_DELAY + 0.1, 0.1, plain)) state = advanceFinish(state, view).state
  assert.equal(state.phase, 'preparing')
  const ticket = state.ticket
  const cancel = advanceFinish(state, takenOver(DRESS_DELAY + 0.2))
  assert.equal(cancel.action, 'cancel')
  const late = settleFinish(cancel.state, ticket, true, DRESS_DELAY + 0.3)
  assert.equal(late.action, 'discard')
  assert.equal(late.state.phase, 'watching')
  assert.equal(late.state.dressings, 0)
  // Exit mid-build also cancels.
  assert.equal(closeFinish(state).action, 'cancel')
}

// The asylum is later stopped (its hook failed) and the plain hall comes back:
// it is dressed again after a fresh two seconds.
{
  const r = run([...frames(0, 3, 0.1, plain), ...frames(3.1, 5, 0.1, takenOver), ...frames(5.1, 9, 0.1, plain)])
  assert.deepEqual(names(r), ['prepare', 'apply', 'restore', 'prepare', 'apply'])
  assert.ok(r.actions[3].time >= 5.1 + DRESS_DELAY - 1e-9)
  assert.equal(r.state.dressings, 2)
}

// Failed builds back off and finally give up; stale reports are discarded.
{
  const r = run(frames(0, 120, 0.1, plain), { ok: false })
  assert.equal(r.actions.filter(a => a.action === 'prepare').length, MAX_ATTEMPTS)
  assert.equal(r.state.reason, 'gave up')
  assert.equal(r.state.phase, 'watching')
  const second = run(frames(0, 30, 0.1, plain), { ok: ticket => ticket > 1 })
  assert.deepEqual(names(second), ['prepare', 'discard', 'prepare', 'apply'])
  assert.equal(second.state.attempts, 0)
  const stale = settleFinish({ ...initialFinish(), phase: 'preparing', ticket: 4 }, 3, true, 1)
  assert.equal(stale.action, 'discard')
  assert.equal(stale.state.phase, 'preparing')
}

// Snapshots are values: advancing never mutates the input state.
{
  const before = initialFinish()
  const copy = structuredClone(before)
  advanceFinish(before, plain(0.5))
  assert.deepEqual(before, copy)
  assert.equal(plainHallShown(plain(0)), true)
  assert.equal(plainHallShown(plain(0, { visible: false })), false)
  assert.equal(plainHallShown(plain(0, { replaced: true })), false)
}

// ---------------------------------------------------------------------------
// Surfaces read from the scaffold's boxes (corridor.ts tints, made linear).

const srgb = (hex: number): [number, number, number] => [16, 8, 0].map(shift => {
  const c = ((hex >> shift) & 255) / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}) as [number, number, number]
const box = (tint: number, x: number, y: number, z: number, w: number, h: number, d: number): BoxInfo =>
  ({ size: [w, h, d], centre: [x, y, z], tint: srgb(tint) })
const kind = (b: BoxInfo) => classifyBox(b).kind

const plaster = 0xa69d83, wood = 0x503d30, trim = 0x302620, iron = 0x17191a
{
  assert.equal(kind(box(plaster, 2.3, 1.75, -1.5, 0.1, 3.5, 13)), 'plaster')
  assert.equal(kind(box(plaster, 0, 1.75, -8, 4.5, 3.5, 0.1)), 'plaster')
  assert.equal(kind(box(0x716c5c, 0, 3.55, -1.5, 4.6, 0.1, 13)), 'ceiling')
  assert.equal(kind(box(0x57524a, 0, -0.05, 0, 0.496, 0.1, 0.496)), 'tile')
  assert.equal(kind(box(0x756e60, 0.5, -0.05, 0, 0.496, 0.1, 0.496)), 'tile')
  // Panelling is boarded upright even though the dado runs 13 m along the wall.
  const dado = classifyBox(box(wood, 2.23, 0.56, -1.5, 0.05, 1.12, 13))
  assert.deepEqual([dado.kind, dado.grain], ['panel', 1])
  // The chair rail is one continuous rib with its grain along the hall.
  const rail = classifyBox(box(trim, 2.18, 1, -1.5, 0.12, 0.09, 13))
  assert.deepEqual([rail.kind, rail.grain], ['rib', 2])
  const rib = classifyBox(box(trim, 2.19, 0.54, -3, 0.06, 0.9, 0.055))
  assert.deepEqual([rib.kind, rib.grain], ['rib', 1])
  assert.equal(kind(box(trim, 2.15, 1.74, -2.35, 0.23, 3.48, 0.2)), 'rib') // pilaster
  assert.equal(classifyBox(box(trim, 0, 3.39, -2.35, 4.3, 0.22, 0.21)).grain, 0) // ceiling beam
  assert.equal(kind(box(wood, 0, 2.88, -7.83, 2.06, 0.14, 0.28)), 'rib') // lintel, not a slab
  assert.equal(kind(box(trim, 0, 1.43, -7.83, 1.86, 2.86, 0.12)), 'panel') // door frame
  assert.equal(kind(box(0x765c44, 0.42, 1.35, -7.75, 0.82, 2.7, 0.08)), 'panel') // door leaf
  assert.equal(kind(box(iron, 0.42, 1.95, -7.7, 0.65, 1.2, 0.02)), 'iron')
  assert.equal(kind(box(iron, 2.22, 2, -5.6, 0.09, 0.4, 0.15)), 'iron')
  assert.equal(kind(box(0xa18651, 0.11, 1.13, -7.65, 0.05, 0.28, 0.08)), 'brass')
  // Unknown greys fall back to plaster rather than to timber.
  assert.equal(kind({ size: [1, 1, 1], centre: [0, 1, 0], tint: [0.1, 0.1, 0.1] }), 'plaster')
  assert.equal(chroma([0, 0, 0]), 0)
  // Seeds are stable and spread out.
  const a = classifyBox(box(0x57524a, 0, -0.05, 0, 0.496, 0.1, 0.496), 3)
  assert.equal(a.seed, classifyBox(box(0x57524a, 0, -0.05, 0, 0.496, 0.1, 0.496), 3).seed)
  const seeds = Array.from({ length: 200 }, (_, i) => classifyBox(box(0x57524a, (i % 9) * 0.5, -0.05, Math.floor(i / 9) * 0.5, 0.496, 0.1, 0.496), i).seed)
  assert.ok(seeds.every(s => s >= 0 && s < 1))
  assert.ok(new Set(seeds.map(s => Math.floor(s * 10))).size >= 9, 'seeds cover the range')
}

// Matrices decompose into box size and centre; the pack is texel per box.
{
  // Column-major makeScale(2, 3, 4).setPosition(5, 6, 7).
  const m = [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 5, 6, 7, 1]
  assert.deepEqual(boxFromMatrix([0, ...m], 1), { size: [2, 3, 4], centre: [5, 6, 7] })
  const finishes = [
    { kind: 'rib', grain: 2, seed: 0.5 }, { kind: 'tile', grain: 0, seed: 0.999 }, { kind: 'plaster', grain: 1, seed: 0 },
  ] as const
  const packed = packFinish(finishes, 2)
  assert.deepEqual([packed.width, packed.height], [2, 2])
  assert.deepEqual([...packed.data.slice(0, 12)], [KIND.rib, 2, 128, 255, KIND.tile, 0, 255, 255, KIND.plaster, 1, 0, 255])
  // Padding texels read as "not recognised", so the shader leaves them plain.
  assert.equal(packed.data[15], 0)
  assert.deepEqual([packFinish([]).width, packFinish([]).height], [1, 1])
}

// ---------------------------------------------------------------------------
// Seeded, locally generated noise.

{
  const side = 64
  const a = finishNoise(FINISH_SEED, side)
  assert.equal(a.length, side * side * 4)
  assert.deepEqual(a, finishNoise(FINISH_SEED, side), 'same seed, same noise')
  const b = finishNoise(FINISH_SEED + 1, side)
  let differ = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differ++
  assert.ok(differ > a.length * 0.9, 'another seed, another hall')
  for (let c = 0; c < 4; c++) {
    let least = 255, most = 0, sum = 0
    for (let i = c; i < a.length; i += 4) { least = Math.min(least, a[i]); most = Math.max(most, a[i]); sum += a[i] }
    assert.deepEqual([least, most], [0, 255], `channel ${c} stretched`)
    const mean = sum / (side * side)
    assert.ok(mean > 60 && mean < 195, `channel ${c} mean ${mean}`)
    // Seamless: the wrap seam is no rougher than the field inside it.
    let seam = 0, inner = 0
    for (let y = 0; y < side; y++) {
      seam += Math.abs(a[(y * side + side - 1) * 4 + c] - a[(y * side) * 4 + c])
      inner += Math.abs(a[(y * side + side / 2) * 4 + c] - a[(y * side + side / 2 - 1) * 4 + c])
    }
    assert.ok(seam <= inner * 2 + side * 2, `channel ${c} tiles (${seam} vs ${inner})`)
  }
  // The broad channel is smoother than the grit channel.
  const roughness = (c: number) => {
    let total = 0
    for (let i = 0; i < side * side - 1; i++) total += Math.abs(a[(i + 1) * 4 + c] - a[i * 4 + c])
    return total
  }
  assert.ok(roughness(0) < roughness(2))
  let rejected: unknown
  try { finishNoise(1, 100) } catch (error) { rejected = error }
  assert.ok(rejected instanceof RangeError, 'sides must be powers of two')
  assert.equal(noiseSide('low'), 128)
  assert.equal(noiseSide('high'), 256)
}

console.log('fallbackFinish tests passed')
