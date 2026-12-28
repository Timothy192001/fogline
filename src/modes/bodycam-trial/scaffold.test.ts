import assert from 'node:assert/strict'
import type { BodycamContext, BodycamExports } from './registry.ts'
import { registerModules } from './registry.ts'
import { modulePaths } from './lifecycle.ts'

// No renderer, global browser objects or runtime imports from three.
const ctx = { state: { time: 0 } } as BodycamContext
const events: string[] = []
const errors: string[] = []
const record = (name: string) => { events.push(name) }
const report = (path: string) => { errors.push(path) }
const fail = () => { throw new Error('broken plug-in') }
const files: Record<string, BodycamExports> = {
  './modules/postfx.ts': {
    registerBodycamModule(api) {
      assert.equal(api.state, ctx.state)
      api.register({
        order: 10,
        onInit: () => record('post'),
        onBeforeRender: () => record('before'),
        onRender: () => record('draw'),
        onAfterRender: () => record('after'),
        dispose: () => record('free post'),
      })
    },
  },
  './modules/weapon.ts': {
    registerBodycamModule: () => ({
      onInit: host => { assert.equal(host, ctx); record('weapon') },
      onUpdate: (dt, state) => { state.time += dt },
      onShot: () => record('shot'),
      onReload: () => record('reload'),
      onResize: (w, h, ratio) => record([w, h, ratio].join('/')),
      dispose: () => record('free weapon'),
    }),
  },
  './modules/helper.ts': {},
}
assert.deepEqual(modulePaths(files, '?mode=bodycam-trial&skip=weapon,helper&skip=bogus'), ['./modules/postfx.ts'])
assert.deepEqual(modulePaths(files, '?mode=bodycam-trial'), Object.keys(files).sort())
assert.deepEqual(modulePaths({}, ''), [])

const modules = registerModules(ctx, '', files, report)
modules.init()
modules.resize(640, 360, 1.5)
modules.shot()
modules.reload()
modules.update(0.016)
modules.render(() => record('fallback'))
modules.dispose()
modules.dispose()
assert.equal(ctx.state.time, 0.016)
assert.deepEqual(events, ['weapon', 'post', '640/360/1.5', 'shot', 'reload', 'before', 'draw', 'after', 'free post', 'free weapon'])
assert.deepEqual(errors, [])

events.length = 0
const partial = registerModules(ctx, '?mode=bodycam-trial&skip=postfx', {
  ...files,
  './modules/broken.ts': { registerBodycamModule(api) {
    api.register({ onInit: () => record('unreachable'), dispose: () => record('rollback') })
    fail()
  } },
  './modules/init.ts': { registerBodycamModule: () => ({ onInit: fail, dispose: fail }) },
  './modules/lamp.ts': { registerBodycamModule: () => ({ replaces: 'flashlight', onUpdate: fail }) },
  './modules/shader.ts': { registerBodycamModule: () => ({ onRender: fail }) },
}, report)
partial.init()
assert.equal(partial.replaces('flashlight'), true)
for (let i = 0; i < 2; i++) {
  partial.update(0.25)
  partial.render(() => record('fallback'))
}
assert.equal(partial.replaces('flashlight'), false)
partial.dispose()
assert.equal(ctx.state.time, 0.516)
assert.deepEqual(events, ['rollback', 'weapon', 'fallback', 'fallback', 'free weapon'])
assert.deepEqual(errors, ['broken', 'init', 'init', 'lamp', 'shader'].map(s => `./modules/${s}.ts`))
console.log('bodycam trial scaffold tests passed')
