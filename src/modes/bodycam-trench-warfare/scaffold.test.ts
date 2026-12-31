// Registry lifecycle and the mode's wiring into Fogline. No three, no page:
// fake modules for the registry, and the source text for the wiring.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import type { TrenchContext, TrenchExports } from './registry.ts'
import { registerModules } from './registry.ts'
import { modulePaths, stem } from './lifecycle.ts'

const at = (path: string) => new URL(path, import.meta.url).pathname
const read = (path: string) => readFileSync(at(path), 'utf8')

// ---------------------------------------------------------------- registry

const ctx = { state: { time: 0 } } as TrenchContext
const events: string[] = []
const errors: string[] = []
const record = (name: string) => { events.push(name) }
const report = (path: string) => { errors.push(path) }
const fail = () => { throw new Error('broken module') }
const files: Record<string, TrenchExports> = {
  './modules/postfx.ts': {
    registerTrenchModule(api) {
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
  './modules/rifle.ts': {
    registerTrenchModule: () => ({
      onInit: host => { assert.equal(host, ctx); record('rifle') },
      onUpdate: (dt, state) => { state.time += dt },
      onShot: () => record('shot'),
      onReload: () => record('reload'),
      onResize: (w, h, ratio) => record([w, h, ratio].join('/')),
      dispose: () => record('free rifle'),
    }),
  },
  './modules/camera.ts': {
    registerTrenchModule: api => api.register({ order: -100, onInit: () => record('camera'), dispose: () => record('free camera') }),
  },
  './modules/helper.ts': {},
  // A Bodycam Trial module dropped in here by mistake is not picked up.
  './modules/stray.ts': { registerBodycamModule: fail } as TrenchExports,
}

assert.equal(stem('./modules/rifle.ts'), 'rifle')
assert.deepEqual(modulePaths(files, '?mode=bodycam-trench-warfare&skip=rifle,helper&skip=bogus'),
  ['./modules/camera.ts', './modules/postfx.ts', './modules/stray.ts'])
assert.deepEqual(modulePaths(files, '?mode=bodycam-trench-warfare'), Object.keys(files).sort())
assert.deepEqual(modulePaths(files, '?skip= postfx , camera'), ['./modules/helper.ts', './modules/rifle.ts', './modules/stray.ts'])
assert.deepEqual(modulePaths({}, ''), [])

const modules = registerModules(ctx, '', files, report)
assert.deepEqual(modules.active(), ['camera', 'rifle', 'postfx'])
modules.init()
modules.resize(640, 360, 1.5)
modules.shot()
modules.reload()
modules.update(0.016)
modules.render(() => record('fallback'))
modules.dispose()
modules.dispose()
assert.equal(ctx.state.time, 0.016)
assert.deepEqual(events, ['camera', 'rifle', 'post', '640/360/1.5', 'shot', 'reload', 'before', 'draw', 'after',
  'free post', 'free rifle', 'free camera'])
assert.deepEqual(errors, [])
assert.deepEqual(modules.active(), [])

// Failing modules are reported, rolled back and dropped; the rest carry on and
// the scaffold draws when no renderer survives.
events.length = 0
const partial = registerModules(ctx, '?mode=bodycam-trench-warfare&skip=postfx', {
  ...files,
  './modules/broken.ts': { registerTrenchModule(api) {
    api.register({ onInit: () => record('unreachable'), dispose: () => record('rollback') })
    fail()
  } },
  './modules/init.ts': { registerTrenchModule: () => ({ onInit: fail, dispose: fail }) },
  './modules/lamp.ts': { registerTrenchModule: () => ({ replaces: 'flashlight', onUpdate: fail }) },
  './modules/trench.ts': { registerTrenchModule: () => ({ replaces: 'trench', order: -200 }) },
  './modules/shader.ts': { registerTrenchModule: () => ({ onRender: fail }) },
  './modules/nan.ts': { registerTrenchModule: () => ({ order: Number.NaN }) },
}, report)
partial.init()
assert.equal(partial.replaces('flashlight'), true)
assert.equal(partial.replaces('trench'), true)
for (let i = 0; i < 2; i++) {
  partial.update(0.25)
  partial.render(() => record('fallback'))
}
assert.equal(partial.replaces('flashlight'), false)
assert.equal(partial.replaces('trench'), true)
partial.dispose()
assert.equal(ctx.state.time, 0.516)
assert.deepEqual(events, ['rollback', 'camera', 'rifle', 'fallback', 'fallback', 'free rifle', 'free camera'])
assert.deepEqual(errors, ['broken', 'nan', 'init', 'init', 'lamp', 'shader'].map(s => `./modules/${s}.ts`))

// ---------------------------------------------------------------- the modules on disk

const MODULES = ['audio.ts', 'barrage.ts', 'camera.ts', 'field.ts', 'flashlight.ts', 'hud.ts', 'infantry.ts', 'mission.ts',
  'postfx.ts', 'rifle.ts', 'trench.ts', 'troops.ts', 'wearer.ts']
for (const file of MODULES) {
  assert.ok(existsSync(at(`./modules/${file}`)), `modules/${file} is missing`)
  assert.match(read(`./modules/${file}`), /export function registerTrenchModule\(/, `${file} must export registerTrenchModule`)
}
// The first playable slice: the trial's lens, grade and lamp are reused, not copied.
assert.match(read('./modules/camera.ts'), /from '\.\.\/\.\.\/bodycam-trial\/modules\/camera\.ts'/)
assert.match(read('./modules/postfx.ts'), /from '\.\.\/\.\.\/bodycam-trial\/modules\/postfx\.ts'/)
assert.match(read('./modules/flashlight.ts'), /from '\.\.\/\.\.\/bodycam-trial\/modules\/lighting\.ts'/)
const rifleText = read('./modules/rifle.ts')
assert.match(rifleText, /buildGun\('rifle'\)/, 'the period rifle comes from the trench game')
assert.match(rifleText, /game\/trenchArsenal\//, 'its handling comes from the trench arsenal')
assert.match(rifleText, /shared\/arsenal\//, 'its effects come from the shared arsenal')

// The mission reuses the trench game's soldiers, barrage and kit, and the trial's captions.
assert.match(read('./modules/troops.ts'), /from '\.\.\/\.\.\/\.\.\/engine\/ragdoll\.ts'/)
assert.match(read('./modules/troops.ts'), /from '\.\.\/\.\.\/\.\.\/game\/gear\.ts'/)
assert.match(read('./modules/barrage.ts'), /from '\.\.\/\.\.\/\.\.\/game\/barrage\.ts'/)
assert.match(read('./modules/hud.ts'), /from '\.\.\/\.\.\/bodycam-trial\/modules\/hud\.ts'/)
// No buttons or panels of its own: the only page elements the mission adds are
// the end-of-recording card and shades over the picture.
for (const file of ['mission.ts', 'wearer.ts', 'troops.ts', 'field.ts', 'barrage.ts']) {
  assert.ok(!/createElement\('button'\)/.test(read(`./modules/${file}`)), `${file} adds no buttons`)
}

// ---------------------------------------------------------------- wiring

const main = read('../../main.ts')
assert.match(main, /mode === 'bodycam-trench-warfare'/, 'main.ts routes ?mode=bodycam-trench-warfare')
assert.match(main, /import\('\.\/modes\/bodycam-trench-warfare\/index\.ts'\)\.then\(\(m\) => m\.enterBodycamTrenchWarfare\(/,
  'main.ts loads the mode lazily')
assert.ok(!/^\s*import[^(]*bodycam-trench-warfare/m.test(main), 'no static import of the mode from main.ts')
// The existing modes keep their routes.
for (const m of ['blight', 'bodycam-trial', 'holdfast']) assert.match(main, new RegExp(`mode === '${m}'`))

const menu = read('../../engine/menu.ts')
assert.match(menu, /data-a="mode-bodycam-trench-warfare"[^>]*><b>Bodycam Trench Warfare<\/b>/, 'a main-menu entry with the title')
assert.match(menu, /if \(a === 'mode-bodycam-trench-warfare'\) o\.onMode\?\.\('bodycam-trench-warfare'\)/, 'the entry opens the mode')
assert.match(menu, /data-a="mode-bodycam-trial"/, 'the Bodycam Trial entry stays')

const index = read('./index.ts')
assert.match(index, /export async function enterBodycamTrenchWarfare\(/)
assert.match(index, /await import\('\.\/registry\.ts'\)/, 'the registry is loaded dynamically')

// Words this mode never uses, in code or text (spelt in pieces so this file passes too).
const banned = new RegExp(`\\b(${['ava' + 'tar', 'be' + 'nd', 'be' + 'nder'].join('|')})s?\\b`, 'i')
const OWN = ['index.ts', 'registry.ts', 'lifecycle.ts', 'layout.ts', 'rifleAction.ts', 'hold.ts', 'aim.ts', 'blockout.ts',
  'trenchMaterials.ts', 'mount.ts', 'mount.test.ts', 'scaffold.test.ts', 'layout.test.ts', 'rifleAction.test.ts', 'hold.test.ts',
  'battlefield.ts', 'infantry.ts', 'infantry.test.ts', 'soldier.ts',
  'field.ts', 'ground.ts', 'mission.ts', 'troops.ts', 'mission.test.ts',
  ...MODULES.map(m => `modules/${m}`)]
for (const file of OWN) assert.ok(!banned.test(read(`./${file}`)), `${file} uses a word this mode avoids`)
assert.ok(!banned.test(menu.match(/mode-bodycam-trench-warfare[^\n]*/)![0]), 'nor does its menu entry')

console.log('bodycam trench warfare scaffold tests passed')
