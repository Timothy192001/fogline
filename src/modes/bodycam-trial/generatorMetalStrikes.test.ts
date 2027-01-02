import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  HALL, HOUSING, IRON, LISTENERS, MARGIN, PILOT, housings, ironAlias, windows, type Named,
} from './generatorMetalStrikes.ts'
import { DAMAGE, kindOf } from './impacts.ts'
import { createRegistry } from './lifecycle.ts'
import { registerBodycamModule } from './modules/generatorMetalStrikes.ts'
import type { BodycamContext, BodycamExports } from './registry.ts'
import { STRIKES, surfaceStrike } from './surfaceFoley.ts'

// A plain object tree in the shape wardGenerator.ts mounts: the housing is a
// direct child of the hall, and the pilot lens a child of the housing.
interface Node extends Named { children: Node[] }
const node = (name: string, ...children: Node[]): Node => ({ name, children })
function asylum() {
  const pilot = node(PILOT)
  const housing = node(HOUSING, pilot)
  const wall = node('Asylum wall'), iron = node(IRON), floor = node('Asylum floor')
  const hall = node(HALL, wall, floor, iron, housing)
  return { hall, housing, pilot, wall, iron, floor }
}

// --- Windows sit tight around the real listeners' orders -------------------
{
  // Read the siblings' orders back from source, so a re-order there fails here.
  const orderIn = (file: string) => {
    const text = fs.readFileSync(`src/modes/bodycam-trial/modules/${file}.ts`, 'utf8') // npm test runs from the repo root
    const shot = text.lastIndexOf('onShot(') // past any interface declaring it
    const orders = [...text.matchAll(/order:\s*(-?\d+(?:\.\d+)?)/g)].filter(m => m.index! < shot)
    return Number(orders.at(-1)![1])
  }
  assert.equal(orderIn('impacts'), LISTENERS.impacts)
  assert.equal(orderIn('foley'), LISTENERS.foley)

  const list = windows()
  assert.deepEqual(list.map(w => w.listener), ['impacts', 'foley'])
  for (const w of list) {
    const at = LISTENERS[w.listener]
    assert.ok(w.open < at && at < w.close)
    // No whole-number order (every other module's) inside or on a boundary.
    assert.equal(Math.floor(w.open), at - 1)
    assert.equal(Math.ceil(w.close), at + 1)
    assert.equal(w.close - w.open, 2 * MARGIN)
  }
  assert.ok(list[0].close < list[1].open)
  assert.deepEqual(windows({ impacts: 7, foley: 2 }).map(w => w.listener), ['foley', 'impacts'])
}

// --- The two classifiers: housing alone turns to iron ----------------------
{
  // Today's names, which is why this step exists.
  assert.equal(kindOf(HOUSING), 'plaster')
  assert.equal(surfaceStrike(HOUSING, 1).sound, 'plaster')
  assert.equal(kindOf(IRON), 'iron')
  assert.equal(surfaceStrike(IRON, 1).sound, 'iron')
  // A miss into the wall and a hit on the pilot lens keep their own answers.
  for (const name of ['Asylum wall', PILOT]) {
    assert.equal(kindOf(name), 'plaster')
    assert.equal(surfaceStrike(name, 1).sound, 'plaster')
  }
  // What iron means in the siblings: one small divot, a few chips, a thin
  // haze that leaves the green pilot readable, and one ringing strike.
  assert.ok(DAMAGE.iron.scar < 0.1 && DAMAGE.iron.scar < DAMAGE.plaster.scar / 3)
  assert.ok(DAMAGE.iron.chips >= 2 && DAMAGE.iron.chips <= 4)
  assert.ok(DAMAGE.iron.puffs <= 3 && DAMAGE.iron.haze < DAMAGE.plaster.haze / 2)
  assert.ok(Math.max(...DAMAGE.iron.chip) < Math.min(...DAMAGE.plaster.dust))
  assert.equal(STRIKES.iron.chips, 0)
  assert.ok(STRIKES.iron.decay > 2 * STRIKES.wood.decay)
}

// --- housings(): only direct children of an asylum hall --------------------
{
  const { hall, housing } = asylum()
  const stray = node(HOUSING)
  const scaffold = node('Trial corridor', node(HOUSING))
  const nested = node(HALL, node('Props', node(HOUSING)))
  assert.deepEqual(housings([scaffold, stray, nested, hall]), [housing])
  assert.deepEqual(housings([]), [])
}

// --- ironAlias(): open, close, repeat, retire -------------------------------
{
  const { hall, housing, pilot, iron } = asylum()
  const roots: Node[] = [hall]
  const alias = ironAlias(() => roots)
  assert.equal(alias.close(), 0) // closing nothing is harmless

  for (let shot = 0; shot < 5; shot++) {
    assert.equal(alias.open(), 1)
    assert.equal(housing.name, IRON)
    assert.equal(pilot.name, PILOT)
    assert.equal(iron.name, IRON)
    assert.equal(alias.worn, 1)
    assert.equal(alias.close(), 1)
    assert.equal(housing.name, HOUSING)
    assert.equal(iron.name, IRON) // the asylum's own iron batch is never touched
    assert.equal(alias.close(), 0)
  }

  // A second open without a close does not stack or lose the original name.
  alias.open()
  alias.open()
  assert.equal(alias.worn, 1)
  alias.close()
  assert.equal(housing.name, HOUSING)

  // Renamed by somebody else mid-window: theirs stands.
  alias.open()
  housing.name = 'Ward generator (wrecked)'
  assert.equal(alias.close(), 0)
  assert.equal(housing.name, 'Ward generator (wrecked)')
  housing.name = HOUSING

  // The hall is replaced between shots: the new housing is found, the old freed.
  const next = asylum()
  alias.open()
  roots.splice(0, 1, next.hall)
  alias.close()
  assert.equal(housing.name, HOUSING)
  assert.equal(alias.open(), 1)
  assert.equal(next.housing.name, IRON)

  // Retiring restores at once and every later open is a no-op.
  alias.retire()
  assert.ok(alias.retired)
  assert.equal(next.housing.name, HOUSING)
  assert.equal(alias.open(), 0)
  assert.equal(next.housing.name, HOUSING)
  alias.retire()
}

// --- Through the real registry, beside stand-ins for the siblings ----------

/** Each stand-in "hits" the housing and reports what it classified. */
type Seen = [who: string, answer: string]
function trial(present: string[], extra: Record<string, BodycamExports> = {}) {
  const parts = asylum()
  const scene = { children: [node('Bodycam light'), parts.hall] }
  const ctx = { scene, state: { time: 0 } } as unknown as BodycamContext
  const seen: Seen[] = []
  const errors: string[] = []
  const listener = (order: number, read: (name: string) => string): BodycamExports => ({
    registerBodycamModule: api => api.register({ order, onShot: () => { seen.push([String(order), read(parts.housing.name)]) } }),
  })
  // Real filenames and orders, so ties break the way the trial breaks them.
  const siblings: Record<string, BodycamExports> = {
    './modules/foley.ts': listener(LISTENERS.foley, name => 'foley:' + surfaceStrike(name, 3).sound),
    './modules/impacts.ts': listener(LISTENERS.impacts, name => 'impacts:' + kindOf(name)),
    './modules/spatter.ts': listener(5, name => 'spatter:' + name),
    './modules/zombies.ts': listener(10, name => 'zombies:' + name),
    './modules/wallStains.ts': listener(21, name => 'stains:' + name),
    './modules/audio.ts': listener(31, name => 'audio:' + name),
  }
  const files: Record<string, BodycamExports> = { './modules/generatorMetalStrikes.ts': { registerBodycamModule } }
  for (const [path, file] of Object.entries(siblings)) {
    if (present.includes(path.slice('./modules/'.length, -3))) files[path] = file
  }
  Object.assign(files, extra)
  const registry = createRegistry(ctx, files, '', path => { errors.push(path) })
  registry.init()
  return { ...parts, registry, seen, errors, ctx }
}

const everyone = ['foley', 'impacts', 'spatter', 'zombies', 'wallStains', 'audio']

// Hook order: iron for exactly the two classifiers, the housing's own name
// for every other listener, and its own name again once the shot is done.
{
  const t = trial(everyone)
  for (let shot = 1; shot <= 3; shot++) {
    t.registry.shot()
    assert.deepEqual(t.seen.splice(0), [
      ['5', 'impacts:iron'],
      ['5', 'spatter:' + IRON], // same order as impacts, after it by filename
      ['10', 'zombies:' + HOUSING],
      ['21', 'stains:' + HOUSING],
      ['30', 'foley:iron'],
      ['31', 'audio:' + HOUSING],
    ])
    assert.equal(t.housing.name, HOUSING)
    assert.equal(t.pilot.name, PILOT)
    assert.equal(t.wall.name, 'Asylum wall')
  }
  // Updates and draws between shots never see the alias.
  t.registry.update(0.016)
  t.registry.render(() => assert.equal(t.housing.name, HOUSING))
  assert.deepEqual(t.errors, [])
  t.registry.dispose()
  assert.equal(t.housing.name, HOUSING)
}

// Either sibling, or both, absent: the shot still ends with the housing's own name.
for (const [present, expected] of [
  [['foley'], ['foley:iron']],
  [['impacts'], ['impacts:iron']],
  [['zombies'], ['zombies:' + HOUSING]],
  [[], []],
] as [string[], string[]][]) {
  const t = trial(present)
  for (let shot = 0; shot < 2; shot++) {
    t.registry.shot()
    assert.deepEqual(t.seen.splice(0).map(s => s[1]), expected)
    assert.equal(t.housing.name, HOUSING)
  }
  assert.deepEqual(t.errors, [])
  t.registry.dispose()
  assert.equal(t.housing.name, HOUSING)
}

// No generator mounted, or only the scaffold corridor: nothing to rename.
{
  const t = trial(everyone)
  t.hall.children.splice(t.hall.children.indexOf(t.housing), 1)
  t.registry.shot()
  assert.deepEqual(t.seen.map(s => s[1]), ['impacts:plaster', 'spatter:' + HOUSING, 'zombies:' + HOUSING,
    'stains:' + HOUSING, 'foley:plaster', 'audio:' + HOUSING])
  assert.equal(t.housing.name, HOUSING)
  t.registry.dispose()
}

// A listener that throws inside the window is stopped by the registry, and
// the closing half still restores the housing before anyone else reads it.
{
  const t = trial(['foley', 'zombies'], {
    './modules/impacts.ts': { registerBodycamModule: api => api.register({ order: 5, onShot: () => { throw new Error('bad trace') } }) },
  })
  t.registry.shot()
  assert.deepEqual(t.errors, ['./modules/impacts.ts'])
  assert.deepEqual(t.seen.map(s => s[1]), ['zombies:' + HOUSING, 'foley:iron'])
  assert.equal(t.housing.name, HOUSING)
  t.registry.dispose()
}

// Teardown in the middle of a shot (the trial is quit from inside a listener):
// the registry's dispose restores the housing even though no closer runs.
{
  let registry: ReturnType<typeof createRegistry> | undefined
  const t = trial(['foley'], {
    './modules/impacts.ts': {
      registerBodycamModule: api => api.register({ order: 5, onShot: () => registry!.dispose() }),
    },
  })
  registry = t.registry
  t.registry.shot()
  assert.equal(t.housing.name, HOUSING)
  assert.deepEqual(t.seen, []) // foley was disposed before its turn
  t.registry.shot()
  assert.equal(t.housing.name, HOUSING)
}

// The closing half itself fails (here the name will not take the first time).
// The registry retires it, its dispose restores the housing straight away, and
// the opening half refuses to open again, so it is never left wearing iron.
{
  const t = trial(['impacts', 'foley', 'zombies'])
  let name = HOUSING, refuse = true
  Object.defineProperty(t.housing, 'name', {
    get: () => name,
    set: (next: string) => {
      if (next === HOUSING && refuse) {
        refuse = false
        throw new Error('stuck')
      }
      name = next
    },
  })
  t.registry.shot()
  assert.deepEqual(t.errors, ['./modules/generatorMetalStrikes.ts'])
  assert.equal(t.housing.name, HOUSING)
  assert.deepEqual(t.seen.splice(0).map(s => s[1]), ['impacts:iron', 'zombies:' + HOUSING, 'foley:plaster'])
  t.registry.shot()
  assert.equal(t.housing.name, HOUSING)
  assert.deepEqual(t.seen.splice(0).map(s => s[1]), ['impacts:plaster', 'zombies:' + HOUSING, 'foley:plaster'])
  t.registry.dispose()
  assert.equal(t.housing.name, HOUSING)
}
