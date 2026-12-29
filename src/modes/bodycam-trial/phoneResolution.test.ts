import assert from 'node:assert/strict'
import {
  FrameWindow, PHONE_RESOLUTION, PhoneResolutionDriver, ResolutionGovernor, bufferSize, phoneEligible,
  type PhoneResolutionState, type ResolutionStep,
} from './phoneResolution.ts'

const config = PHONE_RESOLUTION

/** Feed `seconds` of frames at a constant interval; collect every step. */
function run(governor: ResolutionGovernor, frameMs: number, seconds: number): ResolutionStep[] {
  const steps: ResolutionStep[] = []
  for (let t = 0; t < seconds * 1000; t += frameMs) {
    const step = governor.sample(frameMs)
    if (step) steps.push(step)
  }
  return steps
}

/** Frames until the first step, or -1. */
function framesUntilStep(governor: ResolutionGovernor, frameMs: number, limit = 5000): number {
  for (let i = 1; i <= limit; i++) if (governor.sample(frameMs)) return i
  return -1
}

// ---------- Window bookkeeping ----------
{
  const w = new FrameWindow(100, 100, 4)
  assert.equal(w.full, false)
  for (let i = 0; i < 9; i++) w.push(10)
  assert.equal(w.full, false)
  w.push(10)
  assert.equal(w.full, true)
  assert.equal(w.mean, 10)
  // Slides: always covers at least the span, never one sample more than needed.
  for (let i = 0; i < 50; i++) w.push(i % 2 ? 30 : 10)
  assert.ok(w.covered >= 100 && w.covered - 30 < 100, String(w.covered))
  assert.ok(w.mean >= 20 && w.mean <= 22, String(w.mean))
  w.clear()
  assert.equal(w.full, false)
  assert.equal(w.count, 0)
  // Ring wraps many times without drift.
  for (let i = 0; i < 100000; i++) w.push(4 + (i % 7))
  assert.ok(Math.abs(w.covered - [...Array(w.count)].reduce((s: number, _, k) => s + 4 + ((99999 - k) % 7), 0)) < 1e-6)
}

// ---------- Desktop / preset bypass ----------
assert.equal(phoneEligible(false, 'auto'), false)
assert.equal(phoneEligible(false, 'low'), false)
assert.equal(phoneEligible(true, 'medium'), false)
assert.equal(phoneEligible(true, 'high'), false)
assert.equal(phoneEligible(true, 'auto'), true)
assert.equal(phoneEligible(true, 'low'), true)

// ---------- Sustained load: first step after two seconds over 36 ms ----------
{
  const g = new ResolutionGovernor()
  const frames = framesUntilStep(g, 50)
  // Settling frames, then a full two seconds of 50 ms frames.
  assert.equal(frames, config.settleFrames + 2000 / 50)
  assert.equal(g.level, 1)
  assert.equal(g.scale, 0.85)
  // Each step needs its own full window at the new size.
  assert.equal(framesUntilStep(g, 50), config.settleFrames + 40)
  assert.equal(g.level, 2)
  assert.equal(g.scale, 0.75)
  // 75% is the floor.
  assert.deepEqual(run(g, 80, 30), [])
  assert.equal(g.level, 2)
}
{
  // Just under the threshold never steps; just over steps once the window fills.
  const under = new ResolutionGovernor()
  assert.deepEqual(run(under, 35.5, 30), [])
  const over = new ResolutionGovernor()
  const steps = run(over, 36.5, 2.2)
  assert.equal(steps.length, 1)
  assert.equal(steps[0].reason, 'slow')
  assert.ok(steps[0].averageMs > 36)
  // A vsync-halved 30 fps phone is acceptable and keeps its full resolution.
  assert.deepEqual(run(new ResolutionGovernor(), 1000 / 30, 60), [])
}
{
  // The window is time based: a 120 Hz phone collapsing to 25 fps takes as long.
  const g = new ResolutionGovernor()
  run(g, 1000 / 120, 3)
  const frames = framesUntilStep(g, 40)
  assert.ok(frames > 2000 / 40 - 2 && frames <= 2000 / 40 + 1, String(frames))
}

// ---------- Isolated stalls ----------
{
  // A healthy phone with a long hitch every second (GC, shader compile, decode).
  const g = new ResolutionGovernor()
  for (let s = 0; s < 30; s++) {
    for (let i = 0; i < 55; i++) assert.equal(g.sample(16.7), null)
    assert.equal(g.sample(600), null)
  }
  assert.equal(g.level, 0)
}
{
  // Near the threshold, a long stall every few seconds doesn't tip it.
  const g = new ResolutionGovernor()
  for (let s = 0; s < 20; s++) {
    for (let i = 0; i < 90; i++) assert.equal(g.sample(33.3), null)
    assert.equal(g.sample(400), null)
  }
  assert.equal(g.level, 0)
}
{
  // But hitching that eats a third of the time is a slow device (~19 fps real).
  const g = new ResolutionGovernor()
  const steps: ResolutionStep[] = []
  for (let s = 0; s < 6; s++) {
    for (let i = 0; i < 18; i++) { const step = g.sample(33.3); if (step) steps.push(step) }
    const step = g.sample(400)
    if (step) steps.push(step)
  }
  assert.ok(steps.length >= 1 && steps[0].reason === 'slow')
}
{
  // Two seconds are two seconds of wall clock, even at 5 fps.
  const g = new ResolutionGovernor()
  assert.equal(framesUntilStep(g, 200), config.settleFrames + 2000 / 200)
}
{
  // Anything over a second is a suspension, however often, and resets sampling.
  const g = new ResolutionGovernor()
  for (let i = 0; i < 30; i++) assert.equal(g.sample(1000 + i * 1000), null)
  assert.equal(g.level, 0)
  // Slow frames that straddle a suspension don't add up across it.
  run(g, 50, 1.5)
  g.sample(5000)
  assert.equal(framesUntilStep(g, 50), config.settleFrames + 40)
}
{
  // Bad input is ignored.
  const g = new ResolutionGovernor()
  for (const bad of [0, -16, NaN, Infinity]) assert.equal(g.sample(bad), null)
  assert.equal(g.averageMs, 0)
}

// ---------- Recovery ----------
{
  const g = new ResolutionGovernor()
  run(g, 50, 2.2)
  run(g, 50, 2.2)
  assert.equal(g.level, 2)
  // In between the thresholds: hold.
  assert.deepEqual(run(g, 31, 30), [])
  assert.equal(g.level, 2)
  // Five seconds under 28 ms recover exactly one step...
  g.reset()
  const frames = framesUntilStep(g, 20)
  assert.equal(frames, config.settleFrames + 5000 / 20)
  assert.equal(g.level, 1)
  // ...and the next step needs another five seconds of its own.
  assert.equal(framesUntilStep(g, 20), config.settleFrames + 5000 / 20)
  assert.equal(g.level, 0)
  assert.equal(g.scale, 1)
  // Never above the host ratio.
  assert.deepEqual(run(g, 8, 30), [])
}
{
  // A slow patch inside the recovery window delays the recovery.
  const g = new ResolutionGovernor()
  run(g, 50, 2.2)
  run(g, 20, 1)
  run(g, 35, 4)
  assert.equal(g.level, 1)
  const frames = framesUntilStep(g, 20)
  assert.ok(frames > 80, String(frames))
  assert.equal(g.level, 0)
}
{
  // Levels that straddle the thresholds back off instead of pumping.
  const g = new ResolutionGovernor()
  const changes: number[] = []
  let t = 0
  // Fill-bound: frame time proportional to the pixel count.
  for (; t < 120000;) {
    const ms = 38 * g.scale * g.scale / (0.85 * 0.85) * 0.7
    t += ms
    if (g.sample(ms)) changes.push(t)
  }
  assert.ok(g.recoverWindowMs > config.recoverWindowMs)
  assert.ok(g.recoverWindowMs <= config.maxRecoverWindowMs)
  // Without backoff a 7 s cycle would mean ~34 changes in two minutes.
  assert.ok(changes.length < 20, String(changes.length))
  // Once a recovery holds for the flap window, the hold relaxes to five seconds.
  run(g, 20, 60)
  assert.equal(g.level, 0)
  assert.equal(g.recoverWindowMs, config.recoverWindowMs)
  run(g, 50, 2.2)
  assert.equal(g.level, 1)
  g.reset()
  assert.equal(framesUntilStep(g, 20), config.settleFrames + 5000 / 20)
}

// ---------- Driver: renderer, resize, rotation, suspension, bypass ----------
class FakeRenderer {
  calls: [number, number, number][] = []
  setDrawingBufferSize(width: number, height: number, ratio: number) { this.calls.push([width, height, ratio]) }
  get last() { return this.calls.at(-1) }
}

function rig(options: { coarse?: boolean; quality?: string } = {}) {
  const renderer = new FakeRenderer()
  const env = {
    t: 0, coarse: options.coarse ?? true, quality: options.quality ?? 'auto', hidden: false,
    dust: { value: 0 }, events: [] as PhoneResolutionState[],
  }
  const driver = new PhoneResolutionDriver(renderer, {
    now: () => env.t,
    coarsePointer: () => env.coarse,
    quality: () => env.quality,
    hidden: () => env.hidden,
    pixelUniforms: () => [env.dust],
    onChange: state => env.events.push(state),
  })
  /** The host's resize, as index.ts does it: buffer first, then modules. */
  const hostResize = (w: number, h: number, ratio: number) => {
    renderer.setDrawingBufferSize(w, h, ratio)
    env.dust.value = h * ratio // what lighting's onResize sets
    driver.resize(w, h, ratio)
  }
  const frames = (ms: number, seconds: number) => {
    for (let t = 0; t < seconds * 1000; t += ms) {
      env.t += ms
      driver.frame()
    }
  }
  return { renderer, env, driver, hostResize, frames }
}

{
  // Landscape phone pass (reference c_048–c_053): 844x390 CSS, DPR 3, auto -> host ratio 1.5.
  const { renderer, env, driver, hostResize, frames } = rig()
  driver.frame()
  hostResize(844, 390, 1.5)
  frames(16.7, 10)
  assert.equal(renderer.calls.length, 1)
  frames(55, 2.5)
  assert.equal(driver.scale, 0.85)
  const [w, h, ratio] = renderer.last!
  // Only the buffer: CSS size (and so camera aspect and touch maths) unchanged.
  assert.equal(w, 844)
  assert.equal(h, 390)
  assert.ok(Math.abs(ratio - 1.5 * 0.85) < 1e-12)
  const full = bufferSize(844, 390, 1.5), reduced = bufferSize(844, 390, ratio)
  const saved = 1 - (reduced.width * reduced.height) / (full.width * full.height)
  assert.ok(saved >= 0.25, `only ${(saved * 100).toFixed(1)}% fewer pixels`)
  // No stretch: the buffer keeps the frame's aspect to within a pixel.
  assert.ok(Math.abs(reduced.width / reduced.height - 844 / 390) * reduced.height < 1)
  // Buffer-pixel uniforms follow the buffer.
  assert.ok(Math.abs(env.dust.value - 390 * ratio) < 1e-9)
  assert.equal(env.events.at(-1)!.reason, 'slow')
  assert.equal(env.events.at(-1)!.width, reduced.width)

  // Rotation: the host resizes at full ratio; the level is kept and re-fitted.
  hostResize(390, 844, 1.5)
  assert.deepEqual(renderer.calls.at(-2), [390, 844, 1.5])
  assert.equal(renderer.last![0], 390)
  assert.equal(renderer.last![1], 844)
  assert.ok(Math.abs(renderer.last![2] - 1.275) < 1e-12)
  assert.ok(Math.abs(env.dust.value - 844 * 1.275) < 1e-9)
  assert.equal(env.events.at(-1)!.reason, 'resized')
  // Sampling restarted at the rotation: 1.5 s of slow frames isn't enough.
  const before = renderer.calls.length
  frames(55, 1.5)
  assert.equal(renderer.calls.length, before)
  frames(55, 1)
  assert.equal(driver.scale, 0.75)

  // Disposal puts the host's own ratio back.
  driver.dispose()
  assert.deepEqual(renderer.last, [390, 844, 1.5])
  assert.ok(Math.abs(env.dust.value - 844 * 1.5) < 1e-9)
  driver.dispose()
  assert.deepEqual(renderer.last, [390, 844, 1.5])
}
{
  // Every landscape phone class sheds at least a quarter of its pixels at the first step.
  for (const [w, h, dpr] of [[844, 390, 3], [915, 412, 2.625], [740, 360, 4], [667, 375, 2], [1024, 480, 1.5]]) {
    for (const quality of ['auto', 'low']) {
      const ratio = Math.min(dpr, quality === 'low' ? 1 : 1.5)
      const full = bufferSize(w, h, ratio), reduced = bufferSize(w, h, ratio * config.scales[1])
      assert.ok(reduced.width * reduced.height <= 0.75 * full.width * full.height, `${w}x${h}@${ratio}`)
    }
  }
}
{
  // Isolated stalls through the driver's own clock.
  const { renderer, hostResize, frames } = rig()
  hostResize(844, 390, 1.5)
  for (let i = 0; i < 20; i++) {
    frames(16.7, 1)
    frames(450, 0.45)
  }
  assert.equal(renderer.calls.length, 1)
}
{
  // Recovery through the driver, back to the exact host ratio.
  const { renderer, driver, hostResize, frames } = rig()
  hostResize(844, 390, 1.5)
  frames(60, 2.5)
  frames(60, 2.5)
  assert.equal(driver.scale, 0.75)
  frames(20, 5.2)
  assert.equal(driver.scale, 0.85)
  frames(20, 5.2)
  assert.equal(driver.scale, 1)
  assert.deepEqual(renderer.last, [844, 390, 1.5])
}
{
  // Tab suspension: hidden frames aren't sampled and the slow run starts over.
  const { driver, env, hostResize, frames } = rig()
  hostResize(844, 390, 1.5)
  frames(50, 1.5)
  env.hidden = true
  frames(50, 3)
  env.hidden = false
  frames(50, 1.5)
  assert.equal(driver.scale, 1)
  frames(50, 1)
  assert.equal(driver.scale, 0.85)
  // An explicit reset (visibilitychange, orientationchange) does the same.
  frames(50, 1.5)
  driver.reset()
  frames(50, 1.5)
  assert.equal(driver.scale, 0.85)
  // So does one huge gap between frames, e.g. an app switch with no event.
  driver.reset()
  frames(50, 1.5)
  env.t += 30000
  frames(50, 1.5)
  assert.equal(driver.scale, 0.85)
}
{
  // Desktop bypass: never touches the renderer, however slow.
  const { renderer, driver, hostResize, frames, env } = rig({ coarse: false })
  hostResize(1206, 560, 1)
  frames(80, 20)
  assert.equal(renderer.calls.length, 1)
  assert.equal(driver.active, false)
  assert.equal(env.events.length, 0)
  driver.dispose()
  assert.equal(renderer.calls.length, 1)
}
{
  // Phones on Medium/High keep exactly what they picked.
  for (const quality of ['medium', 'high']) {
    const { renderer, hostResize, frames } = rig({ quality })
    hostResize(844, 390, 1.5)
    frames(80, 10)
    assert.equal(renderer.calls.length, 1)
  }
}
{
  // Leaving auto mid-run, or a pointer change (keyboard dock), restores at once.
  const { renderer, driver, env, hostResize, frames } = rig()
  hostResize(844, 390, 1.5)
  frames(60, 2.5)
  assert.equal(driver.scale, 0.85)
  env.quality = 'high'
  frames(60, 1)
  assert.deepEqual(renderer.last, [844, 390, 1.5])
  assert.equal(env.events.at(-1)!.reason, 'restored')
  const calls = renderer.calls.length
  frames(60, 10)
  assert.equal(renderer.calls.length, calls)
  env.quality = 'low'
  frames(60, 2.5)
  assert.equal(driver.scale, 0.85)
  env.coarse = false
  frames(60, 1)
  assert.equal(driver.scale, 1)
  assert.deepEqual(renderer.last, [844, 390, 1.5])
}
{
  // Before the host's first resize there's nothing to scale and nothing to restore.
  const { renderer, driver, frames } = rig()
  frames(60, 5)
  assert.equal(renderer.calls.length, 0)
  driver.dispose()
  assert.equal(renderer.calls.length, 0)
}

console.log('phoneResolution: ok')
