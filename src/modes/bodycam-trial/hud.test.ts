import assert from 'node:assert/strict'
import { makeRigLookup, makeTargetPicker, priority, radioOpacity, recognitionBox, trackBox, transmit, type View } from './hud.ts'

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`)
}

function view(width: number, height: number): View {
  return { width, height, near: 0.04, far: 80, focalX: height / width, focalY: 1 }
}

const landscape = view(844, 390)
const portrait = view(390, 844)
const figure = (screen: View, x = 0, z = -3, scale = 1) => recognitionBox(screen,
  { x, y: 0.22, z }, { x, y: -0.12, z }, { x, y: -1.46, z }, scale)

// Keep the root fixed while the upper body dips and lunges. Even if the
// mesh bounds are unchanged, both the lock and the depth test must follow.
const lookup = makeRigLookup<{ x: number; y: number; z: number }>()
const joints = new Map([
  ['Head', { x: 0, y: 0.2, z: -3 }],
  ['spine_03', { x: 0, y: -0.12, z: -3 }],
])
let searches = 0
const root = { getObjectByName(name: string) { searches++; return joints.get(name) } }
const pose = () => {
  const rig = lookup(root)!
  return recognitionBox(landscape, rig.head, rig.chest, { x: 0, y: -1.46, z: -3 }, 1)!
}
const standing = pose()
Object.assign(joints.get('Head')!, { x: 0.48, y: -0.1, z: -2.45 })
Object.assign(joints.get('spine_03')!, { x: 0.25, y: -0.32, z: -2.7 })
const lunging = pose()
assert.ok(lunging.box.top > standing.box.top && lunging.box.left > standing.box.left)
near(lunging.depth, 2.7)
assert.equal(searches, 2, 'resolve each joint once per actor')
assert.equal(lookup({ getObjectByName: name => name === 'Head' ? joints.get(name) : undefined }), null)
assert.equal(lookup({ getObjectByName: () => undefined }), null)

for (const v of [landscape, portrait]) {
  const { box, seeHead, seeChest } = figure(v)!
  assert.ok(seeHead && seeChest)
  near(box.left + box.width / 2, v.width / 2)
  near(box.width, v.height * 0.72 / 6)
  near(box.top, v.height * (1 - 0.4 / 3) / 2)
  near(figure(v, 0, -6)!.box.width, box.width / 2)
  near(figure(v, 0, -3, 0.8)!.box.width, box.width * 0.8)
  const close = figure(v, 0, -1)!.box
  assert.ok(close.top + close.height > v.height, 'legs leave the shot naturally')
  for (const z of [0, 2, -0.02, -90, -60, NaN]) assert.equal(figure(v, 0, z), null)
  assert.equal(figure(v, -30), null)
  assert.equal(figure(v, 30), null)
  assert.equal(figure(v, NaN), null)
}
assert.equal(figure(view(0, 0)), null)
assert.ok(figure(landscape, 2))
assert.equal(figure(portrait, 2), null)
const tipped = recognitionBox(landscape, { x: 0, y: 2.1, z: -2 }, { x: 0, y: 1.7, z: -2 },
  { x: -0.35, y: 0.3, z: -2 }, 1)!
assert.ok(!tipped.seeHead && tipped.seeChest && tipped.box.top < 0)
const warped = { ...landscape, warp: (x: number, y: number) => ({ x: x * 1.2, y: y * 1.2 }) }
near(figure(warped)!.box.width, figure(landscape)!.box.width * 1.2)
assert.equal(figure(warped, 6), null)

assert.ok(priority(3, 0.2, true) < priority(3, 0.1, false), 'hold through small aim changes')
assert.ok(priority(3, 0.8, true) > priority(3, 0, false), 'turn toward a different threat')
assert.ok(priority(2, 0, false) < priority(6, 0, true), 'near threat takes precedence')

// A head lined up with the lens can lose the old chest-only ranking.
// Holding it briefly should switch once, independently of aspect or fps.
for (const screen of [landscape, portrait, warped]) {
  const current = { ...figure(screen, 0.45, -4)!, root: {} }
  const head = { ...recognitionBox(screen, { x: 0, y: 0, z: -4.5 }, { x: 0, y: -0.4, z: -4.5 },
    { x: 0, y: -1.7, z: -4.5 }, 1)!, root: {} }
  assert.equal(current.aim, null)
  assert.equal(head.aim, 'head')
  assert.equal(figure(screen)!.aim, 'chest')
  assert.ok(priority(current.depth, current.offset, true) < priority(head.depth, head.offset, false))
  for (const fps of [15, 30, 60, 144]) {
    const pick = makeTargetPicker<typeof head>()
    const ranked = [current, head]
    const dt = 1 / fps
    for (let i = 0; i < fps; i++) {
      const target = pick(ranked, dt, () => true)
      assert.equal(target, i / fps < 0.12 ? current : head)
    }
    assert.equal(pick(ranked, dt, (_, joint) => joint !== 'head'), current, 'head behind cover')
    assert.equal(pick(ranked, dt, () => true), current, 'fresh hold after cover')
    assert.equal(pick(ranked, 0.2, () => true), current, 'a stall is not a hold')
    assert.equal(pick(ranked, dt, t => t === head), head, 'lost targets release immediately')
    assert.equal(pick([], dt, () => true), undefined)
  }
  const inReach = makeTargetPicker<typeof head>()
  const distant = makeTargetPicker<typeof head>()
  const crossing = makeTargetPicker<typeof head>()
  const close = { ...current, depth: 1 }
  const far = { ...head, depth: 7 }
  for (let i = 0; i < 10; i++) {
    assert.equal(inReach([close, { ...head, depth: 1.3 }], 0.05, () => true), close)
    assert.equal(distant([current, far], 0.05, () => true), current)
    assert.equal(crossing([current, { ...head, root: {} }], 0.05, () => true), current)
  }
}

const box = { left: 60, top: 50, width: 45, height: 100 }
const moved = { left: 63, top: 47, width: 48, height: 104 }
assert.deepEqual(trackBox(null, box, 0), box)
assert.deepEqual(trackBox(box, moved, 0), box)
assert.deepEqual(trackBox(box, moved, 0.3), moved)
assert.deepEqual(trackBox(moved, { ...box, left: 360 }, 1 / 60), { ...box, left: 360 })
const step = trackBox(box, moved, 1 / 60)
assert.ok(step.left > box.left && step.left < moved.left && step.top < box.top && step.top > moved.top)
assert.ok(step.width > box.width && step.width < moved.width && step.height < moved.height)
assert.ok(trackBox(box, moved, 1 / 30).left > step.left)
for (const fps of [30, 60, 120]) {
  let current = box
  for (let i = 0; i < fps; i++) current = trackBox(current, moved, 1 / fps)
  near(current.left, moved.left)
}

const exchange = transmit([], 4, '  >> Check in.  \n \n >> >>   All clear.\nAll clear.')
assert.deepEqual(exchange.map(line => line.text), ['>> Check in.', '>> All clear.'])
const [first, second] = exchange
assert.ok(first.start < second.start && second.start < first.end)
assert.equal(radioOpacity(first, 3), 0)
assert.equal(radioOpacity(first, 4), 0)
near(radioOpacity(first, 4.045), 0.5)
assert.equal(radioOpacity(first, 4.2), 1)
near(radioOpacity(first, first.end - 0.26), 0.5)
assert.equal(radioOpacity(first, first.end + 1), 0)
assert.equal(radioOpacity(second, 4.2), 0)
assert.deepEqual(transmit(exchange, 12, '>>  '), [])
assert.equal(transmit([], 3, 'Short.', 3.5)[0].end, 6.5)
assert.ok(transmit([], 0, 'Checking the landing upstairs.')[0].end > transmit([], 0, 'Copy.')[0].end)
const burst = transmit([], 0, 'One\nTwo\nThree\nFour\nFive\nSix', 7)
assert.ok(burst.length <= 4)
for (let i = 2; i < burst.length; i++) assert.ok(burst[i - 2].end <= burst[i].start)

// A speaker has already chosen to interrupt. Don't make the warning wait
// for a second gap, or replay queued advice after the danger has passed.
const warning = transmit(burst, 0.25, 'Behind you!', 2, true)
assert.deepEqual(warning.map(line => line.text), ['>> One', '>> Behind you!'])
const rear = warning[1]
assert.equal(rear.start, 0.25)
assert.equal(radioOpacity(rear, 0.24), 0)
assert.equal(radioOpacity(rear, 0.25), 1)
near(radioOpacity(rear, 1.99), 0.5)
assert.equal(radioOpacity(rear, 2.25), 0)

// The partner and the spotter can speak on the same simulation tick.
const both = transmit(warning, 0.25, 'Get back!', 1.5, true)
assert.deepEqual(both.map(line => line.text), ['>> Behind you!', '>> Get back!'])
assert.ok(both.every(line => radioOpacity(line, 0.25) === 1))
assert.deepEqual(transmit(both, 0.3, '>> Get back!', 2, true), both)
assert.deepEqual(transmit(both, 3, ''), [])

// Only the opening line interrupts. Follow-up lines retain normal spacing.
const follow = transmit(both, 0.4, '  \n Reload!\nCovering.', 2, true)
assert.deepEqual(follow.map(line => line.text), ['>> Get back!', '>> Reload!', '>> Covering.'])
near(follow[1].start, 0.4)
near(follow[2].start, 1.7)
assert.ok(follow[0].end <= follow[2].start)
