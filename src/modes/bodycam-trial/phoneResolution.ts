// Adaptive drawing-buffer resolution for phones. Pure logic: no three, no DOM.
//
// The trial is fill-bound on phones: every pixel pays for the volumetric beam,
// soft shadows, a half-float scene target, bloom, the grade and the chest lens.
// When a phone can't keep up, drop the *drawing buffer* a step and let the
// browser stretch it to the unchanged CSS box. Camera aspect, CSS size and touch
// coordinates never change, so aim, HUD and input stay exactly where they were.
//
// All times are milliseconds of wall-clock frame interval (rAF to rAF).

export const PHONE_RESOLUTION = {
  /** Step down after a full window averaging slower than this (~28 fps). */
  slowFrameMs: 36,
  slowWindowMs: 2000,
  /** Step back up one level after a full window averaging faster than this. */
  fastFrameMs: 28,
  recoverWindowMs: 5000,
  /** Fractions of the host's pixel ratio. 85% sheds ~28% of the pixels. */
  scales: [1, 0.85, 0.75] as readonly number[],
  /** One garbage collection, shader compile or texture upload counts at most
   * this much towards an average (it still uses up its real share of the
   * window). A run of slow frames still adds up. */
  stallMs: 100,
  /** A gap this long means the tab was suspended, the app was backgrounded or a
   * debugger paused. Nothing about it describes the GPU: start sampling over. */
  suspendMs: 1000,
  /** Faster frames count as this. Bounds the sample ring at 250 Hz. */
  minFrameMs: 4,
  /** Frames ignored after a reset or buffer change. Render targets reallocate
   * and the lens re-creates its copy texture on the first frame at a new size. */
  settleFrames: 3,
  /** A step down this soon after a recovery means the two levels straddle the
   * thresholds. Each such bounce doubles the recovery window, up to the cap,
   * so the picture doesn't pump between sizes every few seconds. */
  flapWindowMs: 10000,
  maxRecoverWindowMs: 20000,
}

export type PhoneResolutionConfig = typeof PHONE_RESOLUTION

/** Desktop and the Medium/High presets render exactly as the host chose. Only
 * touch-first devices in the automatic or Low preset adapt. */
export function phoneEligible(coarsePointer: boolean, quality: string): boolean {
  return coarsePointer && (quality === 'auto' || quality === 'low')
}

/** The canvas three allocates for setDrawingBufferSize(width, height, ratio). */
export function bufferSize(width: number, height: number, ratio: number) {
  return { width: Math.floor(width * ratio), height: Math.floor(height * ratio) }
}

/** Sliding window over the most recent frames covering at least `span` ms of
 * wall-clock time: dropping the oldest frame would leave less than `span`.
 * Each frame also carries the value it contributes to the average, so a long
 * stall fills its share of the window but only counts as one capped frame. */
export class FrameWindow {
  private readonly times: Float64Array
  private readonly values: Float64Array
  private head = 0
  private length = 0
  private elapsed = 0
  private total = 0
  span: number

  constructor(span: number, maxSpan: number, minSample: number) {
    this.span = span
    // Enough slots to cover the largest span with the shortest samples.
    const capacity = Math.ceil(Math.max(span, maxSpan) / minSample) + 2
    this.times = new Float64Array(capacity)
    this.values = new Float64Array(capacity)
  }

  get count(): number { return this.length }
  /** Wall-clock milliseconds the window spans. */
  get covered(): number { return this.elapsed }
  get full(): boolean { return this.length > 0 && this.elapsed >= this.span }
  get mean(): number { return this.length ? this.total / this.length : 0 }

  /** `ms` of elapsed time that counts as `value` in the average (default `ms`). */
  push(ms: number, value = ms): void {
    const capacity = this.times.length
    if (this.length === capacity) this.evict()
    const slot = (this.head + this.length) % capacity
    this.times[slot] = ms
    this.values[slot] = value
    this.length++
    this.elapsed += ms
    this.total += value
    while (this.length > 1 && this.elapsed - this.times[this.head] >= this.span) this.evict()
  }

  clear(): void {
    this.head = this.length = this.elapsed = this.total = 0
  }

  private evict(): void {
    this.elapsed -= this.times[this.head]
    this.total -= this.values[this.head]
    this.head = (this.head + 1) % this.times.length
    this.length--
    // Re-anchor accumulated rounding once the window empties.
    if (!this.length) this.elapsed = this.total = 0
  }
}

export interface ResolutionStep {
  level: number
  scale: number
  reason: 'slow' | 'recovered'
  /** Average frame interval of the window that made the decision. */
  averageMs: number
}

/** Decides the resolution level from a stream of frame intervals. */
export class ResolutionGovernor {
  readonly config: PhoneResolutionConfig
  private readonly slow: FrameWindow
  private readonly recover: FrameWindow
  private current = 0
  private settle: number
  /** Time actually spent rendering, suspensions excluded. */
  private clock = 0
  private recoveredAt = -Infinity
  private relaxPending = false

  constructor(config: PhoneResolutionConfig = PHONE_RESOLUTION) {
    this.config = config
    const max = Math.max(config.recoverWindowMs, config.maxRecoverWindowMs)
    this.slow = new FrameWindow(config.slowWindowMs, config.slowWindowMs, config.minFrameMs)
    this.recover = new FrameWindow(config.recoverWindowMs, max, config.minFrameMs)
    this.settle = config.settleFrames
  }

  get level(): number { return this.current }
  get scale(): number { return this.config.scales[this.current] }
  /** Current hold before stepping back up, including any anti-bounce backoff. */
  get recoverWindowMs(): number { return this.recover.span }
  /** Average over the last slow window, for diagnostics. */
  get averageMs(): number { return this.slow.mean }

  /** Forget the samples but keep the level. For rotation, resize, tab
   * suspension and after every buffer change. */
  reset(): void {
    this.slow.clear()
    this.recover.clear()
    this.settle = this.config.settleFrames
  }

  /** Back to the host's resolution, e.g. when the device stops qualifying. */
  restore(): void {
    this.current = 0
    this.recover.span = this.config.recoverWindowMs
    this.recoveredAt = -Infinity
    this.relaxPending = false
    this.reset()
  }

  /** Feed one frame interval. Returns the new level when it changes. */
  sample(intervalMs: number): ResolutionStep | null {
    const c = this.config
    if (!(intervalMs > 0) || !Number.isFinite(intervalMs)) return null
    if (intervalMs >= c.suspendMs) {
      this.reset()
      return null
    }
    this.clock += intervalMs
    if (this.relaxPending && this.clock - this.recoveredAt >= c.flapWindowMs) {
      // The last recovery held: forgive earlier bounces.
      this.recover.span = c.recoverWindowMs
      this.relaxPending = false
    }
    if (this.settle > 0) {
      this.settle--
      return null
    }
    // Windows span real time (2 s means 2 s); the average sees stalls capped.
    const ms = Math.max(c.minFrameMs, intervalMs)
    const value = Math.min(c.stallMs, ms)
    this.slow.push(ms, value)
    this.recover.push(ms, value)

    const last = c.scales.length - 1
    if (this.current < last && this.slow.full && this.slow.mean > c.slowFrameMs) {
      const averageMs = this.slow.mean
      if (this.clock - this.recoveredAt < c.flapWindowMs) {
        this.recover.span = Math.min(c.maxRecoverWindowMs, this.recover.span * 2)
        this.relaxPending = false
      }
      return this.step(this.current + 1, 'slow', averageMs)
    }
    if (this.current > 0 && this.recover.full && this.recover.mean < c.fastFrameMs) {
      const averageMs = this.recover.mean
      this.recoveredAt = this.clock
      this.relaxPending = true
      return this.step(this.current - 1, 'recovered', averageMs)
    }
    return null
  }

  private step(level: number, reason: ResolutionStep['reason'], averageMs: number): ResolutionStep {
    this.current = level
    this.reset()
    return { level, scale: this.scale, reason, averageMs }
  }
}

/** The part of THREE.WebGLRenderer this needs. Only the drawing buffer moves:
 * three sets canvas.width/height and the viewport, never canvas.style. */
export interface BufferRenderer {
  setDrawingBufferSize(width: number, height: number, pixelRatio: number): void
}

/** A shader value measured in drawing-buffer pixels, which its owner computes
 * from the host's resize. Rescaled with the buffer so sizes hold on screen. */
export interface PixelUniform {
  value: number
}

export interface PhoneResolutionEnv {
  /** Monotonic milliseconds, e.g. performance.now(). */
  now(): number
  coarsePointer(): boolean
  quality(): string
  /** True while the page is hidden; frames are neither sampled nor timed. */
  hidden(): boolean
  /** Buffer-pixel uniforms owned by sibling modules, looked up when applied.
   * `cssHeight * ratio` is the value they derive at resize. */
  pixelUniforms?(): PixelUniform[]
  onChange?(state: PhoneResolutionState): void
}

export interface PhoneResolutionState {
  level: number
  scale: number
  /** Effective ratio the buffer is drawn at. */
  pixelRatio: number
  width: number
  height: number
  reason: ResolutionStep['reason'] | 'resized' | 'restored'
  averageMs: number
}

/** Ties the governor to a renderer. The host owns CSS size and the base ratio;
 * this only ever re-issues the host's latest resize at a fraction of its ratio. */
export class PhoneResolutionDriver {
  readonly governor: ResolutionGovernor
  private readonly renderer: BufferRenderer
  private readonly env: PhoneResolutionEnv
  private host: { width: number; height: number; ratio: number } | null = null
  /** Scale currently on the renderer relative to the host ratio. */
  private applied = 1
  private last: number | null = null
  private eligible = false

  constructor(renderer: BufferRenderer, env: PhoneResolutionEnv, config: PhoneResolutionConfig = PHONE_RESOLUTION) {
    this.renderer = renderer
    this.env = env
    this.governor = new ResolutionGovernor(config)
  }

  get scale(): number { return this.applied }
  get active(): boolean { return this.eligible }

  /** After the host's resize: it has already drawn the buffer at full ratio. */
  resize(width: number, height: number, ratio: number): void {
    if (!(width > 0 && height > 0 && ratio > 0)) return
    this.host = { width, height, ratio }
    this.applied = 1
    this.reset()
    // Same device, same scene: keep the reduction across a rotation, just
    // re-fit it to the new dimensions. Sampling starts over.
    if (this.eligible && this.governor.level > 0) this.apply('resized', 0)
  }

  /** Rotation, tab suspension, page show: forget timing, keep the level. */
  reset(): void {
    this.last = null
    this.governor.reset()
  }

  /** Once per frame. */
  frame(): void {
    const eligible = phoneEligible(this.env.coarsePointer(), this.env.quality())
    if (eligible !== this.eligible) {
      this.eligible = eligible
      this.last = null
      if (!eligible) this.restore()
      else this.governor.reset()
    }
    if (!eligible) return
    if (this.env.hidden()) {
      this.reset()
      return
    }
    const now = this.env.now()
    const interval = this.last === null ? 0 : now - this.last
    this.last = now
    if (!interval) return
    const step = this.governor.sample(interval)
    if (step) this.apply(step.reason, step.averageMs)
  }

  /** Put the host's ratio back. Safe to call repeatedly and before any resize. */
  restore(): void {
    const changed = this.applied !== 1
    this.governor.restore()
    this.last = null
    if (changed) this.apply('restored', 0)
  }

  dispose(): void {
    this.restore()
    this.eligible = false
  }

  private apply(reason: PhoneResolutionState['reason'], averageMs: number): void {
    const host = this.host
    if (!host) return
    const scale = this.governor.scale
    const pixelRatio = host.ratio * scale
    this.renderer.setDrawingBufferSize(host.width, host.height, pixelRatio)
    this.applied = scale
    for (const uniform of this.env.pixelUniforms?.() ?? []) uniform.value = host.height * pixelRatio
    const size = bufferSize(host.width, host.height, pixelRatio)
    this.env.onChange?.({ level: this.governor.level, scale, pixelRatio, ...size, reason, averageMs })
  }
}
