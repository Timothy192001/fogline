// The module lifecycle for Bodycam Trench Warfare. Same contract as the Bodycam
// Trial's (src/modes/bodycam-trial/lifecycle.ts) so the trial's camera, lens and
// flashlight modules can be plugged in unchanged, but typed against the trench
// state and with its own export name, so a file meant for one mode can never be
// picked up by the other by accident. No three import: node tests this directly.
import type { TrenchContext, TrenchExports, TrenchModule, TrenchPart } from './registry.ts'

/** Module paths in run order. `&skip=postfx,camera` leaves passes out for
 * side-by-side checks; file stems only. */
export function modulePaths(files: Record<string, TrenchExports>, search: string): string[] {
  const skip = new Set(new URLSearchParams(search).getAll('skip').flatMap(s => s.split(',')).map(s => s.trim()))
  return Object.keys(files).sort().filter(path => !skip.has(stem(path)))
}

/** './modules/rifle.ts' → 'rifle'. */
export function stem(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return name.endsWith('.ts') ? name.slice(0, -3) : name
}

interface Entry {
  path: string
  hooks: TrenchModule
  order: number
  active: boolean
}

export type Registry = ReturnType<typeof createRegistry>

export function createRegistry(ctx: TrenchContext, files: Record<string, TrenchExports>, search: string,
  report = (path: string, error: unknown) => console.warn('Bodycam Trench Warfare disabled', path, error)) {
  const entries: Entry[] = []
  function stop(entry: Entry) {
    if (!entry.active) return
    entry.active = false
    try { entry.hooks.dispose?.() } catch (error) { report(entry.path, error) }
  }

  for (const path of modulePaths(files, search)) {
    const start = entries.length
    const register = (hooks: TrenchModule) => {
      const order = hooks.order ?? 0
      if (!Number.isFinite(order)) throw new TypeError('Expected a finite module order')
      entries.push({ path, hooks, order, active: true })
    }
    try {
      const hooks = files[path].registerTrenchModule?.({ ...ctx, register })
      if (hooks) register(hooks)
    } catch (error) {
      // A module that throws while registering takes back everything it registered.
      report(path, error)
      entries.splice(start).reverse().forEach(stop)
    }
  }
  // Stable: equal orders keep filename order.
  entries.sort((a, b) => a.order - b.order)

  function run(call: (module: TrenchModule) => void) {
    for (const entry of entries) {
      if (!entry.active) continue
      try { call(entry.hooks) } catch (error) {
        report(entry.path, error)
        stop(entry)
      }
    }
  }

  return {
    init: () => run(m => m.onInit?.(ctx)),
    resize: (w: number, h: number, ratio: number) => run(m => m.onResize?.(w, h, ratio)),
    shot: () => run(m => m.onShot?.(ctx.state)),
    reload: () => run(m => m.onReload?.(ctx.state)),
    update: (dt: number) => run(m => m.onUpdate?.(dt, ctx.state)),
    render(draw: () => void) {
      run(m => m.onBeforeRender?.(ctx.state))
      let drawn = false
      run(m => {
        if (!drawn && m.onRender) {
          m.onRender(ctx.state)
          drawn = true
        }
      })
      if (!drawn) draw()
      run(m => m.onAfterRender?.(ctx.state))
    },
    /** A healthy module has taken over this scaffold part. */
    replaces: (part: TrenchPart) => entries.some(e => e.active && e.hooks.replaces === part),
    /** File stems of the modules still running, in hook order. */
    active: () => entries.filter(e => e.active).map(e => stem(e.path)),
    dispose: () => entries.slice().reverse().forEach(stop),
  }
}
