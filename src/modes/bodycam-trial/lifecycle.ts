import type { BodycamContext, BodycamExports, BodycamModule, BodycamShot } from './registry.ts'

/** For comparing independent passes, e.g. &skip=postfx,camera. File stems only. */
export function modulePaths(files: Record<string, BodycamExports>, search: string): string[] {
  const skip = new Set(new URLSearchParams(search).getAll('skip').flatMap(s => s.split(',')))
  return Object.keys(files).sort().filter(path => !skip.has(path.slice('./modules/'.length, -3)))
}

interface Entry {
  path: string
  hooks: BodycamModule
  order: number
  active: boolean
}

export function createRegistry(ctx: BodycamContext, files: Record<string, BodycamExports>, search: string,
  report = (path: string, error: unknown) => console.warn('Bodycam Trial disabled', path, error)) {
  const entries: Entry[] = []
  function stop(entry: Entry) {
    if (!entry.active) return
    entry.active = false
    try { entry.hooks.dispose?.() } catch (error) { report(entry.path, error) }
  }

  for (const path of modulePaths(files, search)) {
    const start = entries.length
    const register = (hooks: BodycamModule) => {
      const order = hooks.order ?? 0
      if (!Number.isFinite(order)) throw new TypeError('Expected a finite module order')
      entries.push({ path, hooks, order, active: true })
    }
    try {
      const hooks = files[path].registerBodycamModule?.({ ...ctx, register })
      if (hooks) register(hooks)
    } catch (error) {
      report(path, error)
      entries.splice(start).reverse().forEach(stop)
    }
  }
  entries.sort((a, b) => a.order - b.order)

  function run(call: (module: BodycamModule) => void) {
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
    shot() {
      const shot: BodycamShot = {}
      run(m => m.onShot?.(ctx.state, shot))
    },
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
    replaces: (part: 'corridor' | 'flashlight') => entries.some(e => e.active && e.hooks.replaces === part),
    dispose: () => entries.slice().reverse().forEach(stop),
  }
}
