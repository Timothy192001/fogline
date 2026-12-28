import { PhoneResolutionDriver, type BufferRenderer, type PixelUniform, type PhoneResolutionState } from '../phoneResolution.ts'

// Structural subset of BodycamAPI: no runtime dependency on three or the host.
interface PhoneResolutionHost {
  renderer: BufferRenderer
  scene: { getObjectByName(name: string): object | undefined }
  settings: { quality: string }
  register(hooks: {
    order: number
    onInit(): void
    onResize(width: number, height: number, pixelRatio: number): void
    onUpdate(): void
    dispose(): void
  }): void
}

// Sibling values sized in drawing-buffer pixels from the host's resize
// (cssHeight * ratio). Each is optional; a missing module is simply skipped.
const PIXEL_UNIFORMS = [
  // modules/lighting.ts: dust mote point size.
  { object: 'Suspended dust', uniform: 'screenHeight' },
]

function pixelUniforms(scene: PhoneResolutionHost['scene']): PixelUniform[] {
  const found: PixelUniform[] = []
  for (const { object, uniform } of PIXEL_UNIFORMS) {
    const material = (scene.getObjectByName(object) as { material?: { uniforms?: Record<string, unknown> } } | undefined)?.material
    const u = material?.uniforms?.[uniform] as PixelUniform | undefined
    if (u && typeof u.value === 'number') found.push(u)
  }
  return found
}

/**
 * Lowers the drawing buffer on phones that sustain slow frames, then recovers
 * when they're comfortably fast again. See ../phoneResolution.ts for the rules.
 *
 * Observers can follow the level (e.g. for a diagnostics overlay):
 *   window.addEventListener('bodycam:resolution', e => e.detail.scale)
 */
export function registerBodycamModule(api: PhoneResolutionHost): void {
  const listeners = new AbortController()
  const { signal } = listeners
  let coarse = false
  const driver = new PhoneResolutionDriver(api.renderer, {
    now: () => performance.now(),
    coarsePointer: () => coarse,
    quality: () => api.settings.quality,
    hidden: () => document.visibilityState === 'hidden',
    pixelUniforms: () => pixelUniforms(api.scene),
    onChange(state: PhoneResolutionState) {
      window.dispatchEvent(new CustomEvent('bodycam:resolution', { detail: state }))
    },
  })

  api.register({
    // After every other resize hook, so lighting's dust size is set before
    // it's rescaled to the reduced buffer.
    order: 900,
    onInit() {
      const pointer = matchMedia('(pointer: coarse)')
      coarse = pointer.matches
      pointer.addEventListener('change', e => { coarse = e.matches }, { signal })
      const reset = () => driver.reset()
      // Phones may report rotation before the resize lands, and suspended or
      // backgrounded tabs resume with a burst of slow frames.
      for (const type of ['visibilitychange', 'freeze', 'resume']) document.addEventListener(type, reset, { signal })
      for (const type of ['pagehide', 'pageshow', 'orientationchange']) window.addEventListener(type, reset, { signal })
      screen.orientation?.addEventListener('change', reset, { signal })
    },
    onResize: (width, height, ratio) => driver.resize(width, height, ratio),
    onUpdate: () => driver.frame(),
    dispose() {
      listeners.abort()
      driver.dispose()
    },
  })
}
