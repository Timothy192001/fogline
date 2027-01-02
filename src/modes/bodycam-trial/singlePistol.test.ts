import assert from 'node:assert/strict'
import type { BodycamContext, BodycamExports } from './registry.ts'
import { createRegistry } from './lifecycle.ts'
import {
  PISTOL_ROOT, SINGLE_PISTOL_ORDER, VIEWMODEL_GRIP, VIEWMODEL_ROOT,
  attachedTo, createSinglePistolGate, createSinglePistolHooks, findRigs, pistolsToHide, registerBodycamModule,
  showsGrip, visibleMuzzle, VIEWMODEL_MUZZLE, type SceneNode, type SinglePistolHooks,
} from './modules/singlePistol.ts'

// Plain stand-ins for Object3D: name, visible, parent and children only.
interface Node extends SceneNode {
  parent: Node | null
  children: Node[]
}
function node(name: string, children: Node[] = [], visible = true): Node {
  const n: Node = { name, visible, parent: null, children: [] }
  for (const child of children) add(n, child)
  return n
}
function add(parent: Node, child: Node) {
  remove(child)
  child.parent = parent
  parent.children.push(child)
}
function remove(child: Node) {
  const p = child.parent
  if (p) p.children.splice(p.children.indexOf(child), 1)
  child.parent = null
}
/** Main's pistol root: guns, gloves and sleeves under one group. */
const mainPistol = () => node(PISTOL_ROOT, [node('gun', [node('Pistol slide'), node('Support hand')]), node('Sleeve'), node('Sleeve')])
/** PR #13's viewmodel: the Grip carries the pistol and both gloves; sleeves and brass beside it. */
const viewmodel = () => node(VIEWMODEL_ROOT, [
  node(VIEWMODEL_GRIP, [node('Pistol', [node('Slide'), node('Seated magazine')]), node('Right glove'), node('Left glove')]),
  node('sleeve'), node('sleeve'), node('Brass', [], false),
])
/** Every visible flag under `n`, so tests can prove nothing else was touched. */
function flags(n: Node): boolean[] {
  return [n.visible, ...n.children.flatMap(flags)]
}

// The hall flash follows the same grip the player sees. The mount stays
// useful even after the short-lived sprite has gone out on a slow frame.
{
  const rig = viewmodel(), grip = rig.children[0], gun = grip.children[0]
  const muzzle = node(VIEWMODEL_MUZZLE, [node('flame', [], false)])
  add(gun, muzzle)
  const camera = Object.assign(node('camera', [mainPistol(), rig]), {
    getObjectByName: (name: string) => name === muzzle.name ? muzzle : undefined,
  })
  assert.equal(visibleMuzzle(camera), muzzle)
  for (const part of [rig, grip, gun, muzzle]) {
    part.visible = false
    assert.equal(visibleMuzzle(camera), undefined)
    part.visible = true
  }
  remove(rig)
  assert.equal(visibleMuzzle(camera), undefined)
  add(camera, rig)
  assert.equal(visibleMuzzle(camera), muzzle)
  assert.equal(visibleMuzzle({ ...camera, getObjectByName: () => undefined }), undefined)
}

// --- Pure inspection -------------------------------------------------------

{
  const camera = node('camera')
  const rig = viewmodel()
  const pistol = mainPistol()
  add(camera, rig)
  add(camera, pistol)
  assert.equal(attachedTo(rig, camera), true)
  assert.equal(showsGrip(rig), true)
  assert.deepEqual(findRigs(camera), { viewmodel: rig, pistols: [pistol] })
  assert.deepEqual(pistolsToHide(camera), [pistol])

  // A rig without its Grip is something else; a hidden root or hidden Grip draws nothing.
  assert.equal(showsGrip(node(VIEWMODEL_ROOT, [node('Pistol')])), false)
  assert.equal(showsGrip(node(VIEWMODEL_ROOT, [node(VIEWMODEL_GRIP)], false)), false)
  assert.equal(showsGrip(node(VIEWMODEL_ROOT, [node(VIEWMODEL_GRIP, [], false)])), false)
  assert.equal(showsGrip(node(VIEWMODEL_ROOT, [node('wrapper', [node(VIEWMODEL_GRIP)])])), true)
  assert.equal(showsGrip(node(VIEWMODEL_ROOT, [node('wrapper', [node(VIEWMODEL_GRIP)], false)])), false)
  // The search is bounded: a Grip buried far below is not this viewmodel's hold.
  let deep = node(VIEWMODEL_GRIP)
  for (let i = 0; i < 8; i++) deep = node('nest', [deep])
  assert.equal(showsGrip(node(VIEWMODEL_ROOT, [deep])), false)

  // Detached: removed from the camera, or still listed by a stale array but re-parented.
  const stale = { children: [rig, pistol] }
  assert.equal(attachedTo(rig, stale), false)
  assert.deepEqual(pistolsToHide(stale), [])
  // Plain objects without parent links are judged by the list alone.
  const loose = { name: VIEWMODEL_ROOT, visible: true, children: [{ name: VIEWMODEL_GRIP, visible: true, children: [] }] }
  const loosePistol = { name: PISTOL_ROOT, visible: true, children: [] }
  assert.deepEqual(pistolsToHide({ children: [loosePistol, loose] }), [loosePistol])
  assert.deepEqual(pistolsToHide({ children: [] }), [])

  // Only direct camera children named for the main pistol are candidates.
  // The viewmodel's own "Pistol" is never a candidate.
  assert.equal(findRigs(camera).pistols.includes(rig.children[0].children[0]), false)
}

// --- Gate: both load orders, solo rigs, detached rigs ----------------------

for (const viewmodelFirst of [false, true]) {
  const camera = node('camera')
  const rig = viewmodel()
  const pistol = mainPistol()
  if (viewmodelFirst) { add(camera, rig); add(camera, pistol) } else { add(camera, pistol); add(camera, rig) }
  const rigFlags = flags(rig)
  const pistolInner = flags(pistol).slice(1)
  const gate = createSinglePistolGate(camera)

  for (let frame = 0; frame < 3; frame++) {
    assert.equal(gate.hide(), 1)
    assert.equal(pistol.visible, false, 'main pistol hidden for the draw')
    assert.deepEqual(gate.hidden, [pistol])
    assert.deepEqual(flags(rig), rigFlags, 'viewmodel untouched')
    assert.deepEqual(flags(pistol).slice(1), pistolInner, 'only the root flag changes')
    gate.restore()
    assert.equal(pistol.visible, true, 'restored after the draw')
    assert.deepEqual(gate.hidden, [])
  }

  // The viewmodel module stops (its dispose removes the rig): main shows again.
  remove(rig)
  assert.equal(gate.hide(), 0)
  assert.equal(pistol.visible, true)
  gate.restore()
  // Re-attached later (a reload of the trial): arbitration resumes.
  add(camera, rig)
  assert.equal(gate.hide(), 1)
  gate.dispose()
  assert.equal(pistol.visible, true, 'dispose mid-frame restores')
  assert.equal(gate.hide(), 0, 'disposed gate no longer hides')
  assert.equal(pistol.visible, true)
  gate.dispose()
  assert.deepEqual(camera.children.map(c => c.name).sort(), [PISTOL_ROOT, VIEWMODEL_ROOT].sort(), 'camera children never re-ordered')
}

{
  // Solo main pistol, solo viewmodel, and an empty camera.
  const pistolOnly = node('camera', [mainPistol()])
  const gateA = createSinglePistolGate(pistolOnly)
  assert.equal(gateA.hide(), 0)
  assert.equal(pistolOnly.children[0].visible, true)
  gateA.restore()

  const rigOnly = node('camera', [viewmodel()])
  const before = flags(rigOnly)
  const gateB = createSinglePistolGate(rigOnly)
  assert.equal(gateB.hide(), 0)
  gateB.restore()
  gateB.dispose()
  assert.deepEqual(flags(rigOnly), before)

  assert.equal(createSinglePistolGate(node('camera')).hide(), 0)
}

{
  // Viewmodel present but its hold hidden, or Grip missing: main stays.
  const rig = viewmodel()
  const pistol = mainPistol()
  const camera = node('camera', [pistol, rig])
  const gate = createSinglePistolGate(camera)
  rig.visible = false
  assert.equal(gate.hide(), 0)
  assert.equal(pistol.visible, true)
  rig.visible = true
  rig.children[0].visible = false
  assert.equal(gate.hide(), 0)
  rig.children[0].visible = true
  const grip = rig.children[0]
  remove(grip)
  assert.equal(gate.hide(), 0)
  assert.equal(pistol.visible, true)
  add(rig, grip)
  assert.equal(gate.hide(), 1)
  gate.restore()
}

{
  // An initially hidden root is left hidden, through draws and disposal.
  const pistol = mainPistol()
  pistol.visible = false
  const camera = node('camera', [pistol, viewmodel()])
  const gate = createSinglePistolGate(camera)
  assert.equal(gate.hide(), 0)
  assert.equal(pistol.visible, false)
  gate.restore()
  assert.equal(pistol.visible, false)
  // Its owner shows it again: from then on it is hidden only during draws.
  pistol.visible = true
  assert.equal(gate.hide(), 1)
  assert.equal(pistol.visible, false)
  gate.restore()
  assert.equal(pistol.visible, true)
  // Its owner hides it between frames: restore must not reveal it.
  pistol.visible = false
  gate.hide()
  gate.dispose()
  assert.equal(pistol.visible, false)
}

{
  // A draw that throws skips the after-render hook; the next frame must not
  // mistake the gate's own hidden state for the root's.
  const pistol = mainPistol()
  const rig = viewmodel()
  const camera = node('camera', [rig, pistol])
  const gate = createSinglePistolGate(camera)
  gate.hide()
  gate.hide()
  assert.deepEqual(gate.hidden, [pistol])
  remove(rig)
  gate.hide()
  assert.equal(pistol.visible, true, 'once the viewmodel leaves, the root comes back')
  // Something else revealing the root mid-draw wins over the restore.
  add(camera, rig)
  gate.hide()
  pistol.visible = true
  gate.restore()
  assert.equal(pistol.visible, true)
  // Several stale main roots (a hot reload) are all hidden and all restored.
  const second = mainPistol()
  const hiddenSecond = mainPistol()
  hiddenSecond.visible = false
  add(camera, second)
  add(camera, hiddenSecond)
  assert.equal(gate.hide(), 2)
  assert.deepEqual([pistol.visible, second.visible, hiddenSecond.visible], [false, false, false])
  gate.restore()
  assert.deepEqual([pistol.visible, second.visible, hiddenSecond.visible], [true, true, false])
  // A root detached during the draw still gets its flag back.
  gate.hide()
  remove(second)
  gate.restore()
  assert.equal(second.visible, true)
}

// --- Hooks: draw-only, ordered after both weapon modules -------------------

{
  const hooks = createSinglePistolHooks({ children: [] })
  assert.equal(hooks.order, SINGLE_PISTOL_ORDER)
  assert.ok(SINGLE_PISTOL_ORDER > 30, 'after the pistol (20) and viewmodel (30) updates')
  for (const owned of ['onUpdate', 'onShot', 'onReload', 'onInit', 'replaces']) {
    assert.equal(owned in hooks, false, `${owned} stays with its existing owner`)
  }
  const registered: SinglePistolHooks[] = []
  registerBodycamModule({ camera: { children: [] }, register: h => { registered.push(h) } })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].order, SINGLE_PISTOL_ORDER)
}

// --- Through the real registry lifecycle, in both load orders --------------

interface Weapon { ammo: number; capacity: number; shots: number; cooldown: number; reloadTime: number; reloadRemaining: number }

type ModulePath = './modules/pistol.ts' | './modules/singlePistol.ts' | './modules/weapon.ts'

function trial(order: { pistol: number; weapon: number }, files: ModulePath[], search = '') {
  const camera = node('camera')
  const weapon: Weapon = { ammo: 12, capacity: 12, shots: 0, cooldown: 0, reloadTime: 1.25, reloadRemaining: 0 }
  const state = { time: 0, weapon }
  const ctx = { camera, state } as unknown as BodycamContext
  const log: string[] = []
  const draws: { pistol: boolean | null; viewmodel: boolean | null }[] = []
  const errors: string[] = []
  const find = (name: string) => camera.children.find(c => c.name === name)
  // Mirrors of the two weapon modules: each attaches its rig on init, moves
  // it every update, reads (never writes) the host's weapon state, and
  // detaches on dispose.
  const make = {
    './modules/pistol.ts': {
      registerBodycamModule(api) {
        const root = mainPistol()
        api.register({
          order: order.pistol,
          onInit() { add(camera, root); log.push('pistol init') },
          onShot() { log.push('pistol shot') },
          onUpdate() { log.push(`pistol update ${weapon.ammo}`) },
          dispose() { remove(root) },
        })
      },
    },
    './modules/weapon.ts': {
      registerBodycamModule(api) {
        const rig = viewmodel()
        api.register({
          order: order.weapon,
          onInit() { add(camera, rig); log.push('weapon init') },
          onUpdate() { log.push(`weapon update ${weapon.ammo}`) },
          onReload() { log.push('weapon reload') },
          dispose() { remove(rig) },
        })
      },
    },
    './modules/singlePistol.ts': {
      registerBodycamModule: registerBodycamModule as unknown as BodycamExports['registerBodycamModule'],
    },
  } satisfies Record<ModulePath, BodycamExports>
  const registry = createRegistry(ctx, Object.fromEntries(files.map(f => [f, make[f]])), search,
    path => { errors.push(path) })
  registry.init()
  const frame = () => {
    registry.update(1 / 60)
    registry.render(() => {
      const p = find(PISTOL_ROOT), v = find(VIEWMODEL_ROOT)
      draws.push({ pistol: p ? p.visible : null, viewmodel: v ? v.visible : null })
    })
  }
  return { camera, weapon, log, draws, errors, registry, frame, find }
}

const all = ['./modules/pistol.ts', './modules/singlePistol.ts', './modules/weapon.ts'] as const
for (const [label, order, files] of [
  ['pistol first', { pistol: 20, weapon: 30 }, [...all]],
  ['viewmodel first', { pistol: 35, weapon: 10 }, [...all].reverse()],
] as const) {
  const t = trial(order, [...files])
  assert.deepEqual(t.log, label === 'pistol first' ? ['pistol init', 'weapon init'] : ['weapon init', 'pistol init'])
  for (let i = 0; i < 3; i++) t.frame()
  assert.deepEqual(t.draws, Array(3).fill({ pistol: false, viewmodel: true }), `${label}: one pistol drawn`)
  assert.equal(t.find(PISTOL_ROOT)!.visible, true, `${label}: restored between frames`)

  // Shots and reloads still reach both owners; the gate keeps no weapon state.
  t.log.length = 0
  t.weapon.ammo--
  t.weapon.shots++
  t.registry.shot()
  t.weapon.reloadRemaining = t.weapon.reloadTime
  t.registry.reload()
  t.frame()
  assert.ok(t.log.includes('pistol shot') && t.log.includes('weapon reload'))
  assert.ok(t.log.includes('pistol update 11') && t.log.includes('weapon update 11'), 'both rigs keep animating')
  assert.deepEqual(t.weapon, { ammo: 11, capacity: 12, shots: 1, cooldown: 0, reloadTime: 1.25, reloadRemaining: 1.25 })
  assert.deepEqual(t.draws.at(-1), { pistol: false, viewmodel: true })

  t.registry.dispose()
  assert.deepEqual(t.camera.children, [], `${label}: both rigs detached`)
  assert.deepEqual(t.errors, [])
}

{
  // Solo rigs through the registry: the gate leaves each alone.
  const solo = trial({ pistol: 20, weapon: 30 }, [...all], '?mode=bodycam-trial&skip=weapon')
  solo.frame()
  assert.deepEqual(solo.draws, [{ pistol: true, viewmodel: null }])
  solo.registry.dispose()
  const rigOnly = trial({ pistol: 20, weapon: 30 }, [...all], '?mode=bodycam-trial&skip=pistol')
  rigOnly.frame()
  assert.deepEqual(rigOnly.draws, [{ pistol: null, viewmodel: true }])
  rigOnly.registry.dispose()
  // Without the gate both draw: the bug this module exists to fix.
  const both = trial({ pistol: 20, weapon: 30 }, [...all], '?skip=singlePistol')
  both.frame()
  assert.deepEqual(both.draws, [{ pistol: true, viewmodel: true }])
  both.registry.dispose()
}

{
  // Disposal mid-frame (between before- and after-render) restores the root.
  const t = trial({ pistol: 20, weapon: 30 }, [...all])
  const root = t.find(PISTOL_ROOT)!
  t.registry.update(1 / 60)
  let seen: boolean | undefined
  t.registry.render(() => {
    seen = t.find(PISTOL_ROOT)!.visible
    // Dispose every module from inside the draw, as quitting mid-frame would.
    t.registry.dispose()
  })
  assert.equal(seen, false)
  assert.equal(root.visible, true, 'the gate restores before the pistol module detaches its root')
  assert.deepEqual(t.camera.children, [])
  assert.deepEqual(t.errors, [])
}

console.log('bodycam single pistol tests passed')
